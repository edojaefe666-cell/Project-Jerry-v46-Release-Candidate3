import { createHmac, timingSafeEqual, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export type TwilioWebhookParameters = Record<string, string>;

export function buildTwilioSignature(
  authToken: string,
  exactPublicUrl: string,
  parameters: TwilioWebhookParameters,
): string {
  if (!authToken || !/^https:\/\//i.test(exactPublicUrl)) {
    throw new Error('Twilio webhook verification is not configured safely.');
  }
  const canonical = Object.keys(parameters).sort().reduce(
    (value, key) => value + key + parameters[key],
    exactPublicUrl,
  );
  return createHmac('sha1', authToken).update(canonical, 'utf8').digest('base64');
}

export function verifyTwilioSignature(
  authToken: string,
  exactPublicUrl: string,
  parameters: TwilioWebhookParameters,
  suppliedSignature: string | undefined,
): boolean {
  if (!suppliedSignature || !authToken || !exactPublicUrl) return false;
  let expected: string;
  try { expected = buildTwilioSignature(authToken, exactPublicUrl, parameters); }
  catch { return false; }
  const supplied = Buffer.from(suppliedSignature, 'utf8');
  const wanted = Buffer.from(expected, 'utf8');
  return supplied.length === wanted.length && timingSafeEqual(supplied, wanted);
}

export function encryptPhoneField(plaintext: string, base64Key: string): string {
  const key = Buffer.from(base64Key, 'base64');
  if (key.length !== 32) throw new Error('Jerry phone encryption key must decode to exactly 32 bytes.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.from(JSON.stringify({
    version: 1,
    algorithm: 'AES-256-GCM',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  })).toString('base64');
}

export function mapTwilioMessageStatus(status: string): 'queued' | 'sending' | 'sent' | 'delivered' | 'undelivered' | 'failed' {
  switch (status.toLowerCase()) {
    case 'accepted':
    case 'scheduled':
    case 'queued': return 'queued';
    case 'sending': return 'sending';
    case 'sent': return 'sent';
    case 'delivered': return 'delivered';
    case 'undelivered': return 'undelivered';
    case 'failed':
    case 'canceled': return 'failed';
    default: return 'failed';
  }
}

export function decryptPhoneField(envelopeBase64: string, base64Key: string): string {
  const key = Buffer.from(base64Key, 'base64');
  if (key.length !== 32) throw new Error('Jerry phone encryption key must decode to exactly 32 bytes.');
  const envelope = JSON.parse(Buffer.from(envelopeBase64, 'base64').toString('utf8')) as {
    version?: number; algorithm?: string; iv?: string; tag?: string; ciphertext?: string;
  };
  if (envelope.version !== 1 || envelope.algorithm !== 'AES-256-GCM' ||
      !envelope.iv || !envelope.tag || !envelope.ciphertext) {
    throw new Error('Jerry phone encrypted field envelope is invalid.');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

const VOICEMAIL_MAGIC = Buffer.from('JERRYVM1', 'ascii');

/** Encrypt voicemail bytes with an authenticated envelope before private object storage. */
export function encryptVoicemailAudio(plaintext: Buffer, base64Key: string): Buffer {
  const key = Buffer.from(base64Key, 'base64');
  if (key.length !== 32) throw new Error('Jerry phone encryption key must decode to exactly 32 bytes.');
  if (!Buffer.isBuffer(plaintext) || plaintext.length < 1 || plaintext.length > 7_800_000) {
    throw new Error('Voicemail audio size is invalid.');
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([VOICEMAIL_MAGIC, iv, cipher.getAuthTag(), ciphertext]);
}

/** Decrypt only after the authenticated owner has passed the call-level ownership check. */
export function decryptVoicemailAudio(envelope: Buffer, base64Key: string): Buffer {
  const key = Buffer.from(base64Key, 'base64');
  if (key.length !== 32) throw new Error('Jerry phone encryption key must decode to exactly 32 bytes.');
  if (!Buffer.isBuffer(envelope) || envelope.length < 36 ||
      !envelope.subarray(0, VOICEMAIL_MAGIC.length).equals(VOICEMAIL_MAGIC)) {
    throw new Error('Jerry voicemail envelope is invalid.');
  }
  const iv = envelope.subarray(8, 20);
  const tag = envelope.subarray(20, 36);
  const ciphertext = envelope.subarray(36);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function buildInboundVoicemailTwiml(recordingCallbackUrl: string, actionUrl: string): string {
  const validateCallback = (value: string): string => {
    let url: URL;
    try { url = new URL(value); }
    catch { throw new Error('Voicemail callback URL is invalid.'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
      throw new Error('Voicemail callback URL must be a clean HTTPS URL.');
    }
    return url.toString().replace(/&/g, '&amp;').replace(/"/g, '&quot;')
      .replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&apos;');
  };
  const recordingCallback = validateCallback(recordingCallbackUrl);
  const actionCallback = validateCallback(actionUrl);
  return `<?xml version="1.0" encoding="UTF-8"?><Response>
    <Say voice="alice">You have reached Jerry. NOT AVAILABLE. Please leave a message after the tone. Your message will be encrypted and stored for the account owner.</Say>
    <Record maxLength="120" playBeep="true" trim="trim-silence" action="${actionCallback}" method="POST" recordingStatusCallback="${recordingCallback}" recordingStatusCallbackMethod="POST"/>
    <Say voice="alice">Thank you. Your message has been saved for Jerry.</Say><Hangup/>
  </Response>`;
}

export type TwilioVoiceTokenInput = {
  accountSid: string;
  apiKeySid: string;
  apiKeySecret: string;
  identity: string;
  pushCredentialSid?: string;
  ttlSeconds?: number;
  now?: Date;
};

/** Short-lived incoming-only Voice SDK token. Deliberately grants no outbound calling permission. */
export function createTwilioIncomingVoiceToken(input: TwilioVoiceTokenInput): {
  token: string; expiresAt: string; identity: string;
} {
  if (!/^AC[0-9a-fA-F]{32}$/.test(input.accountSid) ||
      !/^SK[0-9a-fA-F]{32}$/.test(input.apiKeySid) ||
      !input.apiKeySecret || input.apiKeySecret.length < 20 ||
      !/^[A-Za-z0-9_]{3,64}$/.test(input.identity) ||
      (input.pushCredentialSid !== undefined && !/^CR[0-9a-fA-F]{32}$/.test(input.pushCredentialSid))) {
    throw new Error('Twilio incoming voice token configuration is invalid.');
  }
  const ttl = input.ttlSeconds ?? 600;
  if (!Number.isInteger(ttl) || ttl < 60 || ttl > 3600) {
    throw new Error('Twilio voice token lifetime must be between 60 and 3600 seconds.');
  }
  const now = input.now ?? new Date();
  const issuedAt = Math.floor(now.getTime() / 1000);
  if (!Number.isFinite(issuedAt) || issuedAt <= 0) throw new Error('Twilio token clock is invalid.');
  const expiresAtEpoch = issuedAt + ttl;
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
  const header = encode({ typ: 'JWT', alg: 'HS256', cty: 'twilio-fpa;v=1' });
  const payload = encode({
    jti: `${input.apiKeySid}-${issuedAt}`,
    iss: input.apiKeySid,
    sub: input.accountSid,
    iat: issuedAt,
    exp: expiresAtEpoch,
    grants: {
      identity: input.identity,
      voice: {
        incoming: { allow: true },
        ...(input.pushCredentialSid ? { push_credential_sid: input.pushCredentialSid } : {}),
      },
    },
  });
  const unsigned = `${header}.${payload}`;
  const signature = createHmac('sha256', input.apiKeySecret).update(unsigned, 'utf8').digest('base64url');
  return {
    token: `${unsigned}.${signature}`,
    expiresAt: new Date(expiresAtEpoch * 1000).toISOString(),
    identity: input.identity,
  };
}
