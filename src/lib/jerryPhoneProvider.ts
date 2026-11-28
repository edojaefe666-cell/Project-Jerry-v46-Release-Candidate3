import { createHmac, timingSafeEqual, createCipheriv, randomBytes } from 'node:crypto';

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
