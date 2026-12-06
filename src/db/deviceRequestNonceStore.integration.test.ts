import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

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

    // Install a narrowly scoped failing trigger on this disposable DB to force
    // an actual PostgreSQL statement error inside the nonce transaction.
    // The trigger is always removed in finally; no application schema is changed.
    await pool.query(`
      CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $jerry$
      BEGIN
        IF NEW.device_registration_id = '${requesterRegistrationId}' THEN
          RAISE EXCEPTION 'intentional device nonce integration failure';
        END IF;
        RETURN NEW;
      END;
      $jerryimport test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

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

    // Install a narrowly scoped failing trigger on this disposable DB to force
    // an actual PostgreSQL statement error inside the nonce transaction.
    // The trigger is always removed in finally; no application schema is changed.
    await pool.query(`
      CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $jerry$
      BEGIN
        IF NEW.device_registration_id = '${requesterRegistrationId}' THEN
          RAISE EXCEPTION 'intentional device nonce integration failure';
        END IF;
        RETURN NEW;
      END;
);
    functionCreated = true;
    await pool.query(`
      CREATE TRIGGER ${triggerName}
      BEFORE INSERT ON device_request_nonces
      FOR EACH ROW EXECUTE FUNCTION ${functionName}()`);
    triggerInstalled = true;

    const expiredNonce = Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48);
    await pool.query(
      'INSERT INTO device_request_nonces (device_registration_id,nonce,expires_at) VALUES ($1,$2,$3)',
      [requesterRegistrationId, expiredNonce, new Date(Date.now() - 60_000)],
    );
    const failingNonce = Buffer.from(randomUUID() + randomUUID()).toString('base64url').slice(0, 48);
    await assert.rejects(
      consumeDeviceRequestNonceForUser(uid, email, requestingDeviceId, failingNonce, expiresAt),
      /Database operation failed|device nonce integration failure/i,
    );
    const expiredAfterFailure = await pool.query(
      'SELECT id FROM device_request_nonces WHERE device_registration_id=$1 AND nonce=$2',
      [requesterRegistrationId, expiredNonce],
    );
    assert.equal(expiredAfterFailure.rowCount, 1,
      'Expired-row cleanup must roll back when nonce insertion fails in the same transaction.');

    await pool.query(`DROP TRIGGER ${triggerName} ON device_request_nonces`);
    await pool.query(`DROP FUNCTION ${functionName}()`);
    triggerInstalled = false;
    functionCreated = false;
    assert.equal(
      await consumeDeviceRequestNonceForUser(uid, email, requestingDeviceId, failingNonce, expiresAt),
      'consumed',
      'A transient database failure must not permanently consume the nonce.',
    );
  } finally {
    if (triggerInstalled) {
      await pool.query(`DROP TRIGGER IF EXISTS ${triggerName} ON device_request_nonces`).catch(() => undefined);
      await pool.query(`DROP FUNCTION IF EXISTS ${functionName}()`).catch(() => undefined);
      functionCreated = false;
    }
    if (functionCreated) await pool.query(`DROP FUNCTION IF EXISTS ${functionName}()`).catch(() => undefined);
    const userRows = await pool.query('SELECT id FROM users WHERE uid=$1', [uid]).catch(() => ({ rows: [] as Array<{id:number}> }));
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
