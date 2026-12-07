import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceRequestFields, encodeDeviceRequestJsonBody } from './deviceRequestProtocol.ts';
import { sha256Hex } from './deviceRequestProof.ts';
import { webcrypto } from 'node:crypto';

const base = {
  ownerUid: 'owner-firebase-uid',
  deviceId: 'device_identifier_12345',
  method: 'post',
  path: '/api/wallet/transfers',
  timestamp: '1800000000000',
  nonce: 'A'.repeat(43),
};

test('binds the exact serialized request body bytes into the proof digest', async () => {
  const body = encodeDeviceRequestJsonBody('{ "amount": 1, "asset": "BTC" }');
  const fields = await createDeviceRequestFields({ ...base, rawBody: body });
  assert.equal(fields.method, 'POST');
  assert.equal(fields.bodySha256, await sha256Hex(body, webcrypto as unknown as Crypto));
  const changed = await createDeviceRequestFields({
    ...base, rawBody: encodeDeviceRequestJsonBody('{"asset":"BTC","amount":1}'),
  });
  assert.notEqual(fields.bodySha256, changed.bodySha256);
});

test('supports empty bodies and hashes the actual empty byte sequence', async () => {
  const fields = await createDeviceRequestFields({ ...base, method: 'GET', path: '/api/security/device-session-check', rawBody: new Uint8Array() });
  assert.equal(fields.bodySha256, await sha256Hex(new Uint8Array(), webcrypto as unknown as Crypto));
});

test('rejects query, fragment, traversal, backslash and unsupported methods', async () => {
  for (const path of ['/api/a?x=1', '/api/a#frag', '/api/../private', '/api\\private']) {
    await assert.rejects(() => createDeviceRequestFields({ ...base, path, rawBody: new Uint8Array() }));
  }
  await assert.rejects(() => createDeviceRequestFields({ ...base, method: 'TRACE', rawBody: new Uint8Array() }));
});

test('rejects oversized bodies and non-byte payloads', async () => {
  await assert.rejects(() => createDeviceRequestFields({ ...base, rawBody: new Uint8Array(1_048_577) }));
  await assert.rejects(() => createDeviceRequestFields({ ...base, rawBody: '{}' as unknown as Uint8Array }));
});
