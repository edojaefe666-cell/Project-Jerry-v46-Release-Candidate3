import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSeoPublishingOAuthState,
  validateSeoPublishingOAuthState,
} from './seoPublishingOAuth.ts';

const NOW = new Date('2026-12-03T16:00:00.000Z');
const CALLBACK = 'https://jerry.example.com/oauth/shopify/callback';

function create() {
  return createSeoPublishingOAuthState('owner-uid-1', 'shopify', CALLBACK, NOW);
}

test('creates a high-entropy owner/provider/callback-bound state and stores only its hash', () => {
  const result = create();
  assert.match(result.state, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(result.record.stateHash.length, 64);
  assert.notEqual(result.record.stateHash, result.state);
  assert.equal(result.record.ownerUid, 'owner-uid-1');
  assert.equal(result.record.platform, 'shopify');
  assert.equal(result.record.redirectUri, CALLBACK);
  assert.equal(result.record.consumedAt, null);
  assert.equal(Date.parse(result.record.expiresAt) - Date.parse(result.record.createdAt), 10 * 60 * 1000);
});

test('accepts the matching unexpired state', () => {
  const value = create();
  assert.deepEqual(validateSeoPublishingOAuthState(value.record, {
    state: value.state, ownerUid: 'owner-uid-1', platform: 'shopify', redirectUri: CALLBACK,
  }, new Date(NOW.getTime() + 60_000)), { ok: true });
});

test('rejects a different state, owner, provider or callback', () => {
  const value = create();
  const base = { state: value.state, ownerUid: 'owner-uid-1', platform: 'shopify' as const, redirectUri: CALLBACK };
  assert.deepEqual(validateSeoPublishingOAuthState(value.record, { ...base, state: 'A'.repeat(43) }, NOW), { ok: false, reason: 'invalid_state' });
  assert.deepEqual(validateSeoPublishingOAuthState(value.record, { ...base, ownerUid: 'other-owner' }, NOW), { ok: false, reason: 'owner_mismatch' });
  assert.deepEqual(validateSeoPublishingOAuthState(value.record, { ...base, platform: 'webflow' }, NOW), { ok: false, reason: 'platform_mismatch' });
  assert.deepEqual(validateSeoPublishingOAuthState(value.record, { ...base, redirectUri: 'https://evil.example/callback' }, NOW), { ok: false, reason: 'redirect_uri_mismatch' });
});

test('rejects expired, consumed and malformed records', () => {
  const value = create();
  const base = { state: value.state, ownerUid: 'owner-uid-1', platform: 'shopify' as const, redirectUri: CALLBACK };
  assert.deepEqual(validateSeoPublishingOAuthState(value.record, base, new Date(NOW.getTime() + 10 * 60 * 1000)), { ok: false, reason: 'expired' });
  assert.deepEqual(validateSeoPublishingOAuthState({ ...value.record, consumedAt: NOW.toISOString() }, base, NOW), { ok: false, reason: 'already_consumed' });
  assert.deepEqual(validateSeoPublishingOAuthState({ ...value.record, stateHash: 'not-a-hash' }, base, NOW), { ok: false, reason: 'invalid_record' });
});

test('rejects unsafe or mutable redirect URI forms', () => {
  assert.throws(() => createSeoPublishingOAuthState('owner-uid-1', 'shopify', 'javascript:alert(1)', NOW));
  assert.throws(() => createSeoPublishingOAuthState('owner-uid-1', 'shopify', 'https://user:pass@example.com/callback', NOW));
  assert.throws(() => createSeoPublishingOAuthState('owner-uid-1', 'shopify', 'https://example.com/callback?next=evil', NOW));
});
