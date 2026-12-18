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
const KEYRING_ENV = 'JERRY_INTEGRATION_ENCRYPTION_KEYRING';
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

function parseKeyVersion(value: string | undefined): number {
  if (!value || !/^[1-9][0-9]{0,8}$/.test(value)) {
    throw new Error('Integration credential encryption is unavailable: active key version is missing.');
  }
  const version = Number(value);
  if (!Number.isSafeInteger(version)) throw new Error('Integration credential encryption key version is invalid.');
  return version;
}

/**
 * A configured keyring is a JSON object mapping positive key versions to canonical
 * base64url-encoded 32-byte keys. Keep old versions until every envelope has been
 * re-encrypted and verified. The single-key variables remain a legacy fallback.
 */
function getKeyForVersion(requestedVersion?: number): { key: Buffer; keyVersion: number } {
  const activeVersion = parseKeyVersion(process.env[KEY_VERSION_ENV]?.trim());
  const encodedKeyring = process.env[KEYRING_ENV]?.trim();
  if (encodedKeyring) {
    if (encodedKeyring.length > 16_384) throw new Error('Integration credential keyring is too large.');
    let parsed: unknown;
    try { parsed = JSON.parse(encodedKeyring); }
    catch { throw new Error('Integration credential keyring JSON is invalid.'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
        Object.getPrototypeOf(parsed) !== Object.prototype) {
      throw new Error('Integration credential keyring must be a plain version map.');
    }
    const entries = Object.entries(parsed as Record<string, unknown>);
    if (entries.length < 1 || entries.length > 20) {
      throw new Error('Integration credential keyring must contain between one and twenty keys.');
    }
    const keys = new Map<number, Buffer>();
    for (const [versionText, encoded] of entries) {
      if (!/^[1-9][0-9]{0,8}$/.test(versionText) || typeof encoded !== 'string') {
        throw new Error('Integration credential keyring contains an invalid entry.');
      }
      const key = decodeBase64Url(encoded, 128);
      if (key.byteLength !== 32) throw new Error('Integration credential keyring keys must be 32 bytes.');
      keys.set(Number(versionText), key);
    }
    const selectedVersion = requestedVersion ?? activeVersion;
    const selectedKey = keys.get(selectedVersion);
    if (!selectedKey) throw new Error('Encrypted integration credential key version is unavailable.');
    return { key: selectedKey, keyVersion: selectedVersion };
  }

  const encodedKey = process.env[KEY_ENV]?.trim();
  if (!encodedKey) {
    throw new Error('Integration credential encryption is unavailable: key configuration is missing.');
  }
  const key = decodeBase64Url(encodedKey, 128);
  if (key.byteLength !== 32) throw new Error('Integration credential encryption key configuration is invalid.');
  const selectedVersion = requestedVersion ?? activeVersion;
  if (selectedVersion !== activeVersion) {
    throw new Error('Encrypted integration credential key version is unavailable.');
  }
  return { key, keyVersion: selectedVersion };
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
  const { key, keyVersion } = getKeyForVersion();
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
  const { key, keyVersion } = getKeyForVersion(envelope.keyVersion);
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
