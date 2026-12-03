import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IntegrationCredentialContext, IntegrationCredentialProvider } from './integrationCredentialCrypto.ts';

export const OAUTH_READ_ONLY_SCOPES: Partial<Record<IntegrationCredentialProvider, readonly string[]>> = {
  google_search_console: ['https://www.googleapis.com/auth/webmasters.readonly', 'openid'],
  google_analytics: ['https://www.googleapis.com/auth/analytics.readonly', 'openid'],
};

export interface OAuthPkceMaterial {
  context: IntegrationCredentialContext;
  redirectUri: string;
  scopes: string[];
  state: string;
  stateSha256: string;
  nonce: string;
  nonceSha256: string;
  codeVerifier: string;
  codeChallenge: string;
  createdAt: string;
  expiresAt: string;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function validateRedirectUri(value: string): string {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('OAuth redirect URI is invalid.');
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error('OAuth redirect URI must be an absolute HTTPS URL.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash ||
      parsed.hostname.length === 0) {
    throw new Error('OAuth redirect URI must be HTTPS and cannot contain credentials or a fragment.');
  }
  return parsed.toString();
}

export function createOAuthPkceMaterial(input: {
  context: IntegrationCredentialContext;
  redirectUri: string;
  scopes: readonly string[];
  now?: number;
  ttlMs?: number;
}): OAuthPkceMaterial {
  const { context } = input;
  if (!context || !context.ownerUid?.trim() || context.ownerUid.length > 160 ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(context.integrationId) ||
      !['google_search_console', 'google_analytics'].includes(context.provider)) {
    throw new Error('OAuth provider and owner-scoped integration identity are invalid or unsupported.');
  }
  const allowed = OAUTH_READ_ONLY_SCOPES[context.provider];
  const scopes = [...input.scopes];
  if (!allowed || scopes.length === 0 || scopes.length > 10 ||
      scopes.some(scope => typeof scope !== 'string' || !allowed.includes(scope)) ||
      new Set(scopes).size !== scopes.length) {
    throw new Error('OAuth scopes must be an explicit, unique read-only allowlist for this provider.');
  }
  const redirectUri = validateRedirectUri(input.redirectUri);
  const now = input.now ?? Date.now();
  const ttlMs = input.ttlMs ?? 10 * 60 * 1000;
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(ttlMs) || ttlMs < 60_000 || ttlMs > 15 * 60_000) {
    throw new Error('OAuth transaction lifetime must be between one and fifteen minutes.');
  }
  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
  return {
    context: { ...context, ownerUid: context.ownerUid.trim() },
    redirectUri,
    scopes,
    state,
    stateSha256: sha256Hex(state),
    nonce,
    nonceSha256: sha256Hex(nonce),
    codeVerifier,
    codeChallenge,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlMs).toISOString(),
  };
}

export function matchesOAuthNonce(expectedSha256: string, receivedNonce: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(expectedSha256) || typeof receivedNonce !== 'string' ||
      receivedNonce.length < 32 || receivedNonce.length > 256) return false;
  const expected = Buffer.from(expectedSha256, 'hex');
  const actual = Buffer.from(sha256Hex(receivedNonce), 'hex');
  return timingSafeEqual(expected, actual);
}
