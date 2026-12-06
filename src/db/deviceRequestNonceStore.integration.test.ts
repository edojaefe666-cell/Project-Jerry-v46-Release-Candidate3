import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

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
    await pool.query(
      `INSERT INTO device_registrations
       (id,user_id,device_id,device_name,platform,exchange_public_key,signing_public_key,status,approved_at)
       VALUES
       ($1,$2,$3,'Integration requester','android',$4::jsonb,$4::jsonb,'active',now()),
       ($5,$2,$6,'Integration target','android',$4::jsonb,$4::jsonb,'active',now())`,
      [requesterRegistrationId, user.id, requestingDeviceId,
       JSON.stringify({ kty:'EC',crv:'P-256',x:'A'.repeat(43),y:'B'.repeat(43) }),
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
    ].join("\\n");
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
