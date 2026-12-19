import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { createPool, db } from './index.ts';
import { users, deviceRegistrations, deviceMemoryKeyEnvelopes, deviceHttpRequestChallenges } from './schema.ts';
import { getOrCreateUser } from './users.ts';
import { withConsumedDeviceHttpRequestChallenge } from './deviceHttpRequestChallengeStore.ts';
import { revokeDeviceRegistrationInTransaction } from './deviceRevocationTransaction.ts';

const enabled = process.env.JERRY_DEVICE_REVOCATION_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';
const configured = Boolean(process.env.SQL_HOST && process.env.SQL_USER && databaseName && /test|tenant/i.test(databaseName));

test('PostgreSQL revocation rolls back device, key, audit and challenge when audit insertion fails', {
  skip: !enabled ? 'Set JERRY_DEVICE_REVOCATION_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production', 'Revocation integration tests must never run in production.');
  assert.ok(configured, 'A disposable test database connection is required.');
  const pool = createPool();
  const suffix = randomUUID().replace(/-/g, '');
  const uid = `device-revoke-test-${suffix}`;
  const email = `device-revoke-${suffix}@example.invalid`;
  const targetId = `target-${suffix}`, authorizerId = `authorizer-${suffix}`;
  const targetDeviceId = `target-device-${suffix}`, authorizerDeviceId = `authorizer-device-${suffix}`;
  const challengeId = randomUUID();
  const signingKey = { kty: 'EC' as const, crv: 'P-256' as const, x: 'A'.repeat(43), y: 'B'.repeat(43) };
  const triggerName = `revoke_audit_fail_${suffix}`, functionName = `revoke_audit_fail_fn_${suffix}`;
  let userId: number | undefined, triggerCreated = false, functionCreated = false;
  try {
    const user = await getOrCreateUser(uid, email);
    userId = user.id;
    await db.insert(deviceRegistrations).values([
      { id: targetId, userId, deviceId: targetDeviceId, deviceName: 'Revocation target', platform: 'android',
        exchangePublicKey: signingKey, signingPublicKey: signingKey, status: 'active', approvedAt: new Date() },
      { id: authorizerId, userId, deviceId: authorizerDeviceId, deviceName: 'Authorizing device', platform: 'android',
        exchangePublicKey: signingKey, signingPublicKey: signingKey, status: 'active', approvedAt: new Date() },
    ]);
    await db.insert(deviceMemoryKeyEnvelopes).values({
      id: `envelope-${suffix}`, userId, deviceRegistrationId: targetId, createdByDeviceRegistrationId: authorizerId,
      keyVersion: 1, envelopeVersion: 1, algorithm: 'ECDH-P256-HKDF-SHA256-AES-256-GCM',
      ephemeralPublicKey: signingKey, salt: 'C'.repeat(43), iv: 'D'.repeat(16), ciphertext: 'E'.repeat(64), status: 'active',
    });
    await db.insert(deviceHttpRequestChallenges).values({
      id: challengeId, userId, deviceRegistrationId: authorizerId, nonce: randomBytes(32).toString('base64url'),
      method: 'POST', path: `/api/devices/${targetId}/revoke`, bodySha256: randomBytes(32).toString('base64url'),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await pool.query(`CREATE FUNCTION public."${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected disposable test audit failure' USING ERRCODE = 'P0001'; END;
      $$`);
    functionCreated = true;
    await pool.query(`CREATE TRIGGER "${triggerName}" BEFORE INSERT ON public.jerry_security_audit
      FOR EACH ROW WHEN (NEW.owner_uid = '${uid}') EXECUTE FUNCTION public."${functionName}"()`);
    triggerCreated = true;

    await assert.rejects(withConsumedDeviceHttpRequestChallenge(uid, email, challengeId, signingKey, async (tx) => {
      const [owner] = await tx.select({ id: users.id }).from(users)
        .where(eq(users.uid, uid)).limit(1).for('update');
      assert.ok(owner);
      return revokeDeviceRegistrationInTransaction(tx, {
        ownerUid: uid, ownerId: owner.id, targetRegistrationId: targetId, authorizingDeviceId: authorizerDeviceId,
      });
    }, true), (error: unknown) => {
      const cause = error instanceof Error ? (error as Error & { cause?: unknown }).cause : undefined;
      return cause instanceof Error && cause.message.includes('injected disposable test audit failure');
    });

    const [target] = await db.select({ status: deviceRegistrations.status }).from(deviceRegistrations)
      .where(eq(deviceRegistrations.id, targetId));
    const [envelope] = await db.select({ status: deviceMemoryKeyEnvelopes.status }).from(deviceMemoryKeyEnvelopes)
      .where(eq(deviceMemoryKeyEnvelopes.id, `envelope-${suffix}`));
    const [challenge] = await db.select({ consumedAt: deviceHttpRequestChallenges.consumedAt })
      .from(deviceHttpRequestChallenges).where(eq(deviceHttpRequestChallenges.id, challengeId));
    const audit = await pool.query('SELECT count(*)::int AS count FROM jerry_security_audit WHERE owner_uid = $1', [uid]);
    assert.equal(target?.status, 'active', 'Target device must remain active after rollback.');
    assert.equal(envelope?.status, 'active', 'Target key envelope must remain active after rollback.');
    assert.equal(challenge?.consumedAt, null, 'Signed challenge must remain unconsumed after rollback.');
    assert.equal(audit.rows[0]?.count, 0, 'No revocation audit entry may commit.');
  } finally {
    if (triggerCreated) await pool.query(`DROP TRIGGER IF EXISTS "${triggerName}" ON public.jerry_security_audit`);
    if (functionCreated) await pool.query(`DROP FUNCTION IF EXISTS public."${functionName}"()`);
    if (userId !== undefined) {
      await db.delete(deviceHttpRequestChallenges).where(eq(deviceHttpRequestChallenges.userId, userId));
      await db.delete(deviceMemoryKeyEnvelopes).where(eq(deviceMemoryKeyEnvelopes.userId, userId));
      await db.delete(deviceRegistrations).where(eq(deviceRegistrations.userId, userId));
      await db.delete(users).where(eq(users.id, userId));
    }
  }
});


test('PostgreSQL signed device challenge consumption commits once and rejects replay and cross-owner use', {
  skip: !enabled ? 'Set JERRY_DEVICE_REVOCATION_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production', 'Challenge integration tests must never run in production.');
  assert.ok(configured, 'A disposable test database connection is required.');
  const pool = createPool();
  const suffix = randomUUID().replace(/-/g, '');
  const uid = `device-challenge-test-${suffix}`;
  const email = `device-challenge-${suffix}@example.invalid`;
  const otherUid = `device-challenge-other-${suffix}`;
  const otherEmail = `device-challenge-other-${suffix}@example.invalid`;
  const deviceId = `device-${suffix}`;
  const challengeId = randomUUID();
  const signingKey = { kty: 'EC' as const, crv: 'P-256' as const, x: 'A'.repeat(43), y: 'B'.repeat(43) };
  let userId: number | undefined;
  let otherUserId: number | undefined;
  let operationCalls = 0;
  try {
    const user = await getOrCreateUser(uid, email);
    userId = user.id;
    const otherUser = await getOrCreateUser(otherUid, otherEmail);
    otherUserId = otherUser.id;
    await db.insert(deviceRegistrations).values({
      id: `registration-${suffix}`, userId, deviceId, deviceName: 'Challenge integration device',
      platform: 'android', exchangePublicKey: signingKey, signingPublicKey: signingKey,
      status: 'active', approvedAt: new Date(),
    });
    await db.insert(deviceHttpRequestChallenges).values({
      id: challengeId, userId, deviceRegistrationId: `registration-${suffix}`,
      nonce: randomBytes(32).toString('base64url'), method: 'POST',
      path: '/api/memory/encrypted', bodySha256: randomBytes(32).toString('base64url'),
      expiresAt: new Date(Date.now() + 60_000),
    });

    const first = await withConsumedDeviceHttpRequestChallenge(
      uid, email, challengeId, signingKey,
      async () => { operationCalls += 1; return { committed: true }; },
    );
    assert.deepEqual(first, { committed: true });
    assert.equal(operationCalls, 1);

    const replay = await withConsumedDeviceHttpRequestChallenge(
      uid, email, challengeId, signingKey,
      async () => { operationCalls += 1; return { committed: false }; },
    );
    assert.equal(replay, null, 'A consumed challenge must not authorize a second operation.');
    assert.equal(operationCalls, 1, 'The protected operation must execute exactly once.');

    const crossOwner = await withConsumedDeviceHttpRequestChallenge(
      otherUid, otherEmail, challengeId, signingKey,
      async () => { operationCalls += 1; return { committed: false }; },
    );
    assert.equal(crossOwner, null, 'A different owner must not consume or use another owner challenge.');
    assert.equal(operationCalls, 1);

    const [stored] = await db.select({ consumedAt: deviceHttpRequestChallenges.consumedAt })
      .from(deviceHttpRequestChallenges).where(eq(deviceHttpRequestChallenges.id, challengeId));
    assert.ok(stored?.consumedAt instanceof Date, 'Successful execution must commit challenge consumption.');
  } finally {
    if (userId !== undefined) {
      await db.delete(deviceHttpRequestChallenges).where(eq(deviceHttpRequestChallenges.userId, userId));
      await db.delete(deviceRegistrations).where(eq(deviceRegistrations.userId, userId));
      await db.delete(users).where(eq(users.id, userId));
    }
    if (otherUserId !== undefined) {
      await db.delete(users).where(eq(users.id, otherUserId));
    }
    await pool.end();
  }
});
