import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { isAllowedDeviceProofRequest, createDeviceRequestProofMiddleware } from './deviceRequestAuth.ts';
import type { AuthRequest } from './authCore.ts';
import type { Response, NextFunction } from 'express';
import { canonicalDeviceRequest, sha256Hex, verifyDeviceRequestProof, type DeviceRequestProof } from '../lib/deviceRequestProof.ts';

const ownerUid = 'owner-firebase-uid';
const deviceId = 'registered_device_identifier_123';
const body = Buffer.from('{"probe":"device-proof-body-v1"}', 'utf8');
const now = Date.now();

async function signedHeader(
  rawBody: Uint8Array = body,
  path: string = '/api/security/device-request-body-check',
) {
  const pair = await webcrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'],
  );
  const jwk = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
  const unsigned = {
    ownerUid, deviceId, method: 'POST', path,
    bodySha256: await sha256Hex(rawBody, webcrypto as unknown as Crypto),
    timestamp: String(now),
  };
  const nonce = Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const fields = { ...unsigned, nonce };
  const signature = await webcrypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey,
    canonicalDeviceRequest(fields),
  );
  const proof: DeviceRequestProof = {
    ...fields,
    signature: Buffer.from(signature).toString('base64url'),
  };
  return {
    header: Buffer.from(JSON.stringify(proof)).toString('base64url'),
    publicKey: { kty: 'EC' as const, crv: 'P-256' as const, x: jwk.x!, y: jwk.y! },
    proof,
  };
}

function setup(options: {
  header?: string; rawBody?: Buffer; originalUrl?: string; path?: string;
  method?: string; contentType?: string;
} = {}) {
  const req = {
    user: { uid: ownerUid, email: 'owner@example.test' },
    headers: {
      ...(options.header ? { 'x-jerry-device-proof': options.header } : {}),
      ...(options.contentType ? { 'content-type': options.contentType } : {}),
    },
    method: options.method ?? 'POST',
    originalUrl: options.originalUrl ?? '/api/security/device-request-body-check',
    path: options.path ?? '/api/security/device-request-body-check',
    rawBody: options.rawBody ?? body,
  } as unknown as AuthRequest;
  const res = {
    code: 200, body: undefined as unknown,
    status(this: any, code: number) { this.code = code; return this; },
    json(this: any, value: unknown) { this.body = value; return this; },
  } as Response & { code: number; body: unknown };
  let nextCalls = 0;
  const next = (() => { nextCalls += 1; }) as NextFunction;
  return { req, res, next, get nextCalls() { return nextCalls; } };
}

function middlewareFor(
  publicKey: { kty: 'EC'; crv: 'P-256'; x: string; y: string },
  consume: (
    uid: string, email: string, deviceId: string, nonce: string, expiresAt: Date,
  ) => Promise<'consumed' | 'inactive_device' | 'replayed'> = async () => 'consumed',
  active: boolean = true,
) {
  return createDeviceRequestProofMiddleware({
    getActiveKey: async () => active ? publicKey : null,
    verify: (proof, key) => verifyDeviceRequestProof(proof, key, now, webcrypto as unknown as Crypto),
    consumeNonce: consume,
    hashBody: (bytes) => sha256Hex(bytes, webcrypto as unknown as Crypto),
    now: () => now,
  });
}

test('rejects requests without a device proof', async () => {
  const x = setup();
  await createDeviceRequestProofMiddleware({
    getActiveKey: async () => null, verify: async () => false,
    consumeNonce: async () => 'inactive_device', hashBody: async () => '',
    now: () => now,
  })(x.req, x.res, x.next);
  assert.equal(x.res.code, 401);
  assert.equal(x.nextCalls, 0);
});

test('rejects a proof header that is not base64url JSON', async () => {
  const x = setup({ header: 'not valid proof' });
  await createDeviceRequestProofMiddleware({
    getActiveKey: async () => null, verify: async () => false,
    consumeNonce: async () => 'inactive_device', hashBody: async () => '',
    now: () => now,
  })(x.req, x.res, x.next);
  assert.equal(x.res.code, 401);
  assert.equal(x.nextCalls, 0);
});

test('rejects query strings rather than silently signing a different URL', async () => {
  const x = setup({ header: Buffer.from('{}').toString('base64url'), originalUrl: '/api/security/device-request-body-check?mode=admin' });
  await createDeviceRequestProofMiddleware({
    getActiveKey: async () => null, verify: async () => false,
    consumeNonce: async () => 'inactive_device', hashBody: async () => '',
    now: () => now,
  })(x.req, x.res, x.next);
  assert.equal(x.res.code, 401);
  assert.equal(x.nextCalls, 0);
});

test('requires a verified Firebase owner identity', async () => {
  const x = setup();
  (x.req as unknown as { user?: unknown }).user = undefined;
  await createDeviceRequestProofMiddleware({
    getActiveKey: async () => null, verify: async () => false,
    consumeNonce: async () => 'inactive_device', hashBody: async () => '',
    now: () => now,
  })(x.req, x.res, x.next);
  assert.equal(x.res.code, 403);
  assert.equal(x.nextCalls, 0);
});

test('allows only the fixed session-check, signed JSON probe and UUID revocation routes', () => {
  assert.equal(isAllowedDeviceProofRequest('GET', '/api/security/device-session-check'), true);
  assert.equal(isAllowedDeviceProofRequest('POST', '/api/security/device-request-body-check'), true);
  assert.equal(isAllowedDeviceProofRequest('POST', '/api/security/approvals/123e4567-e89b-42d3-a456-426614174000/decision'), true);
  assert.equal(isAllowedDeviceProofRequest('DELETE', '/api/devices/123e4567-e89b-42d3-a456-426614174000/revoke'), true);
  assert.equal(isAllowedDeviceProofRequest('GET', '/api/security/device-session-check?x=1'), false);
  assert.equal(isAllowedDeviceProofRequest('POST', '/api/devices/123e4567-e89b-42d3-a456-426614174000/revoke'), false);
  assert.equal(isAllowedDeviceProofRequest('POST', '/api/security/device-request-body-check?x=1'), false);
  assert.equal(isAllowedDeviceProofRequest('POST', '/api/security/approvals/not-a-uuid/decision'), false);
  assert.equal(isAllowedDeviceProofRequest('GET', '/api/security/approvals/123e4567-e89b-42d3-a456-426614174000/decision'), false);
  assert.equal(isAllowedDeviceProofRequest('DELETE', '/api/devices/not-a-uuid/revoke'), false);
  assert.equal(isAllowedDeviceProofRequest('DELETE', '/api/storage/files/123e4567-e89b-42d3-a456-426614174000'), false);
});

test('valid device proof authorizes the exact UUID-scoped approval decision route', async () => {
  const path = '/api/security/approvals/123e4567-e89b-42d3-a456-426614174000/decision';
  const approvalBody = Buffer.from('{"decision":"approved"}', 'utf8');
  const signed = await signedHeader(approvalBody, path);
  const x = setup({
    header: signed.header,
    rawBody: approvalBody,
    originalUrl: path,
    path,
    contentType: 'application/json',
  });
  await middlewareFor(signed.publicKey)(x.req, x.res, x.next);
  assert.equal(x.nextCalls, 1);
});

test('valid signature, exact body digest and fresh nonce authorize the request', async () => {
  const signed = await signedHeader();
  const x = setup({ header: signed.header, contentType: 'application/json; charset=utf-8' });
  let consumed = 0;
  await middlewareFor(signed.publicKey, async () => { consumed += 1; return 'consumed'; })(x.req, x.res, x.next);
  assert.equal(x.nextCalls, 1);
  assert.equal(consumed, 1);
  assert.equal((x.req as AuthRequest & { deviceRequestDeviceId?: string }).deviceRequestDeviceId, deviceId);
});

test('tampered raw body is rejected before key lookup or nonce consumption', async () => {
  const signed = await signedHeader();
  const x = setup({ header: signed.header, rawBody: Buffer.from('{"probe":"tampered"}'), contentType: 'application/json' });
  let lookedUp = false;
  const middleware = createDeviceRequestProofMiddleware({
    getActiveKey: async () => { lookedUp = true; return signed.publicKey; },
    verify: async () => true, consumeNonce: async () => 'consumed',
    hashBody: (bytes) => sha256Hex(bytes, webcrypto as unknown as Crypto), now: () => now,
  });
  await middleware(x.req, x.res, x.next);
  assert.equal(x.res.code, 401);
  assert.equal(lookedUp, false);
  assert.equal(x.nextCalls, 0);
});

test('validly signed but altered whitespace or JSON key order has a different digest', async () => {
  const signed = await signedHeader();
  const x = setup({ header: signed.header, rawBody: Buffer.from('{ "probe" : "device-proof-body-v1" }'), contentType: 'application/json' });
  await middlewareFor(signed.publicKey)(x.req, x.res, x.next);
  assert.equal(x.res.code, 401);
  assert.equal(x.nextCalls, 0);
});

test('inactive or revoked device with no active registered key is denied', async () => {
  const signed = await signedHeader();
  const x = setup({ header: signed.header, contentType: 'application/json' });
  let nonceConsumed = false;
  const middleware = createDeviceRequestProofMiddleware({
    getActiveKey: async () => null,
    verify: async () => true,
    consumeNonce: async () => { nonceConsumed = true; return 'consumed'; },
    hashBody: (bytes) => sha256Hex(bytes, webcrypto as unknown as Crypto),
    now: () => now,
  });
  await middleware(x.req, x.res, x.next);
  assert.equal(x.res.code, 403);
  assert.equal(nonceConsumed, false);
  assert.equal(x.nextCalls, 0);
});

test('replayed nonce is rejected with conflict and never reaches route handler', async () => {
  const signed = await signedHeader();
  const x = setup({ header: signed.header, contentType: 'application/json' });
  await middlewareFor(signed.publicKey, async () => 'replayed')(x.req, x.res, x.next);
  assert.equal(x.res.code, 409);
  assert.equal(x.nextCalls, 0);
});

test('revoked or inactive device is rejected', async () => {
  const signed = await signedHeader();
  const x = setup({ header: signed.header, contentType: 'application/json' });
  await middlewareFor(signed.publicKey, async () => 'inactive_device')(x.req, x.res, x.next);
  assert.equal(x.res.code, 403);
  assert.equal(x.nextCalls, 0);
});

test('revocation between public-key lookup and nonce consumption is rejected', async () => {
  const signed = await signedHeader();
  const x = setup({ header: signed.header, contentType: 'application/json' });
  let keyLookups = 0;
  let nonceConsumes = 0;
  const middleware = createDeviceRequestProofMiddleware({
    getActiveKey: async () => { keyLookups += 1; return signed.publicKey; },
    verify: (proof, key) => verifyDeviceRequestProof(proof, key, now, webcrypto as unknown as Crypto),
    consumeNonce: async () => { nonceConsumes += 1; return 'inactive_device'; },
    hashBody: (bytes) => sha256Hex(bytes, webcrypto as unknown as Crypto), now: () => now,
  });
  await middleware(x.req, x.res, x.next);
  assert.equal(keyLookups, 1);
  assert.equal(nonceConsumes, 1);
  assert.equal(x.res.code, 403);
  assert.equal(x.nextCalls, 0);
});

test('concurrent requests sharing one nonce allow only one request through', async () => {
  const signed = await signedHeader();
  const makeRequest = () => setup({ header: signed.header, contentType: 'application/json' });
  const first = makeRequest();
  const second = makeRequest();
  const consumed = new Set<string>();
  const consumeNonce = async (_uid: string, _email: string, _device: string, nonce: string) => {
    if (consumed.has(nonce)) return 'replayed' as const;
    consumed.add(nonce);
    return 'consumed' as const;
  };
  const middleware = middlewareFor(signed.publicKey, consumeNonce);
  await Promise.all([
    middleware(first.req, first.res, first.next),
    middleware(second.req, second.res, second.next),
  ]);
  assert.equal(first.nextCalls + second.nextCalls, 1);
  assert.deepEqual([first.res.code, second.res.code].sort(), [200, 409]);
});

test('database failure fails closed with service unavailable', async () => {
  const signed = await signedHeader();
  const x = setup({ header: signed.header, contentType: 'application/json' });
  await middlewareFor(signed.publicKey, async () => { throw new Error('database unavailable'); })(x.req, x.res, x.next);
  assert.equal(x.res.code, 503);
  assert.equal(x.nextCalls, 0);
});

test('database failure during active-key lookup fails closed before nonce consumption', async () => {
  const signed = await signedHeader();
  const x = setup({ header: signed.header, contentType: 'application/json' });
  let nonceAttempts = 0;
  const middleware = createDeviceRequestProofMiddleware({
    getActiveKey: async () => { throw new Error('database unavailable during active-key lookup'); },
    verify: async () => true,
    consumeNonce: async () => { nonceAttempts += 1; return 'consumed'; },
    hashBody: (bytes) => sha256Hex(bytes, webcrypto as unknown as Crypto),
    now: () => now,
  });
  await middleware(x.req, x.res, x.next);
  assert.equal(x.res.code, 503);
  assert.equal(nonceAttempts, 0);
  assert.equal(x.nextCalls, 0);
});

test('rejects missing raw-body capture and oversized signed JSON', async () => {
  const signed = await signedHeader();
  const missing = setup({ header: signed.header, contentType: 'application/json' });
  delete (missing.req as AuthRequest & { rawBody?: Buffer }).rawBody;
  await middlewareFor(signed.publicKey)(missing.req, missing.res, missing.next);
  assert.equal(missing.res.code, 400);
  const oversized = setup({ header: signed.header, rawBody: Buffer.alloc(1_048_577), contentType: 'application/json' });
  await middlewareFor(signed.publicKey)(oversized.req, oversized.res, oversized.next);
  assert.equal(oversized.res.code, 400);
});
