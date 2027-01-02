import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequireCustomerAuth } from './customerAuthCore.ts';
import type { AuthRequest } from './authCore.ts';
import type { Response, NextFunction } from 'express';

function setup(header?: string, verify?: (token: string, checkRevoked: boolean) => Promise<any>) {
  const req = { headers: header === undefined ? {} : { authorization: header } } as AuthRequest;
  const res = {
    code: 200,
    body: undefined as unknown,
    status(this: any, code: number) { this.code = code; return this; },
    json(this: any, body: unknown) { this.body = body; return this; },
  } as Response & { code: number; body: unknown };
  let nextCalls = 0;
  const next = (() => { nextCalls += 1; }) as NextFunction;
  let revocationChecked = false;
  const middleware = createRequireCustomerAuth(verify ?? (async () => ({
    uid: 'customer-uid', email: 'buyer@example.com', email_verified: true,
  } as any)));
  return { req, res, next, middleware, get nextCalls() { return nextCalls; },
    get revocationChecked() { return revocationChecked; },
    setRevocationChecked(value: boolean) { revocationChecked = value; } };
}

test('requires a bearer token', async () => {
  for (const header of [undefined, 'Basic token', 'Bearer ', 'Bearer token extra']) {
    const x = setup(header);
    await x.middleware(x.req, x.res, x.next);
    assert.equal(x.res.code, 401);
    assert.equal(x.nextCalls, 0);
  }
});

test('checks revocation and admits a verified Firebase email identity', async () => {
  let checked = false;
  const x = setup('Bearer customer-token', async (_token, checkRevoked) => {
    checked = checkRevoked;
    return { uid: 'customer-uid', email: ' Buyer@Example.com ', email_verified: true } as any;
  });
  await x.middleware(x.req, x.res, x.next);
  assert.equal(checked, true);
  assert.equal(x.req.user?.uid, 'customer-uid');
  assert.equal(x.nextCalls, 1);
});

test('rejects unverified, missing, malformed and overlong email claims', async () => {
  const claims = [
    { uid: 'c1', email: 'buyer@example.com', email_verified: false },
    { uid: 'c1', email: 'buyer@example.com', email_verified: true },
    { uid: 'c1', email: 'not-an-email', email_verified: true },
    { uid: 'c1', email: 'a'.repeat(250) + '@example.com', email_verified: true },
  ];
  for (const [index, claim] of claims.entries()) {
    const x = setup('Bearer token', async () => claim as any);
    await x.middleware(x.req, x.res, x.next);
    assert.equal(x.res.code, 403, `invalid customer email claim ${index + 1} was admitted: ${JSON.stringify(claim)}`);
    assert.equal(x.nextCalls, 0, `invalid customer email claim ${index + 1} reached next()`);
    assert.equal(x.req.user, undefined, `invalid customer email claim ${index + 1} was attached to the request`);
  }
});

test('rejects expired or revoked Firebase tokens', async () => {
  const x = setup('Bearer token', async () => { throw new Error('revoked'); });
  await x.middleware(x.req, x.res, x.next);
  assert.equal(x.res.code, 401);
  assert.equal(x.nextCalls, 0);
});
