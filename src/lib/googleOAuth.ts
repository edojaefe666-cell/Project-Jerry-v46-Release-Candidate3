import { createPublicKey, verify as verifySignature, type JsonWebKey as NodeJsonWebKey } from 'node:crypto';
import { matchesOAuthNonce } from './integrationOAuthState.ts';

export interface GoogleOAuthTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  expires_in: number;
  scope: string;
  id_token: string;
}

export interface GoogleIdTokenClaims {
  iss: string;
  aud: string | string[];
  exp: number;
  iat: number;
  nonce: string;
  azp?: string;
  sub: string;
}

type FetchLike = typeof fetch;

function decodeJsonPart(value: string): Record<string, unknown> {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length > 12_000) {
    throw new Error('Google identity token is malformed.');
  }
  const decoded = Buffer.from(value, 'base64url').toString('utf8');
  const parsed: unknown = JSON.parse(decoded);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Google identity token is malformed.');
  }
  return parsed as Record<string, unknown>;
}

export async function verifyGoogleIdToken(input: {
  idToken: string;
  clientId: string;
  expectedNonceSha256: string;
  nowSeconds?: number;
  fetcher?: FetchLike;
}): Promise<GoogleIdTokenClaims> {
  const token = input.idToken;
  if (typeof token !== 'string' || token.length > 16_384) {
    throw new Error('Google identity token is invalid.');
  }
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Google identity token is malformed.');
  const header = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length > 256) {
    throw new Error('Google identity token signing algorithm is not accepted.');
  }

  const fetcher = input.fetcher ?? fetch;
  const jwksResponse = await fetcher('https://www.googleapis.com/oauth2/v3/certs', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8_000),
  });
  if (!jwksResponse.ok) throw new Error('Google signing keys are temporarily unavailable.');
  const jwks: unknown = await jwksResponse.json();
  if (!jwks || typeof jwks !== 'object' || !Array.isArray((jwks as { keys?: unknown }).keys)) {
    throw new Error('Google signing key response is invalid.');
  }
  const key = (jwks as { keys: Array<Record<string, unknown>> }).keys.find(candidate =>
    candidate.kid === header.kid && candidate.kty === 'RSA' &&
    (candidate.alg === undefined || candidate.alg === 'RS256') &&
    (candidate.use === undefined || candidate.use === 'sig'));
  if (!key) throw new Error('Google identity token signing key was not found.');

  const publicKey = createPublicKey({ key: key as NodeJsonWebKey, format: 'jwk' });
  const signedContent = Buffer.from(parts[0] + '.' + parts[1], 'ascii');
  const signature = Buffer.from(parts[2], 'base64url');
  if (signature.length !== 256 || !verifySignature('RSA-SHA256', signedContent, publicKey, signature)) {
    throw new Error('Google identity token signature is invalid.');
  }

  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const audience = claims.aud;
  const audienceMatches = audience === input.clientId ||
    (Array.isArray(audience) && audience.length === 1 && audience[0] === input.clientId);
  if ((claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') ||
      !audienceMatches || (claims.azp !== undefined && claims.azp !== input.clientId) ||
      !Number.isSafeInteger(claims.exp) || (claims.exp as number) <= now ||
      !Number.isSafeInteger(claims.iat) || (claims.iat as number) > now + 60 ||
      (claims.exp as number) - (claims.iat as number) > 2 * 60 * 60 ||
      typeof claims.nonce !== 'string' || !matchesOAuthNonce(input.expectedNonceSha256, claims.nonce) || typeof claims.sub !== 'string' ||
      claims.sub.length < 1 || claims.sub.length > 255) {
    throw new Error('Google identity token claims are invalid.');
  }
  return claims as unknown as GoogleIdTokenClaims;
}

export async function exchangeGoogleAuthorizationCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
  fetcher?: FetchLike;
}): Promise<GoogleOAuthTokenResponse> {
  if (typeof input.code !== 'string' || input.code.length < 8 || input.code.length > 4096 || /[^\\x21-\\x7E]/.test(input.code) ||
      !/^[A-Za-z0-9._~-]{43,128}$/.test(input.codeVerifier) ||
      !input.redirectUri.startsWith('https://') || !input.clientId || !input.clientSecret) {
    throw new Error('Google authorization exchange input is invalid.');
  }
  const form = new URLSearchParams({
    code: input.code,
    code_verifier: input.codeVerifier,
    client_id: input.clientId,
    client_secret: input.clientSecret,
    redirect_uri: input.redirectUri,
    grant_type: 'authorization_code',
  });
  const response = await (input.fetcher ?? fetch)('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form.toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Google authorization code exchange was rejected.');
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('Google token response is invalid.');
  }
  const value = body as Record<string, unknown>;
  if (typeof value.access_token !== 'string' || value.access_token.length < 16 || value.access_token.length > 8192 ||
      typeof value.refresh_token !== 'string' || value.refresh_token.length < 16 || value.refresh_token.length > 8192 ||
      value.token_type !== 'Bearer' || !Number.isSafeInteger(value.expires_in) ||
      (value.expires_in as number) < 60 || (value.expires_in as number) > 86_400 ||
      typeof value.scope !== 'string' || value.scope.length > 4096 ||
      typeof value.id_token !== 'string' || value.id_token.length > 16_384) {
    throw new Error('Google did not return the required offline authorization credentials.');
  }
  return value as unknown as GoogleOAuthTokenResponse;
}
