import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export type SeoPublishingVaultPlatform = 'wordpress' | 'shopify' | 'webflow';

export interface SeoPublishingTokenContext {
  ownerUid: string;
  platform: SeoPublishingVaultPlatform;
  connectionId: string;
}

export interface EncryptedSeoPublishingToken {
  version: 1;
  algorithm: 'AES-256-GCM';
  keyVersion: number;
  iv: string;
  authTag: string;
  ciphertext: string;
}

export interface SeoPublishingTokenVault {
  put(context: SeoPublishingTokenContext, tokenSet: Record<string, unknown>): Promise<string>;
  get(reference: string, context: SeoPublishingTokenContext): Promise<Record<string, unknown> | null>;
  delete(reference: string, context: SeoPublishingTokenContext): Promise<void>;
}

const MAX_TOKEN_BYTES = 32_768;
const REF_PATTERN = /^vault:[a-f0-9-]{36}$/;

function validateContext(context: SeoPublishingTokenContext): void {
  if (!context || typeof context.ownerUid !== 'string' || !context.ownerUid.trim() ||
      context.ownerUid.length > 256 ||
      !['wordpress', 'shopify', 'webflow'].includes(context.platform) ||
      typeof context.connectionId !== 'string' ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(context.connectionId)) {
    throw new Error('Publishing token-vault context is invalid.');
  }
}

function associatedData(context: SeoPublishingTokenContext): Buffer {
  validateContext(context);
  return Buffer.from(JSON.stringify({
    purpose: 'jerry-seo-publishing-token-vault-v1',
    ownerUid: context.ownerUid,
    platform: context.platform,
    connectionId: context.connectionId,
  }), 'utf8');
}

export function parseSeoPublishingVaultKey(value: string | undefined): Buffer {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
    throw new Error('JERRY_SEO_PUBLISHING_VAULT_KEY must be a base64url-encoded 32-byte key.');
  }
  const key = Buffer.from(value, 'base64url');
  if (key.length !== 32 || key.toString('base64url') !== value) {
    throw new Error('JERRY_SEO_PUBLISHING_VAULT_KEY must decode to exactly 32 bytes.');
  }
  return key;
}

export function encryptSeoPublishingTokenSet(
  tokenSet: Record<string, unknown>,
  context: SeoPublishingTokenContext,
  key: Uint8Array,
  keyVersion = 1,
): EncryptedSeoPublishingToken {
  const aad = associatedData(context);
  if (!tokenSet || typeof tokenSet !== 'object' || Array.isArray(tokenSet) ||
      !Number.isSafeInteger(keyVersion) || keyVersion < 1 ||
      !(key instanceof Uint8Array) || key.byteLength !== 32) {
    throw new Error('Publishing token payload or encryption key is invalid.');
  }
  const plaintext = Buffer.from(JSON.stringify(tokenSet), 'utf8');
  if (plaintext.length < 2 || plaintext.length > MAX_TOKEN_BYTES) {
    throw new Error('Publishing token payload exceeds the vault size limit.');
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key), iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    version: 1,
    algorithm: 'AES-256-GCM',
    keyVersion,
    iv: iv.toString('base64url'),
    authTag: cipher.getAuthTag().toString('base64url'),
    ciphertext: ciphertext.toString('base64url'),
  };
}

export function decryptSeoPublishingTokenSet(
  envelope: EncryptedSeoPublishingToken,
  context: SeoPublishingTokenContext,
  key: Uint8Array,
): Record<string, unknown> {
  associatedData(context);
  if (!envelope || envelope.version !== 1 || envelope.algorithm !== 'AES-256-GCM' ||
      !Number.isSafeInteger(envelope.keyVersion) || envelope.keyVersion < 1 ||
      typeof envelope.iv !== 'string' || typeof envelope.authTag !== 'string' ||
      typeof envelope.ciphertext !== 'string' ||
      !/^[A-Za-z0-9_-]{16}$/.test(envelope.iv) ||
      !/^[A-Za-z0-9_-]{22}$/.test(envelope.authTag) ||
      !/^[A-Za-z0-9_-]+$/.test(envelope.ciphertext) ||
      envelope.ciphertext.length > 43_692 ||
      !(key instanceof Uint8Array) || key.byteLength !== 32) {
    throw new Error('Publishing token-vault envelope is invalid.');
  }
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key), Buffer.from(envelope.iv, 'base64url'));
  decipher.setAAD(associatedData(context));
  decipher.setAuthTag(Buffer.from(envelope.authTag, 'base64url'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64url')),
    decipher.final(),
  ]);
  if (plaintext.length > MAX_TOKEN_BYTES) throw new Error('Publishing token payload exceeds the vault size limit.');
  const parsed: unknown = JSON.parse(plaintext.toString('utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Publishing token-vault payload is malformed.');
  }
  return parsed as Record<string, unknown>;
}

export function createSeoPublishingVaultReference(): string {
  return 'vault:' + randomBytes(16).toString('hex').replace(
    /^(.{8})(.{4})(.{4})(.{4})(.{12})$/,
    '$1-$2-$3-$4-$5',
  );
}

export function validateSeoPublishingVaultReferenceShape(reference: string): string {
  if (typeof reference !== 'string' || !REF_PATTERN.test(reference)) {
    throw new Error('Publishing token-vault reference is invalid.');
  }
  return reference;
}
