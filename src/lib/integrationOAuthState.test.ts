import test from 'node:test';
import assert from 'node:assert/strict';
import { createOAuthPkceMaterial, matchesOAuthNonce, OAUTH_READ_ONLY_SCOPES } from './integrationOAuthState.ts';

const context = { ownerUid: 'owner-a', provider: 'google_search_console' as const, integrationId: 'integration_123' };

test('creates independent high-entropy state, nonce and S256 PKCE challenge', () => {
  const a = createOAuthPkceMaterial({ context, redirectUri: 'https://jerry.example.com/oauth/google/callback',
    scopes: [OAUTH_READ_ONLY_SCOPES.google_search_console![0]], now: 1_800_000_000_000 });
  const b = createOAuthPkceMaterial({ context, redirectUri: 'https://jerry.example.com/oauth/google/callback',
    scopes: [OAUTH_READ_ONLY_SCOPES.google_search_console![0]], now: 1_800_000_000_000 });
  assert.notEqual(a.state, b.state);
  assert.notEqual(a.nonce, b.nonce);
  assert.notEqual(a.codeVerifier, b.codeVerifier);
  assert.equal(a.stateSha256.length, 64);
  assert.equal(a.nonceSha256.length, 64);
  assert.equal(a.codeChallenge.length, 43);
  assert.equal(a.expiresAt, '2026-12-01T00:10:00.000Z');
});

test('accepts only exact HTTPS redirect URIs and allowlisted read-only scopes', () => {
  assert.throws(() => createOAuthPkceMaterial({ context, redirectUri: 'http://jerry.example.com/callback',
    scopes: [OAUTH_READ_ONLY_SCOPES.google_search_console![0]] }));
  assert.throws(() => createOAuthPkceMaterial({ context, redirectUri: 'https://user:pass@jerry.example.com/callback',
    scopes: [OAUTH_READ_ONLY_SCOPES.google_search_console![0]] }));
  assert.throws(() => createOAuthPkceMaterial({ context, redirectUri: 'https://jerry.example.com/callback#fragment',
    scopes: [OAUTH_READ_ONLY_SCOPES.google_search_console![0]] }));
  assert.throws(() => createOAuthPkceMaterial({ context, redirectUri: 'https://jerry.example.com/callback',
    scopes: ['https://www.googleapis.com/auth/webmasters'] }));
  assert.throws(() => createOAuthPkceMaterial({ context: { ...context, provider: 'cloudflare' },
    redirectUri: 'https://jerry.example.com/callback', scopes: ['write'] }));
});

test('nonce comparison hashes supplied nonce and compares fixed-size hashes safely', () => {
  const material = createOAuthPkceMaterial({ context, redirectUri: 'https://jerry.example.com/callback',
    scopes: [OAUTH_READ_ONLY_SCOPES.google_search_console![0]] });
  assert.equal(matchesOAuthNonce(material.nonceSha256, material.nonce), true);
  assert.equal(matchesOAuthNonce(material.nonceSha256, 'x'.repeat(40)), false);
  assert.equal(matchesOAuthNonce('x'.repeat(64), material.nonce), false);
});
