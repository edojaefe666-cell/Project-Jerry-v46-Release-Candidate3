import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseOwnerMemoryRecoveryEnvelopeBody,
  parseOwnerMemoryRecoveryKeyVersion,
} from './ownerMemoryRecoveryHttp.ts';

const envelope = {
  version: 1,
  algorithm: 'HKDF-SHA256-AES-256-GCM',
  context: { ownerUid: 'owner-123', keyVersion: 1 },
  salt: 'A'.repeat(43),
  iv: 'B'.repeat(16),
  ciphertext: 'C'.repeat(64),
};

test('accepts only the exact ciphertext envelope request wrapper', () => {
  const result = parseOwnerMemoryRecoveryEnvelopeBody({ envelope });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.envelope, envelope);
});

test('rejects null, arrays, primitives and missing envelope bodies', () => {
  for (const value of [null, undefined, [], 'envelope', 4, {}, { data: envelope }]) {
    assert.equal(parseOwnerMemoryRecoveryEnvelopeBody(value).ok, false);
  }
});

test('rejects offline recovery secrets, plaintext keys and all extra top-level fields', () => {
  for (const value of [
    { envelope, recoveryKey: 'offline-secret' },
    { envelope, memoryKey: 'plaintext-key' },
    { envelope, plaintext: 'secret' },
    { envelope, extra: true },
  ]) {
    assert.equal(parseOwnerMemoryRecoveryEnvelopeBody(value).ok, false);
  }
});

test('accepts canonical positive decimal memory-key versions', () => {
  assert.equal(parseOwnerMemoryRecoveryKeyVersion('1'), 1);
  assert.equal(parseOwnerMemoryRecoveryKeyVersion('42'), 42);
  assert.equal(parseOwnerMemoryRecoveryKeyVersion('999999999'), 999999999);
});

test('rejects ambiguous, non-canonical and out-of-range key-version paths', () => {
  for (const value of [
    undefined, null, 1, '', '0', '-1', '+1', '01', '1.0', '1e2',
    '0x10', ' 1', '1 ', '1000000000', '999999999999999999999',
  ]) {
    assert.equal(parseOwnerMemoryRecoveryKeyVersion(value), null, String(value));
  }
});
