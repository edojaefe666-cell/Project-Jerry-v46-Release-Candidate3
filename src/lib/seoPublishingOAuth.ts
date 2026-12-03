import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export type SeoPublishingOAuthPlatform = 'wordpress' | 'shopify' | 'webflow';

export interface SeoPublishingOAuthStateRecord {
  stateHash: string;
  ownerUid: string;
  platform: SeoPublishingOAuthPlatform;
  redirectUri: string;
  createdAt: string;
  expiresAt: string;
  consumedAt: string | null;
}

export interface SeoPublishingOAuthStateInput {
  state: string;
  ownerUid: string;
  platform: SeoPublishingOAuthPlatform;
  redirectUri: string;
  now?: Date;
}

export interface SeoPublishingOAuthStateResult {
  state: string;
  record: SeoPublishingOAuthStateRecord;
}

export type SeoPublishingOAuthStateValidation =
  | { ok: true }
  | { ok: false; reason: 'invalid_state' | 'owner_mismatch' | 'platform_mismatch' | 'redirect_uri_mismatch' | 'expired' | 'already_consumed' | 'invalid_record' };

const STATE_TTL_MS = 10 * 60 * 1000;
const STATE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function validRedirectUri(value: string): boolean {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    return (url.protocol === 'https:' || (local && url.protocol === 'http:')) &&
      !url.username && !url.password && !url.hash && !url.search;
  } catch {
    return false;
  }
}

/**
 * Creates high-entropy OAuth state. Persist only record.stateHash; never log or
 * persist the returned raw state. State is bound to the authenticated owner,
 * provider and exact registered callback URI for ten minutes.
 */
export function createSeoPublishingOAuthState(
  ownerUid: string,
  platform: SeoPublishingOAuthPlatform,
  redirectUri: string,
  now = new Date(),
): SeoPublishingOAuthStateResult {
  if (typeof ownerUid !== 'string' || ownerUid.trim().length < 1 || ownerUid.length > 256) {
    throw new Error('A valid authenticated owner UID is required.');
  }
  if (!['wordpress', 'shopify', 'webflow'].includes(platform)) {
    throw new Error('Unsupported publishing platform.');
  }
  if (!validRedirectUri(redirectUri)) {
    throw new Error('OAuth redirect URI must be a fixed HTTPS callback (localhost HTTP is allowed for development).');
  }
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new Error('A valid creation time is required.');
  }

  const state = randomBytes(32).toString('base64url');
  const createdAt = now.toISOString();
  return {
    state,
    record: {
      stateHash: sha256(state),
      ownerUid,
      platform,
      redirectUri,
      createdAt,
      expiresAt: new Date(now.getTime() + STATE_TTL_MS).toISOString(),
      consumedAt: null,
    },
  };
}

function safeHashMatch(candidate: string, expected: string): boolean {
  if (!HASH_PATTERN.test(candidate) || !HASH_PATTERN.test(expected)) return false;
  return timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(expected, 'hex'));
}

/**
 * Pure validation only. The caller MUST atomically consume the persisted row
 * with UPDATE ... WHERE consumed_at IS NULL and require exactly one row updated
 * before proceeding. This function alone does not prevent concurrent replay.
 */
export function validateSeoPublishingOAuthState(
  record: SeoPublishingOAuthStateRecord,
  input: SeoPublishingOAuthStateInput,
  now = new Date(),
): SeoPublishingOAuthStateValidation {
  if (!record || !input || !STATE_PATTERN.test(input.state) ||
      !HASH_PATTERN.test(record.stateHash) ||
      typeof record.ownerUid !== 'string' || !record.ownerUid ||
      !validRedirectUri(record.redirectUri) ||
      !Number.isFinite(Date.parse(record.expiresAt)) ||
      !Number.isFinite(Date.parse(record.createdAt)) ||
      !(now instanceof Date) || !Number.isFinite(now.getTime())) {
    return { ok: false, reason: 'invalid_record' };
  }
  if (!safeHashMatch(sha256(input.state), record.stateHash)) {
    return { ok: false, reason: 'invalid_state' };
  }
  if (input.ownerUid !== record.ownerUid) return { ok: false, reason: 'owner_mismatch' };
  if (input.platform !== record.platform) return { ok: false, reason: 'platform_mismatch' };
  if (input.redirectUri !== record.redirectUri) return { ok: false, reason: 'redirect_uri_mismatch' };
  if (record.consumedAt !== null) return { ok: false, reason: 'already_consumed' };
  const created = Date.parse(record.createdAt);
  const expires = Date.parse(record.expiresAt);
  if (expires <= now.getTime() || expires - created > STATE_TTL_MS || created > now.getTime()) {
    return { ok: false, reason: 'expired' };
  }
  return { ok: true };
}
