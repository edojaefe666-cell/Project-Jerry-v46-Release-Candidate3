import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import express from 'express';
import { webcrypto } from 'node:crypto';
import { requireDeviceRequestProof } from '../middleware/deviceRequestAuth.ts';
import { createApprovalDecisionHandler, createApprovalDecisionMiddlewares } from '../middleware/approvalDecisionRoute.ts';
import { createRequireAuth } from '../middleware/authCore.ts';
import { createRequireRecentAuth } from '../middleware/recentAuth.ts';
import { canonicalDeviceRequest, sha256Hex } from '../lib/deviceRequestProof.ts';

const execFileAsync = promisify(execFile);

const enabled = process.env.JERRY_DEVICE_NONCE_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';
const safeDatabase = Boolean(
  process.env.SQL_HOST && process.env.SQL_USER && databaseName && /test|tenant/i.test(databaseName),
);

test('PostgreSQL device nonce replay, revocation race and rollback recovery', {
  skip: !enabled
    ? 'Set JERRY_DEVICE_NONCE_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production',
    'Device nonce integration tests must never run in production.');
  assert.equal(process.env.DATABASE_URL, undefined,
    'Use the explicit disposable SQL_HOST/SQL_DB_NAME connection; DATABASE_URL takes precedence in createPool.');
  assert.ok(safeDatabase,
    'Requires SQL_HOST, SQL_USER and a disposable SQL_DB_NAME containing test/tenant.');

  const [{ createPool }, { getOrCreateUser }, { consumeDeviceRequestNonceForUser },
    { revokeOtherDeviceRegistrationForUser }] = await Promise.all([
    import('./index.ts'),
    import('./users.ts'),
    import('./deviceRequestNonceStore.ts'),
    import('./deviceRegistrationStore.ts'),
  ]);
  const pool = createPool();
  const suffix = randomUUID();
  const uid = `device-nonce-test-${suffix}`;
  const email = `device-nonce-${suffix}@example.invalid`;
  const requestingDeviceId = `requester_${suffix.replace(/-/g, '')}`;
  const targetDeviceId = `target___${suffix.replace(/-/g, '')}`;
  const requesterRegistrationId = randomUUID();
  const targetRegistrationId = randomUUID();
  const nonce = Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48);
  const nonceAfterRevoke = Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48);
  const expiresAt = new Date(Date.now() + 90_000);
  const triggerSuffix = suffix.replace(/-/g, '');
  const triggerName = `jerry_nonce_fail_${triggerSuffix}`;
  const functionName = `jerry_nonce_fail_fn_${triggerSuffix}`;
  let triggerInstalled = false;
  let functionCreated = false;

  try {
    const user = await getOrCreateUser(uid, email);
    const signingPair = await webcrypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'],
    );
    const signingJwk = await webcrypto.subtle.exportKey('jwk', signingPair.publicKey);
    const signingPublicKey = {
      kty: 'EC', crv: 'P-256', x: signingJwk.x!, y: signingJwk.y!,
    };

    await pool.query(
      `INSERT INTO device_registrations
       (id,user_id,device_id,device_name,platform,exchange_public_key,signing_public_key,status,approved_at)
       VALUES
       ($1,$2,$3,'Integration requester','android',$4::jsonb,$4::jsonb,'active',now()),
       ($5,$2,$6,'Integration target','android',$4::jsonb,$4::jsonb,'active',now())`,
      [requesterRegistrationId, user.id, requestingDeviceId,
       JSON.stringify(signingPublicKey),
       targetRegistrationId, targetDeviceId],
    );

    // Launch separate Node processes. Each process imports its own module graph
    // and creates its own pg Pool; no in-memory lock or shared JS state is shared.
    const crossProcessNonce = Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48);
    const childCode = [
      "import { consumeDeviceRequestNonceForUser } from './src/db/deviceRequestNonceStore.ts';",
      "import { createPool } from './src/db/index.ts';",
      "try {",
      "  const result = await consumeDeviceRequestNonceForUser(" +
        JSON.stringify(uid) + "," + JSON.stringify(email) + "," +
        JSON.stringify(targetDeviceId) + "," + JSON.stringify(crossProcessNonce) +
        ",new Date(" + JSON.stringify(expiresAt.toISOString()) + "));",
      "  process.stdout.write(result);",
      "} finally { await createPool().end(); }",
    ].join("\n");
    const childEnv = {
      ...process.env,
      NODE_ENV: 'test',
      JERRY_DEVICE_NONCE_TEST_DATABASE: '1',
      DATABASE_URL: '',
    };
    // createPool treats an empty DATABASE_URL as unset after trim().
    const childRuns = await Promise.all([
      execFileAsync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', childCode],
        { cwd: process.cwd(), env: childEnv, timeout: 30_000, maxBuffer: 1024 * 1024 }),
      execFileAsync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', childCode],
        { cwd: process.cwd(), env: childEnv, timeout: 30_000, maxBuffer: 1024 * 1024 }),
    ]);
    const crossProcessResults = childRuns.map((run) => run.stdout.trim()).sort();
    assert.deepEqual(crossProcessResults, ['consumed', 'replayed'],
      'Independent Node processes and PostgreSQL pools must serialize the same nonce.');

    const replayResults = await Promise.all([
      consumeDeviceRequestNonceForUser(uid, email, targetDeviceId, nonce, expiresAt),
      consumeDeviceRequestNonceForUser(uid, email, targetDeviceId, nonce, expiresAt),
    ]);
    assert.equal(replayResults.filter((result) => result === 'consumed').length, 1,
      'Exactly one concurrent request may consume a device nonce.');
    assert.equal(replayResults.filter((result) => result === 'replayed').length, 1,
      'The competing request must be classified as replay.');

    // Two independent HTTP listeners exercise the real production proof middleware.
    // Both share PostgreSQL as their only replay-coordination mechanism.
    const probeBody = Buffer.from('{"probe":"device-proof-body-v1"}', 'utf8');
    const httpNonce = Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48);
    const unsignedProof = {
      ownerUid: uid,
      deviceId: targetDeviceId,
      method: 'POST',
      path: '/api/security/device-request-body-check',
      bodySha256: await sha256Hex(probeBody, webcrypto as unknown as Crypto),
      timestamp: String(Date.now()),
      nonce: httpNonce,
    };
    const signature = await webcrypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      signingPair.privateKey,
      canonicalDeviceRequest(unsignedProof),
    );
    const proofHeader = Buffer.from(JSON.stringify({
      ...unsignedProof, signature: Buffer.from(signature).toString('base64url'),
    })).toString('base64url');
    const startProbeServer = async () => {
      const app = express();
      app.use(express.json({
        verify: (req, _res, bytes) => {
          (req as typeof req & { rawBody?: Buffer }).rawBody = Buffer.from(bytes);
        },
      }));
      app.use((req, _res, next) => {
        (req as typeof req & { user?: unknown }).user = { uid, email };
        next();
      });
      app.post('/api/security/device-request-body-check', requireDeviceRequestProof, (_req, res) => {
        res.status(200).json({ authorized: true });
      });
      const server = app.listen(0, '127.0.0.1');
      await new Promise<void>((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
      });
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Probe server did not bind a TCP port.');
      return { server, url: `http://127.0.0.1:${address.port}/api/security/device-request-body-check` };
    };
    const httpServers = await Promise.all([startProbeServer(), startProbeServer()]);
    try {
      const httpResponses = await Promise.all(httpServers.map(({ url }) => fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-jerry-device-proof': proofHeader,
        },
        body: probeBody,
      })));
      assert.deepEqual(httpResponses.map((response) => response.status).sort(), [200, 409],
        'Two HTTP server instances must admit only one request carrying the same signed nonce.');
    } finally {
      await Promise.all(httpServers.map(({ server }) =>
        new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
      ));
    }

    // Exercise the approval-decision security boundary over real HTTP, using
    // the production proof middleware, PostgreSQL approval store and shared STOP lease.
    const [{ createSharedApproval, decideSharedApproval }, { withSharedExecutionLease }] = await Promise.all([
      import('./approvalStore.ts'),
      import('./executionControl.ts'),
    ]);
    const initialControl = await pool.query('SELECT stopped FROM jerry_execution_control WHERE id=1');
    if (typeof initialControl.rows[0]?.stopped !== 'boolean') {
      throw new Error('Shared execution control fixture is missing.');
    }
    const originalStopped = initialControl.rows[0].stopped as boolean;
    let foreignOwnerUid: string | null = null;
    const approval = await createSharedApproval({
      action: 'high_impact_change',
      summary: 'Device-bound approval HTTP integration test',
      ownerUid: uid,
    });
    const approvalApp = express();
    approvalApp.use(express.json({
      verify: (req, _res, bytes) => {
        (req as typeof req & { rawBody?: Buffer }).rawBody = Buffer.from(bytes);
      },
    }));
    // Exercise the same bearer-token / revoked-token / owner-UID boundary used
    // by production auth.ts. The Firebase Admin verifier itself is injected
    // because this disposable integration test must not need production creds.
    const testOwnerAuth = createRequireAuth(async (token, checkRevoked) => {
      if (checkRevoked !== true || token !== 'jerry-disposable-owner-token') {
        throw new Error('Invalid or revoked disposable Firebase identity.');
      }
      return { uid, email, auth_time: Math.floor(Date.now() / 1000) } as never;
    }, { ownerUid: uid, requireOwner: true });
    const approvalFetch = (url: string, init: RequestInit = {}) => fetch(url, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        authorization: 'Bearer jerry-disposable-owner-token',
      },
    });
    const approvalDecisionMiddlewares = createApprovalDecisionMiddlewares({
      deviceProofRequired: true,
      requireAuth: testOwnerAuth,
      requireRecentAuth: createRequireRecentAuth(),
      requireExecutionEnabled: (_req, _res, next) => next(),
      deviceApprovalRateLimit: (_req, _res, next) => next(),
      requireDeviceRequestProof,
    });
    approvalApp.post('/api/security/approvals/:id/decision', ...approvalDecisionMiddlewares,
      createApprovalDecisionHandler({
        deviceProofRequired: true,
        decide: decideSharedApproval,
        runWithExecutionLease: <T>(work: () => Promise<T>) => withSharedExecutionLease(() => work()),
      }));
    const approvalServer = approvalApp.listen(0, '127.0.0.1');
    try {
      await new Promise<void>((resolve, reject) => {
        approvalServer.once('listening', resolve);
        approvalServer.once('error', reject);
      });
      const approvalAddress = approvalServer.address();
      if (!approvalAddress || typeof approvalAddress === 'string') {
        throw new Error('Approval integration server did not bind a TCP port.');
      }
      const approvalUrl = `http://127.0.0.1:${approvalAddress.port}/api/security/approvals/${approval.id}/decision`;
      const signApprovalRequest = async (decision: 'approved' | 'rejected', nonce: string) => {
        const signedBody = Buffer.from(JSON.stringify({ decision }), 'utf8');
        const unsigned = {
          ownerUid: uid,
          deviceId: requestingDeviceId,
          method: 'POST',
          path: `/api/security/approvals/${approval.id}/decision`,
          bodySha256: await sha256Hex(signedBody, webcrypto as unknown as Crypto),
          timestamp: String(Date.now()),
          nonce,
        };
        const signatureBytes = await webcrypto.subtle.sign(
          { name: 'ECDSA', hash: 'SHA-256' }, signingPair.privateKey,
          canonicalDeviceRequest(unsigned),
        );
        const header = Buffer.from(JSON.stringify({
          ...unsigned, signature: Buffer.from(signatureBytes).toString('base64url'),
        })).toString('base64url');
        return approvalFetch(approvalUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-jerry-device-proof': header },
          body: signedBody,
        });
      };
      await pool.query(
        "UPDATE jerry_execution_control SET stopped=false,epoch=epoch+1,reason='approval HTTP fixture enabled',updated_by='test-fixture',updated_at=now() WHERE id=1",
      );
      const accepted = await signApprovalRequest(
        'approved', Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48),
      );
      assert.equal(accepted.status, 200,
        'A valid owner-bound signature and exact raw JSON body must reach the approval decision handler.');
      const decidedRow = await pool.query(
        'SELECT status FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
        [approval.id, uid],
      );
      assert.equal(decidedRow.rows[0]?.status, 'approved');

      // A proof replay is rejected before the approval handler can execute.
      const replayApproval = await createSharedApproval({
        action: 'high_impact_change', summary: 'Single-use signed approval replay test', ownerUid: uid,
      });
      const replayUrl = `http://127.0.0.1:${approvalAddress.port}/api/security/approvals/${replayApproval.id}/decision`;
      const replayBody = Buffer.from(JSON.stringify({ decision: 'approved' }), 'utf8');
      const replayUnsigned = {
        ownerUid: uid, deviceId: requestingDeviceId, method: 'POST',
        path: `/api/security/approvals/${replayApproval.id}/decision`,
        bodySha256: await sha256Hex(replayBody, webcrypto as unknown as Crypto),
        timestamp: String(Date.now()),
        nonce: Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48),
      };
      const replaySignature = await webcrypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' }, signingPair.privateKey,
        canonicalDeviceRequest(replayUnsigned),
      );
      const replayHeader = Buffer.from(JSON.stringify({
        ...replayUnsigned, signature: Buffer.from(replaySignature).toString('base64url'),
      })).toString('base64url');
      const firstReplayAttempt = await approvalFetch(replayUrl, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-jerry-device-proof': replayHeader }, body: replayBody,
      });
      const duplicateReplayAttempt = await approvalFetch(replayUrl, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-jerry-device-proof': replayHeader }, body: replayBody,
      });
      assert.deepEqual([firstReplayAttempt.status, duplicateReplayAttempt.status].sort(), [200, 409]);

      // A valid device proof for this owner cannot decide another owner's approval.
      foreignOwnerUid = `foreign-approval-owner-${randomUUID()}`;
      const foreignApproval = await createSharedApproval({
        action: 'high_impact_change', summary: 'Cross-owner decision must be denied', ownerUid: foreignOwnerUid,
      });
      const foreignBody = Buffer.from(JSON.stringify({ decision: 'approved' }), 'utf8');
      const foreignUnsigned = {
        ownerUid: uid, deviceId: requestingDeviceId, method: 'POST',
        path: `/api/security/approvals/${foreignApproval.id}/decision`,
        bodySha256: await sha256Hex(foreignBody, webcrypto as unknown as Crypto),
        timestamp: String(Date.now()),
        nonce: Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48),
      };
      const foreignSignature = await webcrypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' }, signingPair.privateKey,
        canonicalDeviceRequest(foreignUnsigned),
      );
      const foreignHeader = Buffer.from(JSON.stringify({
        ...foreignUnsigned, signature: Buffer.from(foreignSignature).toString('base64url'),
      })).toString('base64url');
      const foreignResponse = await approvalFetch(
        `http://127.0.0.1:${approvalAddress.port}/api/security/approvals/${foreignApproval.id}/decision`,
        { method: 'POST', headers: { 'content-type': 'application/json', 'x-jerry-device-proof': foreignHeader }, body: foreignBody },
      );
      assert.equal(foreignResponse.status, 409, 'An owner cannot decide an approval belonging to another owner.');
      const foreignRow = await pool.query(
        'SELECT status FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
        [foreignApproval.id, foreignOwnerUid],
      );
      assert.equal(foreignRow.rows[0]?.status, 'pending');

      // A proof claiming a different Firebase UID is rejected before key lookup.
      const identityBody = Buffer.from(JSON.stringify({ decision: 'approved' }), 'utf8');
      const identityUnsigned = {
        ownerUid: foreignOwnerUid, deviceId: requestingDeviceId, method: 'POST',
        path: `/api/security/approvals/${approval.id}/decision`,
        bodySha256: await sha256Hex(identityBody, webcrypto as unknown as Crypto),
        timestamp: String(Date.now()),
        nonce: Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48),
      };
      const identitySignature = await webcrypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' }, signingPair.privateKey,
        canonicalDeviceRequest(identityUnsigned),
      );
      const identityHeader = Buffer.from(JSON.stringify({
        ...identityUnsigned, signature: Buffer.from(identitySignature).toString('base64url'),
      })).toString('base64url');
      const identityResponse = await approvalFetch(approvalUrl, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-jerry-device-proof': identityHeader }, body: identityBody,
      });
      assert.equal(identityResponse.status, 401, 'The signed owner UID must match the verified Firebase identity.');

      const stopApproval = await createSharedApproval({
        action: 'high_impact_change', summary: 'STOP must block approval decision', ownerUid: uid,
      });
      const stopBody = Buffer.from(JSON.stringify({ decision: 'approved' }), 'utf8');
      const stopUnsigned = {
        ownerUid: uid, deviceId: requestingDeviceId, method: 'POST',
        path: `/api/security/approvals/${stopApproval.id}/decision`,
        bodySha256: await sha256Hex(stopBody, webcrypto as unknown as Crypto),
        timestamp: String(Date.now()),
        nonce: Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48),
      };
      const stopSignature = await webcrypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' }, signingPair.privateKey,
        canonicalDeviceRequest(stopUnsigned),
      );
      const stopHeader = Buffer.from(JSON.stringify({
        ...stopUnsigned, signature: Buffer.from(stopSignature).toString('base64url'),
      })).toString('base64url');
      await pool.query(
        "UPDATE jerry_execution_control SET stopped=true,epoch=epoch+1,reason='approval HTTP STOP fixture',updated_by='test-fixture',updated_at=now() WHERE id=1",
      );
      const blocked = await approvalFetch(
        `http://127.0.0.1:${approvalAddress.port}/api/security/approvals/${stopApproval.id}/decision`,
        { method: 'POST', headers: { 'content-type': 'application/json', 'x-jerry-device-proof': stopHeader }, body: stopBody },
      );
      assert.equal(blocked.status, 423, 'The shared STOP lease must block an otherwise valid signed approval.');
      const stopRow = await pool.query(
        'SELECT status FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
        [stopApproval.id, uid],
      );
      assert.equal(stopRow.rows[0]?.status, 'pending', 'STOP must leave the owner approval unresolved.');
    } finally {
      await pool.query(
        "UPDATE jerry_execution_control SET stopped=$1,epoch=epoch+1,reason='approval HTTP fixture restored',updated_by='test-fixture',updated_at=now() WHERE id=1",
        [originalStopped],
      ).catch(() => undefined);
      await new Promise<void>((resolve, reject) =>
        approvalServer.close((error) => error ? reject(error) : resolve()),
      );
      await pool.query('DELETE FROM jerry_security_approval_audit WHERE owner_uid=$1', [uid]).catch(() => undefined);
      await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1', [uid]).catch(() => undefined);
      if (foreignOwnerUid) {
        await pool.query('DELETE FROM jerry_security_approval_audit WHERE owner_uid=$1', [foreignOwnerUid]).catch(() => undefined);
        await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1', [foreignOwnerUid]).catch(() => undefined);
      }
    }

    const raceNonce = Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48);
    const [raceConsume, revoke] = await Promise.all([
      consumeDeviceRequestNonceForUser(uid, email, targetDeviceId, raceNonce, expiresAt),
      revokeOtherDeviceRegistrationForUser(uid, email, targetRegistrationId, requestingDeviceId),
    ]);
    assert.ok(revoke, 'The active target device should be revoked.');
    assert.ok(raceConsume === 'consumed' || raceConsume === 'inactive_device',
      'A request racing revocation may win before the revocation commit or be rejected after it.');
    assert.equal(
      await consumeDeviceRequestNonceForUser(uid, email, targetDeviceId, nonceAfterRevoke, expiresAt),
      'inactive_device',
      'Once revocation commits, later nonce consumption must fail closed.',
    );
    const targetRows = await pool.query(
      'SELECT status FROM device_registrations WHERE id=$1 AND user_id=$2',
      [targetRegistrationId, user.id],
    );
    assert.equal(targetRows.rows[0]?.status, 'revoked');

    // A disposable-database-only trigger forces a real SQL error inside the
    // nonce transaction. Its UUID-scoped name is always cleaned up below.
    const triggerFunctionSql =
      `CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN ` +
      `IF NEW.device_registration_id = ''${requesterRegistrationId}'' THEN ` +
      `RAISE EXCEPTION ''intentional device nonce integration failure''; ` +
      `END IF; RETURN NEW; END;'`;
    await pool.query(triggerFunctionSql);
    functionCreated = true;
    await pool.query(
      `CREATE TRIGGER ${triggerName} BEFORE INSERT ON device_request_nonces ` +
      `FOR EACH ROW EXECUTE FUNCTION ${functionName}()`,
    );
    triggerInstalled = true;

    const expiredNonce = Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48);
    await pool.query(
      'INSERT INTO device_request_nonces (device_registration_id,nonce,expires_at) VALUES ($1,$2,$3)',
      [requesterRegistrationId, expiredNonce, new Date(Date.now() - 60_000)],
    );
    const failingNonce = Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48);
    await assert.rejects(
      consumeDeviceRequestNonceForUser(uid, email, requestingDeviceId, failingNonce, expiresAt),
      /intentional device nonce integration failure/i,
    );
    const expiredAfterFailure = await pool.query(
      'SELECT id FROM device_request_nonces WHERE device_registration_id=$1 AND nonce=$2',
      [requesterRegistrationId, expiredNonce],
    );
    assert.equal(expiredAfterFailure.rowCount, 1,
      'Expired-row cleanup must roll back when nonce insertion fails in the same transaction.');

    await pool.query(`DROP TRIGGER ${triggerName} ON device_request_nonces`);
    triggerInstalled = false;
    await pool.query(`DROP FUNCTION ${functionName}()`);
    functionCreated = false;
    assert.equal(
      await consumeDeviceRequestNonceForUser(uid, email, requestingDeviceId, failingNonce, expiresAt),
      'consumed',
      'A transient database failure must not permanently consume the nonce.',
    );
  } finally {
    if (triggerInstalled) {
      await pool.query(`DROP TRIGGER IF EXISTS ${triggerName} ON device_request_nonces`).catch(() => undefined);
    }
    if (functionCreated) {
      await pool.query(`DROP FUNCTION IF EXISTS ${functionName}()`).catch(() => undefined);
    }
    const userRows = await pool.query('SELECT id FROM users WHERE uid=$1', [uid])
      .catch(() => ({ rows: [] as Array<{ id: number }> }));
    if (userRows.rows[0]) {
      await pool.query(
        'DELETE FROM device_request_nonces WHERE device_registration_id IN ($1,$2)',
        [requesterRegistrationId, targetRegistrationId],
      ).catch(() => undefined);
      await pool.query('DELETE FROM device_registrations WHERE user_id=$1', [userRows.rows[0].id]).catch(() => undefined);
      await pool.query('DELETE FROM users WHERE id=$1', [userRows.rows[0].id]).catch(() => undefined);
    }
    await pool.end();
  }
});
