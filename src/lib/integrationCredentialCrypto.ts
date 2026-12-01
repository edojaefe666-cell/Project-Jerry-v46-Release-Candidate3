import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export const INTEGRATION_CREDENTIAL_PROVIDERS = [
  'google_search_console',
  'bing_webmaster',
  'google_analytics',
  'cloudflare',
] as const;

export type IntegrationCredentialProvider = typeof INTEGRATION_CREDENTIAL_PROVIDERS[number];

export interface IntegrationCredentialContext {
  ownerUid: string;
  provider: IntegrationCredentialProvider;
  integrationId: string;
}

export interface EncryptedIntegrationCredential {
  schemaVersion: 1;
  algorithm: 'A256GCM';
  keyVersion: number;
  iv: string;
  ciphertext: string;
}

const KEY_ENV = 'JERRY_INTEGRATION_ENCRYPTION_KEY';
const KEY_VERSION_ENV = 'JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION';
const MAX_SECRET_LENGTH = 16_384;

function encodeBase64Url(value: Buffer): string {
  return value.toString('base64url');
}

function decodeBase64Url(value: string, maxLength: number): Buffer {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength ||
      !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('Encrypted integration credential encoding is invalid.');
  }
  const decoded = Buffer.from(value, 'base64url');
  if (encodeBase64Url(decoded) !== value) {
    throw new Error('Encrypted integration credential encoding is not canonical.');
  }
  return decoded;
}

function validateContext(context: IntegrationCredentialContext): void {
  if (!context || typeof context !== 'object' ||
      typeof context.ownerUid !== 'string' || !context.ownerUid.trim() || context.ownerUid.length > 160 ||
      !INTEGRATION_CREDENTIAL_PROVIDERS.includes(context.provider) ||
      typeof context.integrationId !== 'string' ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(context.integrationId)) {
    throw new Error('Integration credential context is invalid.');
  }
}

function getKeyConfiguration(): { key: Buffer; keyVersion: number } {
  const encodedKey = process.env[KEY_ENV]?.trim();
  const encodedVersion = process.env[KEY_VERSION_ENV]?.trim();
  if (!encodedKey || !encodedVersion || !/^[1-9][0-9]{0,8}$/.test(encodedVersion)) {
    throw new Error('Integration credential encryption is unavailable: key configuration is missing.');
  }
  const key = decodeBase64Url(encodedKey, 128);
  const keyVersion = Number(encodedVersion);
  if (key.byteLength !== 32 || !Number.isSafeInteger(keyVersion)) {
    throw new Error('Integration credential encryption key configuration is invalid.');
  }
  return { key, keyVersion };
}

function associatedData(context: IntegrationCredentialContext, keyVersion: number): Buffer {
  return Buffer.from(JSON.stringify({
    schemaVersion: 1,
    ownerUid: context.ownerUid,
    provider: context.provider,
    integrationId: context.integrationId,
    keyVersion,
  }), 'utf8');
}

/** Encrypts an OAuth secret for server-side storage. Plaintext is never returned in the envelope. */
export function encryptIntegrationCredential(
  context: IntegrationCredentialContext,
  plaintext: string,
): EncryptedIntegrationCredential {
  validateContext(context);
  if (typeof plaintext !== 'string' || plaintext.length === 0 || plaintext.length > MAX_SECRET_LENGTH) {
    throw new Error('Integration credential secret is invalid.');
  }
  const { key, keyVersion } = getKeyConfiguration();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  cipher.setAAD(associatedData(context, keyVersion));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return {
    schemaVersion: 1,
    algorithm: 'A256GCM',
    keyVersion,
    iv: encodeBase64Url(iv),
    ciphertext: encodeBase64Url(encrypted),
  };
}

/** Decrypts only when the caller supplies the exact owner/provider/integration context. */
export function decryptIntegrationCredential(
  context: IntegrationCredentialContext,
  envelope: EncryptedIntegrationCredential,
): string {
  validateContext(context);
  if (!envelope || envelope.schemaVersion !== 1 || envelope.algorithm !== 'A256GCM' ||
      !Number.isSafeInteger(envelope.keyVersion) || envelope.keyVersion < 1) {
    throw new Error('Encrypted integration credential envelope is invalid.');
  }
  const { key, keyVersion } = getKeyConfiguration();
  if (envelope.keyVersion !== keyVersion) {
    throw new Error('Encrypted integration credential key version is unavailable.');
  }
  const iv = decodeBase64Url(envelope.iv, 32);
  const ciphertext = decodeBase64Url(envelope.ciphertext, MAX_SECRET_LENGTH * 2);
  if (iv.byteLength !== 12 || ciphertext.byteLength < 17 || ciphertext.byteLength > MAX_SECRET_LENGTH + 16) {
    throw new Error('Encrypted integration credential envelope has invalid lengths.');
  }
  const tag = ciphertext.subarray(ciphertext.length - 16);
  const body = ciphertext.subarray(0, ciphertext.length - 16);
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  decipher.setAAD(associatedData(context, keyVersion));
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('Encrypted integration credential authentication failed.');
  }
}
