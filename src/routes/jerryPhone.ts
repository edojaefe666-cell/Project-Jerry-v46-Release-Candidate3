import { createHash, randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import express from 'express';
import { createPool } from '../db/index.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  decryptPhoneField,
  encryptPhoneField,
  mapTwilioMessageStatus,
  verifyTwilioSignature,
} from '../lib/jerryPhoneProvider.ts';

export const jerryPhoneRouter = Router();
const pool = createPool();
const PRESENCE_ONLINE_MS = 90_000;

function twilioParameters(body: unknown): Record<string, string> | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(body)) {
    if (typeof value !== 'string') return null;
    result[key] = value;
  }
  return result;
}

function xml(res: Response, status: number, body: string) {
  res.status(status).setHeader('Content-Type', 'text/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(body);
}

function verifyWebhook(req: Request, webhookUrlEnv: string): Record<string, string> | null {
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const webhookUrl = process.env[webhookUrlEnv]?.trim();
  const parameters = twilioParameters(req.body);
  if (!authToken || !webhookUrl || !parameters) return null;
  try {
    const configured = new URL(webhookUrl);
    if (configured.protocol !== 'https:') return null;
    const received = new URL(req.originalUrl, configured.origin);
    if (received.origin !== configured.origin || received.pathname !== configured.pathname ||
        received.search !== configured.search) return null;
    const signature = req.header('X-Twilio-Signature');
    return verifyTwilioSignature(authToken, webhookUrl, parameters, signature) ? parameters : null;
  } catch {
    return null;
  }
}

/** Provider callbacks are form-encoded and must be signature-verified before any state change. */
jerryPhoneRouter.use('/webhooks/twilio', express.urlencoded({ extended: false, limit: '64kb' }));

jerryPhoneRouter.post('/webhooks/twilio/sms/inbound', async (req, res) => {
  const parameters = verifyWebhook(req, 'JERRY_PHONE_TWILIO_INBOUND_SMS_WEBHOOK_URL');
  if (!parameters) {
    xml(res, 403, '<Response></Response>');
    return;
  }
  const { MessageSid, From, To, Body } = parameters;
  const key = process.env.JERRY_PHONE_DATA_ENCRYPTION_KEY?.trim();
  if (!MessageSid || !/^SM[0-9a-fA-F]{20,40}$/.test(MessageSid) || !From || !To ||
      typeof Body !== 'string' || !key) {
    xml(res, 503, '<Response></Response>');
    return;
  }
  try {
    const config = await pool.query(
      `SELECT id, user_id FROM jerry_phone_service_configs
       WHERE provider='twilio' AND status='active' AND phone_number_e164=$1
         AND sms_enabled=true LIMIT 1`,
      [To],
    );
    if (!config.rowCount) {
      xml(res, 404, '<Response></Response>');
      return;
    }
    const owner = config.rows[0] as { id: string; user_id: number };
    const encryptedFrom = encryptPhoneField(From, key);
    const encryptedTo = encryptPhoneField(To, key);
    const encryptedBody = encryptPhoneField(Body, key);
    const eventHash = createHash('sha256').update(JSON.stringify(parameters)).digest('hex');
    const inboxId = randomUUID();
    const messageId = randomUUID();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const inbox = await client.query(
        `INSERT INTO jerry_phone_webhook_inbox
         (id,provider,provider_event_key,payload_sha256,signature_verified,processing_status)
         VALUES($1,'twilio',$2,$3,true,'received')
         ON CONFLICT(provider,provider_event_key) DO NOTHING RETURNING id`,
        [inboxId, MessageSid, eventHash],
      );
      if (!inbox.rowCount) {
        await client.query('COMMIT');
        xml(res, 200, '<Response></Response>');
        return;
      }
      await client.query(
        `INSERT INTO jerry_phone_messages
         (id,user_id,phone_config_id,provider_message_sid,direction,
          from_number_ciphertext,to_number_ciphertext,body_ciphertext,encryption_key_version,
          delivery_status,segment_count,received_at,retention_until)
         VALUES($1,$2,$3,$4,'inbound',$5,$6,$7,1,'received',
          NULLIF($8,'')::integer,now(),now()+interval '180 days')
         ON CONFLICT(provider_message_sid) DO NOTHING`,
        [messageId, owner.user_id, owner.id, MessageSid, encryptedFrom, encryptedTo,
          encryptedBody, parameters.NumSegments ?? ''],
      );
      await client.query(
        `INSERT INTO jerry_phone_audit_events
         (id,user_id,phone_config_id,event_type,subject_id,event_sha256,metadata)
         VALUES($1,$2,$3,'inbound_sms',$4,$5,'{"encrypted":true}')`,
        [randomUUID(), owner.user_id, owner.id, messageId, eventHash],
      );
      await client.query(
        `UPDATE jerry_phone_webhook_inbox SET processing_status='processed',processed_at=now()
         WHERE id=$1`, [inboxId],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    xml(res, 200, '<Response></Response>');
  } catch {
    // Do not log message content, phone numbers, webhook fields, or provider secrets.
    xml(res, 503, '<Response></Response>');
  }
});

jerryPhoneRouter.post('/webhooks/twilio/sms/status', async (req, res) => {
  const parameters = verifyWebhook(req, 'JERRY_PHONE_TWILIO_SMS_STATUS_WEBHOOK_URL');
  if (!parameters) {
    xml(res, 403, '<Response></Response>');
    return;
  }
  const sid = parameters.MessageSid;
  const rawStatus = parameters.MessageStatus ?? parameters.SmsStatus;
  if (!sid || !/^SM[0-9a-fA-F]{20,40}$/.test(sid) || !rawStatus) {
    xml(res, 400, '<Response></Response>');
    return;
  }
  try {
    const status = mapTwilioMessageStatus(rawStatus);
    await pool.query(
      `UPDATE jerry_phone_messages
       SET delivery_status=$2,provider_error_code=NULLIF($3,''),updated_at=now()
       WHERE provider_message_sid=$1 AND direction='outbound'`,
      [sid, status, parameters.ErrorCode ?? ''],
    );
    xml(res, 200, '<Response></Response>');
  } catch {
    xml(res, 503, '<Response></Response>');
  }
});

/** Owner-only SMS inbox. Plaintext exists only in this authenticated response; storage remains encrypted. */
jerryPhoneRouter.get('/messages', requireAuth, async (req: AuthRequest, res) => {
  const key = process.env.JERRY_PHONE_DATA_ENCRYPTION_KEY?.trim();
  if (!key) {
    res.status(503).json({ error: 'Jerry phone message encryption is not configured.' });
    return;
  }
  const limitValue = Number(req.query.limit ?? 30);
  const limit = Number.isInteger(limitValue) ? Math.min(Math.max(limitValue, 1), 100) : 30;
  try {
    const result = await pool.query(
      `SELECT m.id,m.direction,m.from_number_ciphertext,m.to_number_ciphertext,
              m.body_ciphertext,m.delivery_status,m.segment_count,m.received_at
       FROM users u
       JOIN jerry_phone_messages m ON m.user_id=u.id
       WHERE u.uid=$1 AND m.retention_until>now()
       ORDER BY m.received_at DESC LIMIT $2`,
      [req.user!.uid, limit],
    );
    const messages = result.rows.map((row) => ({
      id: row.id,
      direction: row.direction,
      from: decryptPhoneField(row.from_number_ciphertext, key),
      to: decryptPhoneField(row.to_number_ciphertext, key),
      body: decryptPhoneField(row.body_ciphertext, key),
      status: row.delivery_status,
      segments: row.segment_count,
      receivedAt: row.received_at,
    }));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.status(200).json({ messages });
  } catch {
    res.status(503).json({ error: 'Jerry phone inbox is temporarily unavailable.' });
  }
});

/** Presence heartbeat from an already-approved Android device. No telephony action is performed. */
jerryPhoneRouter.post('/presence/heartbeat', requireAuth, async (req: AuthRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !['deviceRegistrationId','connectionState'].includes(key)) ||
      typeof body.deviceRegistrationId !== 'string' ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(body.deviceRegistrationId) ||
      !['online','connecting','offline'].includes(String(body.connectionState))) {
    res.status(400).json({ error: 'A registered device ID and valid connection state are required.' });
    return;
  }
  try {
    const result = await pool.query(
      `INSERT INTO jerry_phone_device_presence
       (id,user_id,device_registration_id,connection_state,last_heartbeat_at,updated_at)
       SELECT $1,u.id,d.id,$3,now(),now()
       FROM users u
       JOIN device_registrations d ON d.user_id=u.id
       WHERE u.uid=$2 AND d.id=$4 AND d.status='approved'
       ON CONFLICT(user_id,device_registration_id) DO UPDATE SET
         connection_state=EXCLUDED.connection_state,
         last_heartbeat_at=now(),updated_at=now()
       RETURNING connection_state,last_heartbeat_at`,
      [randomUUID(), req.user!.uid, body.connectionState, body.deviceRegistrationId],
    );
    if (!result.rowCount) {
      res.status(403).json({ error: 'The device is not registered and approved for this Jerry owner.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ presence: result.rows[0].connection_state, lastHeartbeatAt: result.rows[0].last_heartbeat_at });
  } catch {
    res.status(503).json({ error: 'Jerry device presence could not be updated.' });
  }
});

/** Authenticated, read-only status. Device presence is distinct from number/provider availability. */
jerryPhoneRouter.get('/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await pool.query(
      `SELECT c.status,c.number_type,c.phone_number_e164,c.voice_enabled,c.sms_enabled,
              c.voicemail_enabled,c.activated_at,
              p.connection_state,p.last_heartbeat_at
       FROM users u
       LEFT JOIN LATERAL (
         SELECT * FROM jerry_phone_service_configs
         WHERE user_id=u.id AND status IN ('awaiting_owner_approval','provisioning','active','suspended')
         ORDER BY created_at DESC LIMIT 1
       ) c ON true
       LEFT JOIN LATERAL (
         SELECT connection_state,last_heartbeat_at FROM jerry_phone_device_presence
         WHERE user_id=u.id ORDER BY last_heartbeat_at DESC LIMIT 1
       ) p ON true
       WHERE u.uid=$1 LIMIT 1`,
      [req.user!.uid],
    );
    if (!result.rowCount) {
      res.status(404).json({ error: 'Jerry owner account is not registered.' });
      return;
    }
    const row = result.rows[0] as {
      status: string | null; number_type: string | null; phone_number_e164: string | null;
      voice_enabled: boolean | null; sms_enabled: boolean | null; voicemail_enabled: boolean | null;
      activated_at: Date | null; connection_state: string | null; last_heartbeat_at: Date | null;
    };
    const online = Boolean(row.last_heartbeat_at &&
      Date.now() - new Date(row.last_heartbeat_at).getTime() <= PRESENCE_ONLINE_MS &&
      row.connection_state === 'online');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      provider: 'twilio',
      serviceStatus: row.status ?? 'unconfigured',
      numberType: row.number_type ?? 'uk_mobile',
      phoneNumber: row.phone_number_e164,
      capabilities: {
        voice: row.voice_enabled ?? false,
        sms: row.sms_enabled ?? false,
        voicemail: row.voicemail_enabled ?? false,
      },
      devicePresence: online ? 'online' : 'offline',
      lastHeartbeatAt: row.last_heartbeat_at,
      activatedAt: row.activated_at,
      paidActivationAllowed: false,
      note: 'No number is purchased or activated by this status endpoint.',
    });
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).json({ error: 'Jerry phone status is temporarily unavailable.' });
  }
});
