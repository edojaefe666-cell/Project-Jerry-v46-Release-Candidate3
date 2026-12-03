import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify as cryptoVerify } from 'node:crypto';
import {
  loadJerryRecoverySigningKey,
  signJerryLocalRecoveryAssertion,
  type JerryLocalRecoveryAssertionClaims,
} from './jerryLocalRecoveryAssertion.ts';

function makeEnvironment() {
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return {
    JERRY_RECOVERY_SIGNING_KEY_ID: 'test-key-2026-01',
    JERRY_RECOVERY_SIGNING_PRIVATE_KEY_PEM: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    JERRY_RECOVERY_SIGNING_PUBLIC_KEY_PEM: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
}

function validClaims(): JerryLocalRecoveryAssertionClaims {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: 'urn:jerry:android-local-recovery',
    aud: 'com.projectjerry.android',
    sub: 'owner-firebase-uid',
    deviceId: 'device_1234567890',
    challengeId: 'challenge_1234567890',
    nonce: 'A'.repeat(43),
    action: 'UNLOCK_LOCAL_EMERGENCY_STOP',
    executionEpoch: 42,
    iat: now,
    exp: now + 45,
  };
}

test('requires a configured matching server-only P-256 key pair and key ID', () => {
  assert.throws(() => loadJerryRecoverySigningKey({}), /not configured/);
  const env = makeEnvironment();
  const loaded = loadJerryRecoverySigningKey(env);
  assert.equal(loaded.keyId, env.JERRY_RECOVERY_SIGNING_KEY_ID);
  assert.match(loaded.publicKeyFingerprint, /^[a-f0-9]{64}$/);
  assert.throws(() => loadJerryRecoverySigningKey({
    ...env,
    JERRY_RECOVERY_SIGNING_PUBLIC_KEY_PEM: makeEnvironment().JERRY_RECOVERY_SIGNING_PUBLIC_KEY_PEM,
  }), /does not match/);
  assert.throws(() => loadJerryRecoverySigningKey({
    ...env,
    JERRY_RECOVERY_SIGNING_KEY_ID: 'invalid key id',
  }), /not configured/);
});

test('creates verifiable ES256 assertion bound to owner, device, challenge and epoch', () => {
  const env = makeEnvironment();
  const key = loadJerryRecoverySigningKey(env);
  const assertion = signJerryLocalRecoveryAssertion(validClaims(), key);
  assert.equal(assertion.keyId, env.JERRY_RECOVERY_SIGNING_KEY_ID);
  assert.equal(assertion.algorithm, 'ES256');
  const payloadBytes = Buffer.from(assertion.payload, 'base64url');
  const payload = JSON.parse(payloadBytes.toString('utf8')) as Record<string, unknown>;
  assert.equal(payload.version, 1);
  assert.equal(payload.keyId, key.keyId);
  assert.equal(payload.sub, 'owner-firebase-uid');
  assert.equal(payload.deviceId, 'device_1234567890');
  assert.equal(payload.challengeId, 'challenge_1234567890');
  assert.equal(payload.executionEpoch, 42);
  const publicKey = makePublicKey(env.JERRY_RECOVERY_SIGNING_PUBLIC_KEY_PEM!);
  assert.equal(cryptoVerify('sha256', payloadBytes, {
    key: publicKey,
    dsaEncoding: 'ieee-p1363',
  }, Buffer.from(assertion.signature, 'base64url')), true);
  assert.equal(Buffer.from(assertion.signature, 'base64url').byteLength, 64);
});

function makePublicKey(pem: string) {
  return requirePublicKey(pem);
}

function requirePublicKey(pem: string) {
  // Kept as a helper so verification uses only the public half of the test pair.
  return createPublic(pem);
}

import { createPublicKey as createPublic } from 'node:crypto';

test('rejects expired, overlong, wrong-audience, wrong-action and invalid-epoch assertions', () => {
  const key = loadJerryRecoverySigningKey(makeEnvironment());
  const claims = validClaims();
  const invalid: JerryLocalRecoveryAssertionClaims[] = [
    { ...claims, exp: Math.floor(Date.now() / 1000) - 1 },
    { ...claims, exp: claims.iat + 61 },
    { ...claims, aud: 'another.application' as JerryLocalRecoveryAssertionClaims['aud'] },
    { ...claims, action: 'RESUME_ANYTHING' as JerryLocalRecoveryAssertionClaims['action'] },
    { ...claims, executionEpoch: 0 },
    { ...claims, nonce: 'bad' },
  ];
  for (const candidate of invalid) {
    assert.throws(() => signJerryLocalRecoveryAssertion(candidate, key));
  }
});
