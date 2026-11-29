import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';

const enabled = process.env.JERRY_PHONE_TEST_DATABASE === '1';
const disposable = /test|tenant/i.test(process.env.SQL_DB_NAME ?? '');

test('Jerry incoming-call acceptance grants are owner-bound, immutable and consumed at most once', {
  skip: !enabled
    ? 'Set JERRY_PHONE_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Phone acceptance integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production',
    'Phone acceptance integration tests must never run in production.');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_DB_NAME);
  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `phone-acceptance-owner-${suffix}`;
  const userIdResult = await pool.query(
    'INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id',
    [ownerUid, `phone-acceptance-${suffix}@example.invalid`],
  );
  const userId = userIdResult.rows[0].id as number;
  const deviceId = randomUUID();
  const deviceRegistrationId = randomUUID();
  const configId = randomUUID();
  const callId = randomUUID();
  const presenceId = randomUUID();
  const grantId = randomUUID();
  const providerCallSid = `CA${randomUUID().replaceAll('-', '')}`;
  const rawPermit = Buffer.from(randomUUID() + randomUUID()).toString('base64url');
  const { createHash } = await import('node:crypto');
  const permitHash = createHash('sha256').update(rawPermit, 'utf8').digest('hex');

  try {
    await pool.query(
      `INSERT INTO device_registrations
       (id,user_id,device_id,device_name,platform,exchange_public_key,status,approved_at)
       VALUES($1,$2,$3,'Jerry phone acceptance test','android',
        $4::jsonb,'active',now())`,
      [deviceRegistrationId, userId, deviceId, JSON.stringify({
        kty: 'EC', crv: 'P-256', x: 'A'.repeat(43), y: 'B'.repeat(43),
      })],
    );
    await pool.query(
      `INSERT INTO jerry_phone_service_configs
       (id,user_id,provider,status,number_type,phone_number_e164,provider_number_sid,
        voice_enabled,sms_enabled,voicemail_enabled,activation_approval_id,
        activation_approved_at,activated_at)
       VALUES($1,$2,'twilio','active','uk_mobile','+447700900123',$3,
        true,true,true,$4,now(),now())`,
      [configId, userId, `PN${randomUUID().replaceAll('-', '')}`, `test-approval-${suffix}`],
    );
    await pool.query(
      `INSERT INTO jerry_phone_calls
       (id,user_id,phone_config_id,provider_call_sid,direction,from_number_ciphertext,
        to_number_ciphertext,call_status,started_at)
       VALUES($1,$2,$3,$4,'inbound','test-encrypted-from','test-encrypted-to','ringing',now())`,
      [callId, userId, configId, providerCallSid],
    );
    await pool.query(
      `INSERT INTO jerry_phone_device_presence
       (id,user_id,device_registration_id,connection_state,last_heartbeat_at)
       VALUES($1,$2,$3,'online',now())`,
      [presenceId, userId, deviceRegistrationId],
    );
    await pool.query(
      `INSERT INTO jerry_phone_call_acceptance_grants
       (id,user_id,phone_config_id,phone_call_id,provider_call_sid,
        device_registration_id,permit_sha256,expires_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '30 seconds')`,
      [grantId, userId, configId, callId, providerCallSid, deviceRegistrationId, permitHash],
    );

    const stored = await pool.query(
      'SELECT permit_sha256,consumed_at FROM jerry_phone_call_acceptance_grants WHERE id=$1',
      [grantId],
    );
    assert.equal(stored.rows[0].permit_sha256, permitHash);
    assert.notEqual(stored.rows[0].permit_sha256, rawPermit,
      'Only the SHA-256 digest, never the bearer permit, may be persisted.');
    assert.equal(stored.rows[0].consumed_at, null);

    const consume = () => pool.query(
      `UPDATE jerry_phone_call_acceptance_grants
       SET consumed_at=now()
       WHERE id=$1 AND user_id=$2 AND phone_call_id=$3
         AND device_registration_id=$4 AND provider_call_sid=$5
         AND permit_sha256=$6 AND expires_at>now() AND consumed_at IS NULL
       RETURNING id`,
      [grantId, userId, callId, deviceRegistrationId, providerCallSid, permitHash],
    );
    const attempts = await Promise.all([consume(), consume()]);
    assert.equal(attempts.reduce((count, result) => count + (result.rowCount ?? 0), 0), 1,
      'Concurrent consumers must have exactly one winner.');

    await assert.rejects(
      pool.query(
        'UPDATE jerry_phone_call_acceptance_grants SET consumed_at=NULL WHERE id=$1',
        [grantId],
      ),
      /immutable except for one-time consumption/i,
      'A consumed permit must never be reset for replay.',
    );
    await assert.rejects(
      pool.query(
        'UPDATE jerry_phone_call_acceptance_grants SET device_registration_id=$2 WHERE id=$1',
        [grantId, randomUUID()],
      ),
      /immutable except for one-time consumption/i,
      'The owner, device, call and permit binding must be immutable.',
    );
    await assert.rejects(
      pool.query(
        'INSERT INTO jerry_phone_call_acceptance_grants
         (id,user_id,phone_config_id,phone_call_id,provider_call_sid,
          device_registration_id,permit_sha256,expires_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval \'30 seconds\')',
        [randomUUID(), userId, configId, callId, providerCallSid,
          deviceRegistrationId, createHash('sha256').update(randomUUID()).digest('hex')],
      ),
      /duplicate key|unique constraint/i,
      'A provider call SID must not receive a second grant after consumption.',
    );
  } finally {
    await pool.query('DELETE FROM jerry_phone_call_acceptance_grants WHERE id=$1', [grantId]);
    await pool.query('DELETE FROM jerry_phone_device_presence WHERE id=$1', [presenceId]);
    await pool.query('DELETE FROM jerry_phone_calls WHERE id=$1', [callId]);
    await pool.query('DELETE FROM jerry_phone_service_configs WHERE id=$1', [configId]);
    await pool.query('DELETE FROM device_registrations WHERE id=$1', [deviceRegistrationId]);
    await pool.query('DELETE FROM users WHERE id=$1', [userId]);
    await pool.end();
  }
});
