import test from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import {
  issueEmergencyStopRecoveryAssertion,
  type EmergencyStopRecoverySigningConfig,
} from './emergencyStopRecoveryAssertion.ts';

const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const config: EmergencyStopRecoverySigningConfig = {
  privateKeyPem: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  publicKeyPem: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  keyId: 'jerry-recovery-test-key-v1',
  issuer: 'https://jerry.example',
  audience: 'com.projectjerry.android/emergency-stop-local-recovery',
  nowSeconds: 1_800_000_000,
};
const input = {
  ownerUid: 'firebase-owner-uid',
  deviceId: 'device_registration_123456',
  requestId: '0123456789abcdef0123456789abcdef',
  nonce: 'A'.repeat(43),
  stopEpoch: 17,
};

test('issues a verifiable ES256 assertion bound to owner, device and committed epoch', () => {
  const result = issueEmergencyStopRecoveryAssertion(input, config);
  const parts = result.assertion.split('.');
  assert.equal(parts.length, 3);
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  assert.deepEqual(header, { alg: 'ES256', typ: 'JWT', kid: config.keyId });
  assert.equal(claims.iss, config.issuer);
  assert.equal(claims.aud, config.audience);
  assert.equal(claims.purpose, 'jerry-local-emergency-stop-recovery-v1');
  assert.equal(claims.ownerUid, input.ownerUid);
  assert.equal(claims.deviceId, input.deviceId);
  assert.equal(claims.requestId, input.requestId);
  assert.equal(claims.nonce, input.nonce);
  assert.equal(claims.stopEpoch, input.stopEpoch);
  assert.equal(claims.iat, config.nowSeconds);
  assert.equal(claims.exp - claims.iat, 60);
  assert.match(claims.jti, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(result.expiresAt, claims.exp);
  assert.equal(verify('sha256', Buffer.from(parts.slice(0, 2).join('.'), 'ascii'), {
    key: createPublicKey(pair.publicKey),
    dsaEncoding: 'ieee-p1363',
  }, Buffer.from(parts[2], 'base64url')), true);
});

test('shared Android ES256 fixture remains valid for the server signing contract', () => {
  const publicKeyPem = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEaxfR8uEsQkf4vOblY6RA8ncDfYEt
6zOg9KE5RdiYwpZP40Li/hp/m47n60p8D54WK84zV2sxXs7LtkBoN79R9Q==
-----END PUBLIC KEY-----`;
  const token = 'eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCIsImtpZCI6ImplcnJ5LXJlY292ZXJ5LXRlc3Qta2V5LXYxIn0.eyJpc3MiOiJodHRwczovL2plcnJ5LmV4YW1wbGUiLCJhdWQiOiJjb20ucHJvamVjdGplcnJ5LmFuZHJvaWQvZW1lcmdlbmN5LXN0b3AtbG9jYWwtcmVjb3ZlcnkiLCJwdXJwb3NlIjoiamVycnktbG9jYWwtZW1lcmdlbmN5LXN0b3AtcmVjb3ZlcnktdjEiLCJvd25lclVpZCI6ImZpcmViYXNlLW93bmVyLXVpZCIsImRldmljZUlkIjoiZGV2aWNlX3JlZ2lzdHJhdGlvbl8xMjM0NTYiLCJyZXF1ZXN0SWQiOiIwMTIzNDU2Nzg5YWJjZGVmMDEyMzQ1Njc4OWFiY2RlZiIsIm5vbmNlIjoiQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQSIsInN0b3BFcG9jaCI6MTcsImlhdCI6MTgwMDAwMDAwMCwiZXhwIjoxODAwMDAwMDYwLCJqdGkiOiJzaGFyZWQtdGVzdC12ZWN0b3ItdG9rZW4tMTIzNDU2In0.Aam0o9LV1FsSPM7a44pq08TOxMulmKCJMAgnC6yD92aWKiWu4I8ua1hOoRf02DpEMdcalu1oleYztT03iPbloA';
  const parts = token.split('.');
  assert.equal(parts.length, 3);
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  assert.equal(header.kid, 'jerry-recovery-test-key-v1');
  assert.equal(claims.ownerUid, 'firebase-owner-uid');
  assert.equal(claims.deviceId, 'device_registration_123456');
  assert.equal(claims.stopEpoch, 17);
  assert.equal(verify('sha256', Buffer.from(parts.slice(0, 2).join('.'), 'ascii'), {
    key: createPublicKey(publicKeyPem),
    dsaEncoding: 'ieee-p1363',
  }, Buffer.from(parts[2], 'base64url')), true);
});

test('rejects malformed bindings and invalid signing configuration', () => {
  assert.throws(() => issueEmergencyStopRecoveryAssertion({ ...input, stopEpoch: 0 }, config));
  assert.throws(() => issueEmergencyStopRecoveryAssertion({ ...input, requestId: 'not-a-request' }, config));
  assert.throws(() => issueEmergencyStopRecoveryAssertion({ ...input, deviceId: '../other-device-123' }, config));
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, audience: 'browser' }));
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, issuer: 'http://jerry.example' }));
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, issuer: 'https://user@jerry.example' }));
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, issuer: 'https://jerry.example?mode=test' }));
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, issuer: 'https://jerry.example#fragment' }));
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, issuer: 'https://jerry.example:99999' }));
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, issuer: 'https://jerry.example:0' }));
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, issuer: String.raw`https:\jerry.example` }));
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, issuer: ' https://jerry.example' }));
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, keyId: 'bad key id' }));
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, privateKeyPem: '' }));
  const other = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, {
    ...config,
    publicKeyPem: other.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  }), /does not match/);
});

test('rejects non-P-256 signing keys', () => {
  const other = generateKeyPairSync('ec', { namedCurve: 'secp384r1' });
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, {
    ...config,
    privateKeyPem: other.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  }));
});

test('rejects unsafe assertion clock configuration', () => {
  assert.throws(() => issueEmergencyStopRecoveryAssertion(input, { ...config, nowSeconds: Number.NaN }));
});
