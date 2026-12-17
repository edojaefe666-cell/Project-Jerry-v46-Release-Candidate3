import test from 'node:test';
import assert from 'node:assert/strict';
import express, { type RequestHandler } from 'express';
import {
  createApprovalDecisionHandler,
  createApprovalDecisionMiddlewares,
} from './approvalDecisionRoute.ts';
import { createRequireAuth } from './authCore.ts';

const pass: RequestHandler = (_req, _res, next) => next();
const ownerAuth: RequestHandler = (req, _res, next) => {
  (req as typeof req & { user?: unknown }).user = { uid: 'owner-test-uid' };
  next();
};

async function requestRoute(
  handler: RequestHandler,
  body: unknown,
  authenticate = true,
): Promise<Response> {
  const app = express();
  app.use(express.json());
  app.post('/api/security/approvals/:id/decision',
    authenticate ? ownerAuth : pass,
    handler,
  );
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind.');
    return await fetch(`http://127.0.0.1:${address.port}/api/security/approvals/123e4567-e89b-42d3-a456-426614174000/decision`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
}

test('approval middleware keeps compatibility mode free of device-proof and execution gates', () => {
  const rate: RequestHandler = (_req, _res, next) => next();
  const proof: RequestHandler = (_req, _res, next) => next();
  const gate: RequestHandler = (_req, _res, next) => next();
  const disabled = createApprovalDecisionMiddlewares({
    deviceProofRequired: false,
    requireAuth: ownerAuth,
    requireExecutionEnabled: gate,
    deviceApprovalRateLimit: rate,
    requireDeviceRequestProof: proof,
  });
  assert.equal(disabled.length, 2);
  assert.equal(disabled[0], ownerAuth);
  assert.notEqual(disabled[1], gate);
  assert.notEqual(disabled[1], proof);

  const enabled = createApprovalDecisionMiddlewares({
    deviceProofRequired: true,
    requireAuth: ownerAuth,
    requireExecutionEnabled: gate,
    deviceApprovalRateLimit: rate,
    requireDeviceRequestProof: proof,
  });
  assert.deepEqual(enabled, [ownerAuth, gate, rate, proof]);
});

test('shared approval handler binds decision to authenticated owner and execution lease', async () => {
  const calls: unknown[][] = [];
  const handler = createApprovalDecisionHandler({
    deviceProofRequired: true,
    decide: async (...args: [string, 'approved' | 'rejected', string]) => {
      calls.push(args);
      return { id: args[0], status: args[1], ownerUid: args[2] };
    },
    runWithExecutionLease: async (work) => {
      calls.push(['lease-enter']);
      const result = await work();
      calls.push(['lease-exit']);
      return result;
    },
  });
  const response = await requestRoute(handler, { decision: 'approved' });
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [
    ['lease-enter'],
    ['123e4567-e89b-42d3-a456-426614174000', 'approved', 'owner-test-uid'],
    ['lease-exit'],
  ]);
});

test('shared approval handler rejects missing authenticated owner', async () => {
  const handler = createApprovalDecisionHandler({
    deviceProofRequired: false,
    decide: async () => ({ status: 'approved' }),
    runWithExecutionLease: async (work) => work(),
  });
  const response = await requestRoute(handler, { decision: 'approved' }, false);
  assert.equal(response.status, 403);
});

test('shared approval handler rejects invalid decisions without invoking storage', async () => {
  let calls = 0;
  const handler = createApprovalDecisionHandler({
    deviceProofRequired: false,
    decide: async () => { calls += 1; return null; },
    runWithExecutionLease: async (work) => work(),
  });
  const response = await requestRoute(handler, { decision: 'transfer' });
  assert.equal(response.status, 400);
  assert.equal(calls, 0);
});

test('shared approval handler maps unresolved or cross-owner approvals to conflict', async () => {
  const handler = createApprovalDecisionHandler({
    deviceProofRequired: false,
    decide: async () => null,
    runWithExecutionLease: async (work) => work(),
  });
  const response = await requestRoute(handler, { decision: 'rejected' });
  assert.equal(response.status, 409);
});

test('shared approval handler maps shared STOP and database failures safely', async () => {
  const stopped = createApprovalDecisionHandler({
    deviceProofRequired: true,
    decide: async () => { throw new Error('Jerry shared emergency stop is engaged.'); },
    runWithExecutionLease: async (work) => work(),
  });
  const stopResponse = await requestRoute(stopped, { decision: 'approved' });
  assert.equal(stopResponse.status, 423);

  const unavailable = createApprovalDecisionHandler({
    deviceProofRequired: true,
    decide: async () => { throw new Error('database unavailable'); },
    runWithExecutionLease: async (work) => work(),
  });
  const unavailableResponse = await requestRoute(unavailable, { decision: 'approved' });
  assert.equal(unavailableResponse.status, 503);
});

test('approval HTTP boundary accepts only a verified bearer token for the configured owner', async () => {
  let verifierCalls = 0;
  const verifiedOwnerAuth = createRequireAuth(async (token, checkRevoked) => {
    verifierCalls += 1;
    assert.equal(checkRevoked, true);
    if (token === 'expired-or-revoked') throw new Error('Firebase token revoked');
    if (token !== 'valid-owner-token' && token !== 'other-user-token') throw new Error('Invalid Firebase token');
    return { uid: token === 'valid-owner-token' ? 'owner-test-uid' : 'different-user-uid' } as never;
  }, { ownerUid: 'owner-test-uid', requireOwner: true });

  const handler = createApprovalDecisionHandler({
    deviceProofRequired: false,
    decide: async (id, decision, ownerUid) => ({ id, decision, ownerUid }),
    runWithExecutionLease: async (work) => work(),
  });
  const app = express();
  app.use(express.json());
  app.post('/api/security/approvals/:id/decision', verifiedOwnerAuth, handler);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind.');
    const endpoint = `http://127.0.0.1:${address.port}/api/security/approvals/123e4567-e89b-42d3-a456-426614174000/decision`;
    const send = (token?: string) => fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ decision: 'approved' }),
    });

    const valid = await send('valid-owner-token');
    assert.equal(valid.status, 200);
    const validBody = await valid.json() as { approval: { ownerUid: string } };
    assert.equal(validBody.approval.ownerUid, 'owner-test-uid');

    const wrongOwner = await send('other-user-token');
    assert.equal(wrongOwner.status, 403);
    const invalid = await send('expired-or-revoked');
    assert.equal(invalid.status, 401);
    const missing = await send();
    assert.equal(missing.status, 401);
    assert.equal(verifierCalls, 3, 'Missing bearer credentials must be rejected before Firebase token verification.');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test('approval HTTP boundary fails closed when production owner UID is not configured', async () => {
  let verifierCalls = 0;
  const productionOwnerAuth = createRequireAuth(async () => {
    verifierCalls += 1;
    return { uid: 'any-user' } as never;
  }, { requireOwner: true });
  const handler = createApprovalDecisionHandler({
    deviceProofRequired: false,
    decide: async () => ({ status: 'approved' }),
    runWithExecutionLease: async (work) => work(),
  });
  const app = express();
  app.use(express.json());
  app.post('/api/security/approvals/:id/decision', productionOwnerAuth, handler);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind.');
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/security/approvals/123e4567-e89b-42d3-a456-426614174000/decision`,
      { method: 'POST', headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json' }, body: '{"decision":"approved"}' },
    );
    assert.equal(response.status, 503);
    assert.equal(verifierCalls, 0, 'Unconfigured production owner policy must fail before token verification.');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

