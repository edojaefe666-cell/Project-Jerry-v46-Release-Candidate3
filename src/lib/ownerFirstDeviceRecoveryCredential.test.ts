import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOwnerFirstDeviceRecoveryVerifier,
  generateOwnerFirstDeviceRecoveryCredential,
  verifyOwnerFirstDeviceRecoveryCredential,
} from './ownerFirstDeviceRecoveryCredential.ts';

test('generates a 256-bit canonical base64url code and salted SHA-256 verifier', () => {
  const generated = generateOwnerFirstDeviceRecoveryCredential();
  assert.match(generated.recoveryCode, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(generated.recoveryCode, 'base64url').length, 32);
  assert.equal(generated.verifier.algorithm, 'sha256');
  assert.equal(generated.verifier.version, 1);
  assert.match(generated.verifier.salt, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(generated.verifier.salt, 'base64url').length, 32);
  assert.match(generated.verifier.verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(generated.verifier.verifier, 'base64url').length, 32);
});

test('verifies the generated code and rejects a different code', () => {
  const generated = generateOwnerFirstDeviceRecoveryCredential();
  assert.equal(verifyOwnerFirstDeviceRecoveryCredential(generated.recoveryCode, generated.verifier), true);
  const other = generateOwnerFirstDeviceRecoveryCredential();
  assert.equal(verifyOwnerFirstDeviceRecoveryCredential(other.recoveryCode, generated.verifier), false);
});

test('recomputes a verifier with the same salt', () => {
  const generated = generateOwnerFirstDeviceRecoveryCredential();
  const recomputed = createOwnerFirstDeviceRecoveryVerifier(
    generated.recoveryCode, generated.verifier.salt,
  );
  assert.deepEqual(recomputed, generated.verifier);
});

test('rejects malformed, short, padded, and noncanonical recovery codes', () => {
  const generated = generateOwnerFirstDeviceRecoveryCredential();
  for (const invalid of [
    '',
    'x'.repeat(42),
    'x'.repeat(44),
    generated.recoveryCode + '=',
    '*'.repeat(43),
  ]) {
    assert.equal(verifyOwnerFirstDeviceRecoveryCredential(invalid, generated.verifier), false);
    assert.throws(() => createOwnerFirstDeviceRecoveryVerifier(invalid, generated.verifier.salt));
  }
});

test('rejects malformed salts and malformed verifier metadata', () => {
  const generated = generateOwnerFirstDeviceRecoveryCredential();
  assert.throws(() => createOwnerFirstDeviceRecoveryVerifier(generated.recoveryCode, 'bad'));
  assert.equal(verifyOwnerFirstDeviceRecoveryCredential(generated.recoveryCode, {
    ...generated.verifier, algorithm: 'scrypt' as never,
  }), false);
  assert.equal(verifyOwnerFirstDeviceRecoveryCredential(generated.recoveryCode, {
    ...generated.verifier, version: 2 as never,
  }), false);
  assert.equal(verifyOwnerFirstDeviceRecoveryCredential(generated.recoveryCode, {
    ...generated.verifier, verifier: 'bad',
  }), false);
});

test('uses independent salts for separately generated credentials', () => {
  const first = generateOwnerFirstDeviceRecoveryCredential();
  const second = generateOwnerFirstDeviceRecoveryCredential();
  assert.notEqual(first.verifier.salt, second.verifier.salt);
  assert.notEqual(first.recoveryCode, second.recoveryCode);
});
