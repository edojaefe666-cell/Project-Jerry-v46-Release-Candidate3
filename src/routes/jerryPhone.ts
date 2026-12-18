import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import express from 'express';
import { createPool } from '../db/index.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  decryptPhoneField,
  decryptVoicemailAudio,
  buildInboundVoicemailTwiml,
  createTwilioIncomingVoiceToken,
  encryptPhoneField,
  encryptVoicemailAudio,
  mapTwilioMessageStatus,
  verifyTwilioSignature,
} from '../lib/jerryPhoneProvider.ts';
import { createNeonStoragePresignedUrl } from '../lib/neonStorageSigning.ts';
import { isSharedExecutionStopped, withSharedExecutionLease } from '../db/executionControl.ts';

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
       WHERE provider_message_sid=$1 AND direction='outbound'
         AND delivery_status NOT IN ('delivered','undelivered','failed')
         AND CASE delivery_status
           WHEN 'queued' THEN 1 WHEN 'sending' THEN 2 WHEN 'sent' THEN 3 ELSE 4 END
           <= CASE $2 WHEN 'queued' THEN 1 WHEN 'sending' THEN 2 WHEN 'sent' THEN 3 ELSE 4 END`,
      [sid, status, parameters.ErrorCode ?? ''],
    );
    xml(res, 200, '<Response></Response>');
  } catch {
    xml(res, 503, '<Response></Response>');
  }
});

async function readBoundedResponse(response: globalThis.Response, maxBytes: number): Promise<Buffer> {
  const length = Number(response.headers.get('content-length') ?? 0);
  if (length > maxBytes) throw new Error('Provider media exceeds Jerry voicemail size limit.');
  if (!response.body) throw new Error('Provider media response is empty.');
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    total += part.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error('Provider media exceeds Jerry voicemail size limit.');
    }
    chunks.push(Buffer.from(part.value));
  }
  if (!total) throw new Error('Provider media response is empty.');
  return Buffer.concat(chunks, total);
}

/** Incoming voice calls are answered by an explicit voicemail greeting until live app calling is shipped. */
jerryPhoneRouter.post('/webhooks/twilio/voice/inbound', async (req, res) => {
  try {
    if (await isSharedExecutionStopped()) {
      xml(res, 423, '<Response><Hangup/></Response>');
      return;
    }
  } catch {
    xml(res, 503, '<Response><Hangup/></Response>');
    return;
  }
  const parameters = verifyWebhook(req, 'JERRY_PHONE_TWILIO_VOICE_INBOUND_WEBHOOK_URL');
  if (!parameters) {
    xml(res, 403, '<Response><Hangup/></Response>');
    return;
  }
  const callSid = parameters.CallSid;
  const from = parameters.From;
  const to = parameters.To;
  const recordingCallback = process.env.JERRY_PHONE_TWILIO_VOICEMAIL_WEBHOOK_URL?.trim();
  const actionCallback = process.env.JERRY_PHONE_TWILIO_VOICE_ACTION_WEBHOOK_URL?.trim();
  if (!callSid || !/^CA[0-9a-fA-F]{32}$/.test(callSid) || !from || !to ||
      !recordingCallback || !/^https:\/\//i.test(recordingCallback) ||
      !actionCallback || !/^https:\/\//i.test(actionCallback)) {
    xml(res, 503, '<Response><Say>Jerry phone service is temporarily unavailable.</Say><Hangup/></Response>');
    return;
  }
  try {
    const config = await pool.query(
      `SELECT id,user_id FROM jerry_phone_service_configs
       WHERE provider='twilio' AND status='active' AND phone_number_e164=$1
         AND voice_enabled=true AND voicemail_enabled=true LIMIT 1`,
      [to],
    );
    if (!config.rowCount) {
      xml(res, 404, '<Response><Say>This number is not available.</Say><Hangup/></Response>');
      return;
    }
    const owner = config.rows[0] as { id: string; user_id: number };
    const fromCipher = encryptPhoneField(from, process.env.JERRY_PHONE_DATA_ENCRYPTION_KEY ?? '');
    const toCipher = encryptPhoneField(to, process.env.JERRY_PHONE_DATA_ENCRYPTION_KEY ?? '');
    const eventHash = createHash('sha256').update(JSON.stringify(parameters)).digest('hex');
    const insertedCall = await pool.query(
      `INSERT INTO jerry_phone_calls
       (id,user_id,phone_config_id,provider_call_sid,direction,from_number_ciphertext,
        to_number_ciphertext,call_status,started_at,created_at,updated_at)
       VALUES($1,$2,$3,$4,'inbound',$5,$6,'ringing',now(),now(),now())
       ON CONFLICT(provider_call_sid) DO NOTHING RETURNING id`,
      [randomUUID(), owner.user_id, owner.id, callSid, fromCipher, toCipher],
    );
    if (insertedCall.rowCount) {
      await pool.query(
        `INSERT INTO jerry_phone_audit_events
         (id,user_id,phone_config_id,event_type,subject_id,event_sha256,metadata)
         VALUES($1,$2,$3,'inbound_call',$4,$5,'{"recording":"voicemail_only"}')`,
        [randomUUID(), owner.user_id, owner.id, callSid, eventHash],
      );
    }
    // Hold the shared stop lease through delivery of call-control instructions.
    await withSharedExecutionLease(async () => {
      xml(res, 200, buildInboundVoicemailTwiml(recordingCallback, actionCallback));
    });
  } catch {
    xml(res, 503, '<Response><Say>Jerry phone service is temporarily unavailable.</Say><Hangup/></Response>');
  }
});

/** Mark the inbound call complete after Twilio exits the Record verb, including empty recordings. */
jerryPhoneRouter.post('/webhooks/twilio/voice/action', async (req, res) => {
  const parameters = verifyWebhook(req, 'JERRY_PHONE_TWILIO_VOICE_ACTION_WEBHOOK_URL');
  if (!parameters) {
    xml(res, 403, '<Response><Hangup/></Response>');
    return;
  }
  const callSid = parameters.CallSid;
  if (!callSid || !/^CA[0-9a-fA-F]{32}$/.test(callSid)) {
    xml(res, 400, '<Response><Hangup/></Response>');
    return;
  }
  try {
    const result = await pool.query(
      `UPDATE jerry_phone_calls SET call_status='completed',
         ended_at=COALESCE(ended_at,now()),updated_at=now()
       WHERE provider_call_sid=$1 AND direction='inbound' AND ended_at IS NULL
       RETURNING id,user_id,phone_config_id`,
      [callSid],
    );
    if (result.rowCount) {
      const call = result.rows[0] as { id: string; user_id: number; phone_config_id: string };
      const eventHash = createHash('sha256').update(JSON.stringify(parameters)).digest('hex');
      await pool.query(
        `INSERT INTO jerry_phone_audit_events
         (id,user_id,phone_config_id,event_type,subject_id,event_sha256,metadata)
         VALUES($1,$2,$3,'call_status_changed',$4,$5,'{"status":"completed"}')`,
        [randomUUID(), call.user_id, call.phone_config_id, call.id, eventHash],
      );
    }
    xml(res, 200, '<Response><Hangup/></Response>');
  } catch {
    xml(res, 503, '<Response><Hangup/></Response>');
  }
});

/** Verify provider callback, copy recording into private encrypted storage, then retain no provider media URL. */
jerryPhoneRouter.post('/webhooks/twilio/voicemail/recording', async (req, res) => {
  const parameters = verifyWebhook(req, 'JERRY_PHONE_TWILIO_VOICEMAIL_WEBHOOK_URL');
  if (!parameters) {
    xml(res, 403, '<Response></Response>');
    return;
  }
  const recordingSid = parameters.RecordingSid;
  const callSid = parameters.CallSid;
  const recordingUrl = parameters.RecordingUrl;
  const duration = Number(parameters.RecordingDuration ?? 0);
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const encryptionKey = process.env.JERRY_PHONE_DATA_ENCRYPTION_KEY?.trim();
  const bucket = process.env.JERRY_STORAGE_BUCKET?.trim() || 'jerry-private-storage';
  if (parameters.RecordingStatus !== 'completed' || !recordingSid ||
      !/^RE[0-9a-fA-F]{32}$/.test(recordingSid) || !callSid ||
      !/^CA[0-9a-fA-F]{32}$/.test(callSid) || !recordingUrl ||
      !Number.isInteger(duration) || duration < 0 || duration > 120 ||
      !accountSid || !/^AC[0-9a-fA-F]{32}$/.test(accountSid) || !authToken || !encryptionKey) {
    xml(res, 400, '<Response></Response>');
    return;
  }
  try {
    const call = await pool.query(
      `SELECT c.id,c.user_id,c.phone_config_id,c.voicemail_storage_object_id,u.uid
       FROM jerry_phone_calls c JOIN users u ON u.id=c.user_id
       WHERE c.provider_call_sid=$1 AND c.direction='inbound' LIMIT 1`,
      [callSid],
    );
    if (!call.rowCount) {
      xml(res, 404, '<Response></Response>');
      return;
    }
    const owner = call.rows[0] as {
      id: string; user_id: number; phone_config_id: string; voicemail_storage_object_id: string | null; uid: string;
    };
    if (owner.voicemail_storage_object_id) {
      xml(res, 200, '<Response></Response>');
      return;
    }
    const expectedPath = `/2010-04-01/Accounts/${accountSid}/Recordings/${recordingSid}`;
    const supplied = new URL(recordingUrl);
    if (supplied.protocol !== 'https:' || supplied.hostname !== 'api.twilio.com' ||
        supplied.pathname !== expectedPath || supplied.search || supplied.hash ||
        supplied.username || supplied.password) {
      xml(res, 400, '<Response></Response>');
      return;
    }
    await withSharedExecutionLease(async () => {
      const mediaUrl = `https://api.twilio.com${expectedPath}.mp3`;
      const basic = Buffer.from(`${accountSid}:${authToken}`, 'utf8').toString('base64');
      const mediaResponse = await fetch(mediaUrl, {
        headers: { Authorization: `Basic ${basic}`, Accept: 'audio/mpeg' },
        signal: AbortSignal.timeout(20_000),
        redirect: 'error',
      });
      if (!mediaResponse.ok) throw new Error('Twilio voicemail media retrieval failed.');
      const media = await readBoundedResponse(mediaResponse, 7_800_000);
      const encrypted = encryptVoicemailAudio(media, encryptionKey);
      const ownerHash = createHash('sha256').update(owner.uid, 'utf8').digest('hex');
      const objectKey = `owners/${ownerHash}/voicemail/${recordingSid}.jvvm`;
      const objectId = randomUUID();
      const signed = createNeonStoragePresignedUrl({
        method: 'PUT', bucket, objectKey, contentType: 'application/octet-stream', expiresInSeconds: 120,
      });
      const uploaded = await fetch(signed.url, {
        method: 'PUT', headers: signed.headers, body: new Uint8Array(encrypted),
        signal: AbortSignal.timeout(20_000), redirect: 'error',
      });
      if (!uploaded.ok) throw new Error('Private voicemail storage rejected the upload.');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const object = await client.query(
          `INSERT INTO storage_objects(id,user_id,object_key,content_type,file_name,byte_size)
           VALUES($1,$2,$3,'application/octet-stream',$4,$5)
           ON CONFLICT(object_key) DO UPDATE SET object_key=EXCLUDED.object_key
           RETURNING id`,
          [objectId, owner.user_id, objectKey, `voicemail-${recordingSid}.jvvm`, encrypted.length],
        );
        const storageId = object.rows[0].id as string;
        const savedCall = await client.query(
          `UPDATE jerry_phone_calls
           SET voicemail_storage_object_id=$2,voicemail_duration_seconds=$3,
               call_status='completed',ended_at=now(),updated_at=now()
           WHERE id=$1 AND voicemail_storage_object_id IS NULL RETURNING id`,
          [owner.id, storageId, duration],
        );
        const eventHash = createHash('sha256').update(JSON.stringify(parameters)).digest('hex');
        if (savedCall.rowCount) {
          await client.query(
            `INSERT INTO jerry_phone_audit_events
             (id,user_id,phone_config_id,event_type,subject_id,event_sha256,metadata)
             VALUES($1,$2,$3,'voicemail_saved',$4,$5,'{"encrypted":true,"storage":"private"}')`,
            [randomUUID(), owner.user_id, owner.phone_config_id, owner.id, eventHash],
          );
        }
        await client.query(
          `INSERT INTO jerry_phone_webhook_inbox
           (id,provider,provider_event_key,payload_sha256,signature_verified,processing_status,processed_at)
           VALUES($1,'twilio',$2,$3,true,'processed',now())
           ON CONFLICT(provider,provider_event_key) DO UPDATE
           SET processing_status='processed',processed_at=now(),payload_sha256=EXCLUDED.payload_sha256`,
          [randomUUID(), recordingSid, eventHash],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }

    });
    xml(res, 200, '<Response></Response>');
  } catch {
    // Never log voicemail bytes, caller numbers, webhook fields, or provider credentials.
    xml(res, 503, '<Response></Response>');
  }
});

/** Owner-only call history; no third-party phone numbers are returned in plaintext. */
jerryPhoneRouter.get('/calls', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await pool.query(
      `SELECT c.id,c.direction,c.call_status,c.duration_seconds,
              c.voicemail_duration_seconds,c.created_at,
              (c.voicemail_storage_object_id IS NOT NULL) AS has_voicemail
       FROM users u JOIN jerry_phone_calls c ON c.user_id=u.id
       WHERE u.uid=$1 ORDER BY c.created_at DESC LIMIT 50`,
      [req.user!.uid],
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ calls: result.rows });
  } catch {
    res.status(503).json({ error: 'Jerry call history is temporarily unavailable.' });
  }
});

/** Owner-only voicemail index. Audio itself is never exposed through a public object URL. */
jerryPhoneRouter.get('/voicemails', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await pool.query(
      `SELECT c.id,c.created_at,c.voicemail_duration_seconds,s.byte_size
       FROM users u JOIN jerry_phone_calls c ON c.user_id=u.id
       JOIN storage_objects s ON s.id=c.voicemail_storage_object_id
       WHERE u.uid=$1 ORDER BY c.created_at DESC LIMIT 50`,
      [req.user!.uid],
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ voicemails: result.rows });
  } catch {
    res.status(503).json({ error: 'Jerry voicemail list is temporarily unavailable.' });
  }
});

/** Decrypt private voicemail only after matching the authenticated owner to the call record. */
jerryPhoneRouter.get('/voicemails/:callId/audio', requireAuth, async (req: AuthRequest, res) => {
  const key = process.env.JERRY_PHONE_DATA_ENCRYPTION_KEY?.trim();
  if (!key) {
    res.status(503).json({ error: 'Jerry voicemail encryption is not configured.' });
    return;
  }
  try {
    const result = await pool.query(
      `SELECT s.object_key FROM users u
       JOIN jerry_phone_calls c ON c.user_id=u.id
       JOIN storage_objects s ON s.id=c.voicemail_storage_object_id
       WHERE u.uid=$1 AND c.id=$2 LIMIT 1`,
      [req.user!.uid, req.params.callId],
    );
    if (!result.rowCount) {
      res.status(404).json({ error: 'Voicemail not found.' });
      return;
    }
    await withSharedExecutionLease(async () => {
      const bucket = process.env.JERRY_STORAGE_BUCKET?.trim() || 'jerry-private-storage';
      const signed = createNeonStoragePresignedUrl({
        method: 'GET', bucket, objectKey: result.rows[0].object_key as string, expiresInSeconds: 60,
      });
      const stored = await fetch(signed.url, { signal: AbortSignal.timeout(15_000), redirect: 'error' });
      if (!stored.ok) {
        res.status(503).json({ error: 'Jerry voicemail storage is unavailable.' });
        return;
      }
      const envelope = await readBoundedResponse(stored, 8_000_000);
      const audio = decryptVoicemailAudio(envelope, key);
      res.setHeader('Cache-Control', 'no-store, private');
      res.setHeader('Content-Disposition', 'inline; filename="jerry-voicemail.mp3"');
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(audio);
    });
  } catch {
    res.status(503).json({ error: 'Jerry voicemail playback is temporarily unavailable.' });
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
    await withSharedExecutionLease(async () => {
      const result = await pool.query(
        `INSERT INTO jerry_phone_device_presence
         (id,user_id,device_registration_id,connection_state,last_heartbeat_at,updated_at)
         SELECT $1,u.id,d.id,$3,now(),now()
         FROM users u
         JOIN device_registrations d ON d.user_id=u.id
         WHERE u.uid=$2 AND d.id=$4 AND d.status='active'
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
    });
  } catch (error) {
    const stopped = error instanceof Error && /emergency stop is engaged/i.test(error.message);
    res.status(stopped ? 423 : 503).json({
      error: stopped
        ? 'Jerry emergency stop is engaged; device presence updates are suspended.'
        : 'Jerry device presence could not be updated.',
    });
  }
});

/** Issue a 60-second incoming-only Voice SDK token to an owner-approved, online device. */
jerryPhoneRouter.post('/voice/token', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (await isSharedExecutionStopped()) {
      res.status(423).json({ error: 'Jerry emergency stop is engaged; incoming voice access is disabled.' });
      return;
    }
  } catch {
    res.status(503).json({ error: 'Jerry execution control is unavailable; voice access is disabled.' });
    return;
  }
  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => key !== 'deviceRegistrationId') ||
      typeof body.deviceRegistrationId !== 'string' ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(body.deviceRegistrationId)) {
    res.status(400).json({ error: 'An approved device registration is required.' });
    return;
  }
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim() ?? '';
  const apiKeySid = process.env.TWILIO_API_KEY_SID?.trim() ?? '';
  const apiKeySecret = process.env.TWILIO_API_KEY_SECRET?.trim() ?? '';
  const pushCredentialSid = process.env.TWILIO_PUSH_CREDENTIAL_SID?.trim() ?? '';
  if (!accountSid || !apiKeySid || !apiKeySecret || !/^CR[0-9a-fA-F]{32}$/.test(pushCredentialSid)) {
    res.status(503).json({ error: 'Jerry incoming voice and FCM push credentials are not configured.' });
    return;
  }
  try {
    const eligible = await pool.query(
      `SELECT c.id
       FROM users u
       JOIN device_registrations d ON d.user_id=u.id
       JOIN jerry_phone_device_presence p ON p.user_id=u.id AND p.device_registration_id=d.id
       JOIN jerry_phone_service_configs c ON c.user_id=u.id
       WHERE u.uid=$1 AND d.id=$2 AND d.status='active'
         AND p.connection_state='online' AND p.last_heartbeat_at>now()-interval '90 seconds'
         AND c.status='active' AND c.voice_enabled=true
       ORDER BY c.created_at DESC LIMIT 1`,
      [req.user!.uid, body.deviceRegistrationId],
    );
    if (!eligible.rowCount) {
      res.status(403).json({ error: 'Live voice is available only to an active phone service and an online, owner-approved device.' });
      return;
    }
    // Re-check after database eligibility work so a newly engaged emergency stop
    // cannot race token issuance.
    if (await isSharedExecutionStopped()) {
      res.status(423).json({ error: 'Jerry emergency stop is engaged; incoming voice access is disabled.' });
      return;
    }
    await withSharedExecutionLease(async () => {
      const identity = `jerry_${createHash('sha256').update(req.user!.uid, 'utf8').digest('hex').slice(0, 32)}`;
      const token = createTwilioIncomingVoiceToken({
        accountSid, apiKeySid, apiKeySecret, identity, pushCredentialSid, ttlSeconds: 60,
      });
      res.setHeader('Cache-Control', 'no-store, private');
      res.setHeader('Pragma', 'no-cache');
      res.status(200).json({
        token: token.token,
        identity: token.identity,
        expiresAt: token.expiresAt,
        capabilities: { incoming: true, outgoing: false },
      });
    });
  } catch {
    res.status(503).json({ error: 'Jerry incoming voice token could not be issued.' });
  }
});

/** Issue a short-lived, call-specific permit only after rechecking owner, device, service and emergency-stop state. */
jerryPhoneRouter.post('/voice/accept/authorize', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (await isSharedExecutionStopped()) {
      res.status(423).json({ error: 'Jerry emergency stop is engaged; call acceptance is disabled.' });
      return;
    }
  } catch {
    res.status(503).json({ error: 'Jerry execution control is unavailable; call acceptance is disabled.' });
    return;
  }
  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !['deviceRegistrationId','callSid'].includes(key)) ||
      typeof body.deviceRegistrationId !== 'string' ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(body.deviceRegistrationId) ||
      typeof body.callSid !== 'string' || !/^CA[0-9a-fA-F]{32}$/.test(body.callSid)) {
    res.status(400).json({ error: 'An approved device ID and valid incoming call SID are required.' });
    return;
  }
  try {
    const eligible = await pool.query(
      `SELECT call.id AS call_id, config.id AS config_id, device.id AS device_id
       FROM users owner
       JOIN jerry_phone_calls call ON call.user_id=owner.id
       JOIN jerry_phone_service_configs config
         ON config.id=call.phone_config_id AND config.user_id=owner.id
       JOIN device_registrations device
         ON device.user_id=owner.id AND device.id=$3 AND device.status='active'
       JOIN jerry_phone_device_presence presence
         ON presence.user_id=owner.id AND presence.device_registration_id=device.id
       WHERE owner.uid=$1 AND call.provider_call_sid=$2
         AND call.direction='inbound' AND call.call_status='ringing'
         AND config.status='active' AND config.voice_enabled=true
         AND presence.connection_state='online'
         AND presence.last_heartbeat_at>now()-interval '90 seconds'
       LIMIT 1`,
      [req.user!.uid, body.callSid, body.deviceRegistrationId],
    );
    if (!eligible.rowCount) {
      res.status(403).json({ error: 'This incoming call is not eligible for acceptance by the active, approved device.' });
      return;
    }
    // Re-check after eligibility lookup to close the ordinary stop/lookup race.
    if (await isSharedExecutionStopped()) {
      res.status(423).json({ error: 'Jerry emergency stop is engaged; call acceptance is disabled.' });
      return;
    }
    await withSharedExecutionLease(async () => {
      const rawPermit = randomBytes(32).toString('base64url');
      const permitHash = createHash('sha256').update(rawPermit, 'utf8').digest('hex');
      await pool.query(
        `DELETE FROM jerry_phone_call_acceptance_grants
         WHERE provider_call_sid=$1 AND consumed_at IS NULL AND expires_at<=now()`,
        [body.callSid],
      );
      const grant = await pool.query(
        `INSERT INTO jerry_phone_call_acceptance_grants
         (id,user_id,phone_config_id,phone_call_id,provider_call_sid,device_registration_id,
          permit_sha256,expires_at,created_at)
         VALUES($1,(SELECT id FROM users WHERE uid=$2),$3,$4,$5,$6,$7,now()+interval '30 seconds',now())
         ON CONFLICT(provider_call_sid) DO NOTHING
         RETURNING expires_at`,
        [randomUUID(), req.user!.uid, eligible.rows[0].config_id, eligible.rows[0].call_id,
          body.callSid, eligible.rows[0].device_id, permitHash],
      );
      if (!grant.rowCount) {
        res.status(409).json({ error: 'A permit for this call is already active or has already been consumed.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store, private');
      res.setHeader('Pragma', 'no-cache');
      res.status(200).json({
        authorized: true,
        callSid: body.callSid,
        permit: rawPermit,
        expiresAt: grant.rows[0].expires_at,
      });
    });
  } catch {
    res.status(503).json({ error: 'Jerry could not authorize this incoming call.' });
  }
});

/** Consume the call-specific permit once, immediately before the native SDK accepts the invite. */
jerryPhoneRouter.post('/voice/accept/consume', requireAuth, async (req: AuthRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !['deviceRegistrationId','callSid','permit'].includes(key)) ||
      typeof body.deviceRegistrationId !== 'string' ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(body.deviceRegistrationId) ||
      typeof body.callSid !== 'string' || !/^CA[0-9a-fA-F]{32}$/.test(body.callSid) ||
      typeof body.permit !== 'string' || !/^[A-Za-z0-9_-]{40,64}$/.test(body.permit)) {
    res.status(400).json({ error: 'A device ID, call SID and valid one-time permit are required.' });
    return;
  }
  try {
    const permitHash = createHash('sha256').update(body.permit, 'utf8').digest('hex');
    await withSharedExecutionLease(async () => {
      const consumed = await pool.query(
        `UPDATE jerry_phone_call_acceptance_grants grant_row
         SET consumed_at=now()
         FROM users owner,device_registrations device,jerry_phone_device_presence presence,
              jerry_phone_service_configs config,jerry_phone_calls call
         WHERE grant_row.user_id=owner.id AND owner.uid=$1
           AND grant_row.provider_call_sid=$2 AND grant_row.permit_sha256=$3
           AND grant_row.device_registration_id=$4 AND device.id=grant_row.device_registration_id
           AND device.user_id=owner.id AND device.status='active'
           AND presence.user_id=owner.id AND presence.device_registration_id=device.id
           AND presence.connection_state='online'
           AND presence.last_heartbeat_at>now()-interval '90 seconds'
           AND config.id=grant_row.phone_config_id AND config.user_id=owner.id
           AND config.status='active' AND config.voice_enabled=true
           AND call.id=grant_row.phone_call_id AND call.user_id=owner.id
           AND call.provider_call_sid=grant_row.provider_call_sid
           AND call.direction='inbound' AND call.call_status='ringing'
           AND grant_row.expires_at>now() AND grant_row.consumed_at IS NULL
         RETURNING grant_row.id`,
        [req.user!.uid, body.callSid, permitHash, body.deviceRegistrationId],
      );
      if (!consumed.rowCount) {
        res.status(403).json({ error: 'The call permit is invalid, expired, already used, or no longer eligible.' });
        return;
      }
      // Send the acceptance authorization while the shared emergency-stop
      // row lock is still held. An owner stop cannot commit between permit
      // consumption and delivery of this one-time authorization response.
      res.setHeader('Cache-Control', 'no-store, private');
      res.status(200).json({ authorized: true, callSid: body.callSid, consumed: true });
    });
  } catch (error) {
    const stopped = error instanceof Error && /emergency stop is engaged/i.test(error.message);
    res.status(stopped ? 423 : 503).json({
      error: stopped
        ? 'Jerry emergency stop is engaged; call acceptance is disabled.'
        : 'Jerry could not consume the incoming call permit.',
    });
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
