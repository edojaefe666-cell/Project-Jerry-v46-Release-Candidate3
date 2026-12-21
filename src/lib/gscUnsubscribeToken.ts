import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export interface GscUnsubscribeClaims {
  ownerUid: string;
  prospectId: string;
  issuedAt: number;
  expiresAt: number;
  tokenId: string;
}

const MAX_LIFETIME_SECONDS = 180 * 24 * 60 * 60;

function encode(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function signature(payload: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(`jerry-gsc-unsubscribe.v1.${payload}`, 'utf8').digest();
}

function validId(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= max && value.trim() === value;
}

export function createGscUnsubscribeToken(
  input: { ownerUid: string; prospectId: string },
  secret: string,
  now = Date.now(),
  lifetimeSeconds = 90 * 24 * 60 * 60,
): string {
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) throw new Error('Unsubscribe signing secret must be at least 32 bytes.');
  if (!validId(input.ownerUid, 256) || !validId(input.prospectId, 80)) throw new Error('Unsubscribe owner and prospect references are required.');
  if (!Number.isSafeInteger(now) || now < 0 || !Number.isInteger(lifetimeSeconds) || lifetimeSeconds < 60 || lifetimeSeconds > MAX_LIFETIME_SECONDS) {
    throw new Error('Unsubscribe token lifetime is invalid.');
  }
  const issuedAt = Math.floor(now / 1000);
  const claims: GscUnsubscribeClaims = {
    ownerUid: input.ownerUid,
    prospectId: input.prospectId,
    issuedAt,
    expiresAt: issuedAt + lifetimeSeconds,
    tokenId: randomUUID(),
  };
  const payload = encode(JSON.stringify(claims));
  return `${payload}.${signature(payload, secret).toString('base64url')}`;
}

export function verifyGscUnsubscribeToken(
  token: string,
  secret: string,
  now = Date.now(),
): GscUnsubscribeClaims | null {
  try {
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32 || typeof token !== 'string' || token.length > 4096 ||
        !Number.isSafeInteger(now) || now < 0) return null;
    const parts = token.split('.');
    if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) return null;
    const expected = signature(parts[0], secret);
    const actual = Buffer.from(parts[1], 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const raw = Buffer.from(parts[0], 'base64url').toString('utf8');
    const claims = JSON.parse(raw) as Partial<GscUnsubscribeClaims>;
    if (!validId(claims.ownerUid, 256) || !validId(claims.prospectId, 80) ||
        !Number.isSafeInteger(claims.issuedAt) || !Number.isSafeInteger(claims.expiresAt) ||
        !validId(claims.tokenId, 64)) return null;
    const current = Math.floor(now / 1000);
    if (claims.issuedAt! > current || claims.expiresAt! <= current ||
        claims.expiresAt! <= claims.issuedAt! ||
        claims.expiresAt! - claims.issuedAt! > MAX_LIFETIME_SECONDS) return null;
    return claims as GscUnsubscribeClaims;
  } catch {
    return null;
  }
}
