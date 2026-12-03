import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import {
  createSeoPublishingVaultReference,
  decryptSeoPublishingTokenSet,
  encryptSeoPublishingTokenSet,
  parseSeoPublishingVaultKey,
  validateSeoPublishingVaultReferenceShape,
} from './seoPublishingTokenVault.ts';

const context = { ownerUid: 'owner-123', platform: 'shopify' as const, connectionId: 'conn_12345678' };
const key = randomBytes(32);

test('encrypts and decrypts a token set without exposing plaintext', () => {
  const tokenSet = { accessToken: 'secret-access-token', refreshToken: 'secret-refresh-token', expiresAt: '2030-01-01T00:00:00Z' };
  const envelope = encryptSeoPublishingTokenSet(tokenSet, context, key);
  assert.equal(JSON.stringify(envelope).includes('secret-access-token'), false);
  assert.deepEqual(decryptSeoPublishingTokenSet(envelope, context, key), tokenSet);
});

test('binds ciphertext to owner, platform and connection identity', () => {
  const envelope = encryptSeoPublishingTokenSet({ accessToken: 'secret' }, context, key);
  assert.throws(() => decryptSeoPublishingTokenSet(envelope, { ...context, ownerUid: 'other-owner' }, key));
  assert.throws(() => decryptSeoPublishingTokenSet(envelope, { ...context, platform: 'webflow' }, key));
  assert.throws(() => decryptSeoPublishingTokenSet(envelope, { ...context, connectionId: 'conn_87654321' }, key));
});

test('rejects tampered ciphertext and wrong keys', () => {
  const envelope = encryptSeoPublishingTokenSet({ accessToken: 'secret' }, context, key);
  const changed = { ...envelope, ciphertext: envelope.ciphertext.slice(0, -1) + (envelope.ciphertext.endsWith('A') ? 'B' : 'A') };
  assert.throws(() => decryptSeoPublishingTokenSet(changed, context, key));
  assert.throws(() => decryptSeoPublishingTokenSet(envelope, context, randomBytes(32)));
});

test('requires canonical 32-byte base64url master key', () => {
  assert.equal(parseSeoPublishingVaultKey(key.toString('base64url')).length, 32);
  assert.throws(() => parseSeoPublishingVaultKey(undefined));
  assert.throws(() => parseSeoPublishingVaultKey('short'));
});

test('generates opaque references and rejects path-like references', () => {
  const reference = createSeoPublishingVaultReference();
  assert.match(reference, /^vault:[a-f0-9-]{36}$/);
  assert.equal(validateSeoPublishingVaultReferenceShape(reference), reference);
  assert.throws(() => validateSeoPublishingVaultReferenceShape('vault:../secret'));
});
