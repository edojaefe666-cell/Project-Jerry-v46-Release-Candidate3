import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedDeviceProofRequest, requireDeviceRequestProof } from './deviceRequestAuth.ts';
import type { AuthRequest } from './authCore.ts';
import type { Response, NextFunction } from 'express';

function setup(options: { header?: string; originalUrl?: string; path?: string; email?: string } = {}) {
  const req = {
    user: { uid: 'owner-firebase-uid', email: options.email ?? 'owner@example.test' },
    headers: options.header ? { 'x-jerry-device-proof': options.header } : {},
    method: 'GET',
    originalUrl: options.originalUrl ?? '/api/security/device-session-check',
    path: options.path ?? '/api/security/device-session-check',
    body: undefined,
  } as unknown as AuthRequest;
  const res = {
    code: 200,
    body: undefined as unknown,
    status(this: any, code: number) { this.code = code; return this; },
    json(this: any, body: unknown) { this.body = body; return this; },
  } as Response & { code: number; body: unknown };
  let nextCalls = 0;
  const next = (() => { nextCalls += 1; }) as NextFunction;
  return { req, res, next, get nextCalls() { return nextCalls; } };
}

test('rejects requests without a device proof', async () => {
  const x = setup();
  await requireDeviceRequestProof(x.req, x.res, x.next);
  assert.equal(x.res.code, 401);
  assert.equal(x.nextCalls, 0);
});

test('rejects a proof header that is not base64url JSON', async () => {
  const x = setup({ header: 'not valid proof' });
  await requireDeviceRequestProof(x.req, x.res, x.next);
  assert.equal(x.res.code, 401);
  assert.equal(x.nextCalls, 0);
});

test('rejects query strings rather than silently signing a different URL', async () => {
  const x = setup({ header: Buffer.from('{}').toString('base64url'), originalUrl: '/api/security/device-session-check?mode=admin' });
  await requireDeviceRequestProof(x.req, x.res, x.next);
  assert.equal(x.res.code, 401);
  assert.equal(x.nextCalls, 0);
});

test('requires a verified Firebase owner identity', async () => {
  const x = setup();
  (x.req as unknown as { user?: unknown }).user = undefined;
  await requireDeviceRequestProof(x.req, x.res, x.next);
  assert.equal(x.res.code, 403);
  assert.equal(x.nextCalls, 0);
});

test('allows only the fixed session-check, signed JSON probe and UUID revocation routes', () => {
  assert.equal(isAllowedDeviceProofRequest('GET', '/api/security/device-session-check'), true);
  assert.equal(isAllowedDeviceProofRequest('POST', '/api/security/device-request-body-check'), true);
  assert.equal(isAllowedDeviceProofRequest('DELETE', '/api/devices/123e4567-e89b-42d3-a456-426614174000/revoke'), true);
  assert.equal(isAllowedDeviceProofRequest('GET', '/api/security/device-session-check?x=1'), false);
  assert.equal(isAllowedDeviceProofRequest('POST', '/api/devices/123e4567-e89b-42d3-a456-426614174000/revoke'), false);
  assert.equal(isAllowedDeviceProofRequest('POST', '/api/security/device-request-body-check?x=1'), false);
  assert.equal(isAllowedDeviceProofRequest('DELETE', '/api/devices/not-a-uuid/revoke'), false);
  assert.equal(isAllowedDeviceProofRequest('DELETE', '/api/storage/files/123e4567-e89b-42d3-a456-426614174000'), false);
});
