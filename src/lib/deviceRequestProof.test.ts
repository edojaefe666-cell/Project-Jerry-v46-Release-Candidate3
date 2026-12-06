import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {
  canonicalDeviceRequest,
  sha256Hex,
  verifyDeviceRequestProof,
  type DeviceRequestProof,
  type DeviceRequestPublicKey,
} from './deviceRequestProof.ts';

function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

async function fixture(now = 1_800_000_000_000) {
  const pair = await webcrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'],
  ) as CryptoKeyPair;
  const publicKey = await webcrypto.subtle.exportKey('jwk', pair.publicKey) as DeviceRequestPublicKey;
  const unsigned = {
    ownerUid: 'owner-firebase-uid',
    deviceId: 'device_identifier_12345',
    method: 'POST',
    path: '/api/security/device-session-check',
    bodySha256: await sha256Hex(new TextEncoder().encode('{"check":true}'), webcrypto as unknown as Crypto),
    timestamp: String(now),
    nonce: base64url(webcrypto.getRandomValues(new Uint8Array(32))),
  };
  const signature = await webcrypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, canonicalDeviceRequest(unsigned),
  );
  const proof: DeviceRequestProof = { ...unsigned, signature: base64url(new Uint8Array(signature)) };
  return { proof, publicKey, now };
}

test('device request proof verifies a correctly signed canonical request', async () => {
  const f = await fixture();
  assert.equal(await verifyDeviceRequestProof(f.proof, f.publicKey, f.now, webcrypto as unknown as Crypto), true);
});

test('device request proof rejects changed method, path, body digest and owner', async () => {
  const f = await fixture();
  for (const changed of [
    { ...f.proof, method: 'DELETE' },
    { ...f.proof, path: '/api/security/other' },
    { ...f.proof, bodySha256: '0'.repeat(64) },
    { ...f.proof, ownerUid: 'another-owner' },
  ]) {
    assert.equal(await verifyDeviceRequestProof(changed, f.publicKey, f.now, webcrypto as unknown as Crypto), false);
  }
});

test('device request proof rejects stale timestamps and malformed signatures', async () => {
  const f = await fixture();
  assert.equal(await verifyDeviceRequestProof(f.proof, f.publicKey, f.now + 60_001, webcrypto as unknown as Crypto), false);
  assert.equal(await verifyDeviceRequestProof({ ...f.proof, signature: 'bad' }, f.publicKey, f.now, webcrypto as unknown as Crypto), false);
});

test('canonical request rejects path traversal, query strings and invalid methods', () => {
  const common = {
    ownerUid: 'owner',
    deviceId: 'device_identifier_12345',
    method: 'GET',
    path: '/api/security/check',
    bodySha256: 'a'.repeat(64),
    timestamp: '1800000000000',
    nonce: 'A'.repeat(43),
  };
  assert.throws(() => canonicalDeviceRequest({ ...common, path: '/api/../private' }));
  assert.throws(() => canonicalDeviceRequest({ ...common, path: '/api/check?admin=true' }));
  assert.throws(() => canonicalDeviceRequest({ ...common, method: 'TRACE' }));
});
