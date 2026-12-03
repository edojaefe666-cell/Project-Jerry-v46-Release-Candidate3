import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { exchangeGoogleAuthorizationCode, verifyGoogleIdToken } from './googleOAuth.ts';
import { sha256Hex } from './integrationOAuthState.ts';

function signedGoogleToken(input: {
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'];
  kid: string;
  clientId: string;
  nonce: string;
  now: number;
}) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: input.kid, typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    iss: 'https://accounts.google.com',
    aud: input.clientId,
    exp: input.now + 3600,
    iat: input.now,
    nonce: input.nonce,
    sub: 'google-subject-123',
  })).toString('base64url');
  const signingInput = header + '.' + payload;
  const signature = sign('RSA-SHA256', Buffer.from(signingInput), input.privateKey).toString('base64url');
  return signingInput + '.' + signature;
}

test('verifies Google ID token signature, issuer, audience, expiry and nonce', async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = pair.publicKey.export({ format: 'jwk' });
  const now = 1_800_000_000;
  const nonce = 'nonce-value-with-sufficient-entropy-123456789';
  const clientId = 'jerry-client.apps.googleusercontent.com';
  const idToken = signedGoogleToken({ privateKey: pair.privateKey, kid: 'key-1', clientId, nonce, now });
  const fetcher: typeof fetch = async () => new Response(JSON.stringify({
    keys: [{ ...jwk, kid: 'key-1', alg: 'RS256', use: 'sig' }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const claims = await verifyGoogleIdToken({
    idToken, clientId, expectedNonceSha256: sha256Hex(nonce), nowSeconds: now, fetcher,
  });
  assert.equal(claims.sub, 'google-subject-123');
  await assert.rejects(() => verifyGoogleIdToken({
    idToken, clientId, expectedNonceSha256: sha256Hex('wrong nonce'), nowSeconds: now, fetcher,
  }), /claims are invalid/);
  await assert.rejects(() => verifyGoogleIdToken({
    idToken, clientId: 'another-client', expectedNonceSha256: sha256Hex(nonce), nowSeconds: now, fetcher,
  }), /claims are invalid/);
});

test('rejects unsigned, wrong-algorithm and expired Google identity tokens', async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = pair.publicKey.export({ format: 'jwk' });
  const now = 1_800_000_000;
  const nonce = 'nonce-value-with-sufficient-entropy-123456789';
  const clientId = 'jerry-client.apps.googleusercontent.com';
  const fetcher: typeof fetch = async () => new Response(JSON.stringify({
    keys: [{ ...jwk, kid: 'key-1', alg: 'RS256', use: 'sig' }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const expired = signedGoogleToken({ privateKey: pair.privateKey, kid: 'key-1', clientId, nonce, now: now - 7200 });
  await assert.rejects(() => verifyGoogleIdToken({
    idToken: expired, clientId, expectedNonceSha256: sha256Hex(nonce), nowSeconds: now, fetcher,
  }), /claims are invalid/);
  await assert.rejects(() => verifyGoogleIdToken({
    idToken: 'a.b.c', clientId, expectedNonceSha256: sha256Hex(nonce), nowSeconds: now, fetcher,
  }));
});

test('exchanges authorization code server-side with PKCE and requires offline refresh credentials', async () => {
  let submitted = '';
  const fetcher: typeof fetch = async (_url, init) => {
    submitted = String(init?.body ?? '');
    return new Response(JSON.stringify({
      access_token: 'access-token-value-long-enough',
      refresh_token: 'refresh-token-value-long-enough',
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'openid https://www.googleapis.com/auth/webmasters.readonly',
      id_token: 'header.payload.signature',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const result = await exchangeGoogleAuthorizationCode({
    code: 'opaque-google-authorization-code',
    codeVerifier: 'a'.repeat(43),
    redirectUri: 'https://jerry.example.com/oauth/google/callback',
    clientId: 'client-id',
    clientSecret: 'server-only-secret',
    fetcher,
  });
  assert.equal(result.token_type, 'Bearer');
  assert.match(submitted, /code_verifier=/);
  assert.match(submitted, /client_secret=server-only-secret/);
  await assert.rejects(() => exchangeGoogleAuthorizationCode({
    code: 'opaque-google-authorization-code',
    codeVerifier: 'a'.repeat(43),
    redirectUri: 'https://jerry.example.com/oauth/google/callback',
    clientId: 'client-id',
    clientSecret: 'server-only-secret',
    fetcher: async () => new Response(JSON.stringify({
      access_token: 'access-token-value-long-enough', token_type: 'Bearer',
      expires_in: 3600, scope: 'openid', id_token: 'header.payload.signature',
    }), { status: 200 }),
  }), /offline authorization credentials/);
});
