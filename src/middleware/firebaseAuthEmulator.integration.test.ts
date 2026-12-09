import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createRequireAuth } from './authCore.ts';
import { createApprovalDecisionHandler } from './approvalDecisionRoute.ts';

const enabled = process.env.JERRY_FIREBASE_AUTH_EMULATOR_TEST === '1';
const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '';
const loopbackHost = /^(localhost|127\\.0\\.0\\.1|\\[::1\\]):\\d{1,5}$/.test(emulatorHost);

test('Firebase Auth Emulator verifies real bearer tokens at the approval HTTP boundary', {
  skip: !enabled
    ? 'Set JERRY_FIREBASE_AUTH_EMULATOR_TEST=1 with a local Firebase Auth Emulator.'
    : false,
}, async () => {
  assert.equal(process.env.NODE_ENV, 'test', 'Firebase emulator integration must run only in NODE_ENV=test.');
  assert.ok(loopbackHost, 'FIREBASE_AUTH_EMULATOR_HOST must point to localhost, 127.0.0.1 or [::1].');
  const expectedProjectId = process.env.JERRY_FIREBASE_TEST_PROJECT_ID?.trim();
  assert.ok(expectedProjectId, 'Set JERRY_FIREBASE_TEST_PROJECT_ID explicitly; emulator tests must never infer the Firebase project.');

  const [{ adminAuth }] = await Promise.all([import('../lib/firebase-admin.ts')]);
  assert.equal(adminAuth.app.options.projectId, expectedProjectId,
    'Firebase Admin project ID must exactly match the explicitly approved emulator project ID.');

  const createdUids: string[] = [];
  let server: Server | undefined;
  try {
    const createEmulatorUser = async () => {
      const email = `jerry-auth-${randomUUID()}@example.invalid`;
      const password = `J3rry-${crypto.randomUUID()}-Emulator!`;
      const response = await fetch(
        `http://${emulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email, password, returnSecureToken: true }),
        },
      );
      const payload = await response.json() as { localId?: string; idToken?: string; error?: { message?: string } };
      assert.equal(response.ok, true, `Firebase Auth Emulator sign-up failed: ${payload.error?.message ?? response.status}`);
      assert.ok(payload.localId);
      assert.ok(payload.idToken);
      createdUids.push(payload.localId);
      return { uid: payload.localId, idToken: payload.idToken };
    };

    const owner = await createEmulatorUser();
    const other = await createEmulatorUser();
    const ownerAuth = createRequireAuth(
      (token, checkRevoked) => adminAuth.verifyIdToken(token, checkRevoked),
      { ownerUid: owner.uid, requireOwner: true },
    );
    const handler = createApprovalDecisionHandler({
      deviceProofRequired: false,
      decide: async (id, decision, ownerUid) => ({ id, decision, ownerUid }),
      runWithExecutionLease: async (work) => work(),
    });
    const app = express();
    app.use(express.json());
    app.post('/api/security/approvals/:id/decision', ownerAuth, handler);
    server = app.listen(0, '127.0.0.1');

    await new Promise<void>((resolve, reject) => {
      server!.once('listening', resolve);
      server!.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Firebase auth test server did not bind.');
    const endpoint = `http://127.0.0.1:${address.port}/api/security/approvals/123e4567-e89b-42d3-a456-426614174000/decision`;
    const send = (token: string) => fetch(endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'approved' }),
    });

    const accepted = await send(owner.idToken);
    assert.equal(accepted.status, 200, 'The configured owner token must pass the authenticated approval boundary.');
    const acceptedBody = await accepted.json() as { approval: { ownerUid: string } };
    assert.equal(acceptedBody.approval.ownerUid, owner.uid);

    const denied = await send(other.idToken);
    assert.equal(denied.status, 403, 'A valid Firebase token for a non-owner must not reach the approval handler.');

    const invalid = await send('not-a-firebase-id-token');
    assert.equal(invalid.status, 401, 'An invalid bearer token must be rejected.');
  } finally {
    if (server) {
      await new Promise<void>((resolve, reject) =>
        server!.close((error) => error ? reject(error) : resolve()),
      );
    }
    await Promise.all(createdUids.map((uid) => adminAuth.deleteUser(uid).catch(() => undefined)));
  }
});
