import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createPublicKey, verify as cryptoVerify } from 'node:crypto';
import {
  loadJerryRecoverySigningKey,
  signJerryLocalRecoveryAssertion,
  type JerryLocalRecoveryAssertionClaims,
} from './jerryLocalRecoveryAssertion.ts';

const issuer = 'https://jerry.example';

function makeEnvironment() {
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return {
    JERRY_RECOVERY_SIGNING_KEY_ID: 'recovery-key-2026',
    JERRY_RECOVERY_SIGNING_PRIVATE_KEY_PEM: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    JERRY_RECOVERY_SIGNING_PUBLIC_KEY_PEM: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    JERRY_RECOVERY_ASSERTION_ISSUER: issuer,
  };
}

function validClaims(): JerryLocalRecoveryAssertionClaims {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: issuer,
    aud: 'com.projectjerry.android/emergency-stop-local-recovery',
    purpose: 'jerry-local-emergency-stop-recovery-v1',
    ownerUid: 'owner-firebase-uid',
    deviceId: 'device_1234567890',
    requestId: '0123456789abcdef0123456789abcdef',
    nonce: 'A'.repeat(43),
    stopEpoch: 42,
    jti: 'recoverytoken_1234567890',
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

test('creates compact ES256 JWS accepted by the native verifier contract', () => {
  const env = makeEnvironment();
  const key = loadJerryRecoverySigningKey(env);
  const assertion = signJerryLocalRecoveryAssertion(validClaims(), key, issuer);
  assert.equal(assertion.keyId, env.JERRY_RECOVERY_SIGNING_KEY_ID);
  assert.equal(assertion.algorithm, 'ES256');
  const parts = assertion.compactJws.split('.');
  assert.equal(parts.length, 3);
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as Record<string, unknown>;
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>;
  assert.deepEqual(header, { alg: 'ES256', typ: 'JWT', kid: key.keyId });
  assert.equal(payload.iss, issuer);
  assert.equal(payload.aud, 'com.projectjerry.android/emergency-stop-local-recovery');
  assert.equal(payload.purpose, 'jerry-local-emergency-stop-recovery-v1');
  assert.equal(payload.ownerUid, 'owner-firebase-uid');
  assert.equal(payload.deviceId, 'device_1234567890');
  assert.equal(payload.requestId, '0123456789abcdef0123456789abcdef');
  assert.equal(payload.nonce, 'A'.repeat(43));
  assert.equal(payload.stopEpoch, 42);
  assert.equal(typeof payload.jti, 'string');
  const publicKey = createPublicKey(env.JERRY_RECOVERY_SIGNING_PUBLIC_KEY_PEM!);
  assert.equal(cryptoVerify('sha256', Buffer.from(parts[0] + '.' + parts[1], 'ascii'), {
    key: publicKey,
    dsaEncoding: 'ieee-p1363',
  }, Buffer.from(parts[2], 'base64url')), true);
  assert.equal(Buffer.from(parts[2], 'base64url').byteLength, 64);
});

test('rejects expired, overlong, wrong-audience, wrong-purpose and invalid-epoch assertions', () => {
  const key = loadJerryRecoverySigningKey(makeEnvironment());
  const claims = validClaims();
  const invalid: JerryLocalRecoveryAssertionClaims[] = [
    { ...claims, exp: Math.floor(Date.now() / 1000) - 1 },
    { ...claims, exp: claims.iat + 61 },
    { ...claims, aud: 'another.application' as JerryLocalRecoveryAssertionClaims['aud'] },
    { ...claims, purpose: 'other-purpose' as JerryLocalRecoveryAssertionClaims['purpose'] },
    { ...claims, stopEpoch: 0 },
    { ...claims, nonce: 'bad' },
    { ...claims, requestId: 'not-a-request-id' },
  ];
  for (const candidate of invalid) {
    assert.throws(() => signJerryLocalRecoveryAssertion(candidate, key, issuer));
  }
});
