import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  parseSeoPublishingVaultKeyring,
  reencryptSeoPublishingTokenEnvelope,
} from './seoPublishingTokenVaultKeyring.ts';
import { encryptSeoPublishingTokenSet, decryptSeoPublishingTokenSet } from './seoPublishingTokenVault.ts';

const context = { ownerUid: 'owner-uid', platform: 'wordpress' as const, connectionId: 'connection_123' };
const key1 = randomBytes(32);
const key2 = randomBytes(32);
const encode = (key: Buffer) => key.toString('base64url');

test('keyring parses multiple canonical versions and selects an active version', () => {
  const ring = parseSeoPublishingVaultKeyring(JSON.stringify({ 1: encode(key1), 2: encode(key2) }), '2');
  assert.equal(ring.activeVersion, 2);
  assert.equal(ring.keys.size, 2);
});

test('keyring rejects absent active key, malformed keys and oversized version sets', () => {
  assert.throws(() => parseSeoPublishingVaultKeyring(JSON.stringify({ 1: encode(key1) }), '2'));
  assert.throws(() => parseSeoPublishingVaultKeyring(JSON.stringify({ 1: 'plaintext' }), '1'));
  const tooMany = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [String(i + 1), encode(key1)]));
  assert.throws(() => parseSeoPublishingVaultKeyring(JSON.stringify(tooMany), '1'));
});

test('rotation re-encrypts and verifies without changing token contents', () => {
  const original = { accessToken: 'secret-access', refreshToken: 'secret-refresh', expiresIn: 3600 };
  const ring = { activeVersion: 2, keys: new Map([[1, key1], [2, key2]]) };
  const envelope = encryptSeoPublishingTokenSet(original, context, key1, 1);
  const rotated = reencryptSeoPublishingTokenEnvelope(envelope, context, ring);
  assert.equal(rotated.keyVersion, 2);
  assert.deepEqual(decryptSeoPublishingTokenSet(rotated, context, key2), original);
  assert.notEqual(rotated.ciphertext, envelope.ciphertext);
});

test('rotation fails closed when the old key is unavailable or context is wrong', () => {
  const envelope = encryptSeoPublishingTokenSet({ accessToken: 'secret' }, context, key1, 1);
  assert.throws(() => reencryptSeoPublishingTokenEnvelope(envelope, context, {
    activeVersion: 2, keys: new Map([[2, key2]]),
  }));
  assert.throws(() => reencryptSeoPublishingTokenEnvelope(envelope, {
    ...context, ownerUid: 'different-owner',
  }, { activeVersion: 2, keys: new Map([[1, key1], [2, key2]]) }));
});
