import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, webcrypto } from 'node:crypto';
import { createPool } from './index.ts';
import { getOrCreateUser } from './users.ts';
import {
  issueOwnerFirstDeviceRecoveryChallenge,
  completeOwnerFirstDeviceRecovery,
} from './ownerFirstDeviceRecoveryStore.ts';
import { generateOwnerFirstDeviceRecoveryCredential } from '../lib/ownerFirstDeviceRecoveryCredential.ts';
import type { DeviceRegistrationInput } from './deviceRegistrationStore.ts';

const enabled = process.env.JERRY_OWNER_RECOVERY_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';
const safeDatabase = Boolean(
  process.env.SQL_HOST && process.env.SQL_USER && databaseName && /test|tenant/i.test(databaseName),
);

test('PostgreSQL owner first-device recovery preserves STOP and enforces one-time bootstrap', {
  skip: !enabled ? 'Requires the disposable PostgreSQL CI database.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.equal(process.env.DATABASE_URL, undefined);
  assert.ok(safeDatabase, 'Requires SQL_HOST, SQL_USER and a disposable test/tenant database.');

  const pool = createPool();
  const stopBefore = await pool.query('SELECT stopped,epoch FROM jerry_execution_control WHERE id=1');
  assert.equal(stopBefore.rows[0]?.stopped, true);
  const stopEpoch = Number(stopBefore.rows[0]?.epoch);
  assert.ok(Number.isSafeInteger(stopEpoch) && stopEpoch >= 1);

  const suffix = randomUUID().replace(/-/g, '');
  const triggerName = `jerry_recovery_fail_${suffix.slice(0, 16)}`;
  const functionName = `jerry_recovery_fail_fn_${suffix.slice(0, 16)}`;
  let triggerInstalled = false;
  let functionCreated = false;

  async function fixture(label: string, state: 'valid' | 'expired' | 'revoked' = 'valid') {
    const uid = `recovery-test-${label}-${suffix}`;
    const email = `${uid}@example.invalid`;
    const user = await getOrCreateUser(uid, email);
    const generated = generateOwnerFirstDeviceRecoveryCredential();
    const credentialId = randomUUID();
    await pool.query(
      `INSERT INTO jerry_owner_recovery_credentials
       (id,user_id,algorithm,salt_base64url,verifier_base64url,expires_at,revoked_at)
       VALUES ($1,$2,'sha256-v1',$3,$4,$5,$6)`,
      [credentialId,user.id,generated.verifier.salt,generated.verifier.verifier,
       state === 'expired' ? new Date(Date.now()-60_000) : new Date(Date.now()+3_600_000),
       state === 'revoked' ? new Date() : null],
    );
    const exchange = await webcrypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
    const signing = await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const ex = await webcrypto.subtle.exportKey('jwk',exchange.publicKey);
    const sig = await webcrypto.subtle.exportKey('jwk',signing.publicKey);
    const device: DeviceRegistrationInput = {
      deviceId: `recovery_${label}_${suffix.slice(0,20)}`,
      deviceName: `Disposable test ${label}`,
      platform: 'android',
      exchangePublicKey: {kty:'EC',crv:'P-256',x:ex.x!,y:ex.y!},
      signingPublicKey: {kty:'EC',crv:'P-256',x:sig.x!,y:sig.y!},
    };
    return {uid,email,user,generated,credentialId,signing,device};
  }

  async function issue(f: Awaited<ReturnType<typeof fixture>>, label: string) {
    const result = await issueOwnerFirstDeviceRecoveryChallenge(
      f.uid,f.email,f.generated.recoveryCode,randomUUID(),f.device,
    );
    return result;
  }

  async function sign(
    f: Awaited<ReturnType<typeof fixture>>,
    challenge: Awaited<ReturnType<typeof issueOwnerFirstDeviceRecoveryChallenge>>['challenge'],
  ) {
    const bytes = Buffer.from([
      'jerry-owner-first-device-recovery-v1', f.uid, String(challenge.userId),
      challenge.credentialId, challenge.challengeId, challenge.requestId,
      challenge.deviceId, challenge.signingKeyThumbprint, challenge.exchangeKeyThumbprint,
      challenge.nonce, challenge.purpose, new Date(challenge.expiresAt).toISOString(),
    ].join('\\n'),'utf8');
    const signature = await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},f.signing.privateKey,bytes);
    return Buffer.from(signature).toString('base64url');
  }

  try {
    const invalid = await fixture('invalid');
    await assert.rejects(issueOwnerFirstDeviceRecoveryChallenge(
      invalid.uid,invalid.email,`${invalid.generated.recoveryCode.slice(0,-1)}A`,
      randomUUID(),invalid.device,
    ),/unavailable/i);

    const expired = await fixture('expired','expired');
    await assert.rejects(issueOwnerFirstDeviceRecoveryChallenge(
      expired.uid,expired.email,expired.generated.recoveryCode,randomUUID(),expired.device,
    ),/unavailable/i);

    const revoked = await fixture('revoked','revoked');
    await assert.rejects(issueOwnerFirstDeviceRecoveryChallenge(
      revoked.uid,revoked.email,revoked.generated.recoveryCode,randomUUID(),revoked.device,
    ),/unavailable/i);

    const rollback = await fixture('rollback');
    const rollbackChallenge = await issue(rollback,'rollback');
    assert.equal(await completeOwnerFirstDeviceRecovery(
      rollback.uid,rollback.email,rollbackChallenge.challengeId,Buffer.alloc(64,7).toString('base64url'),
    ),null,'Invalid signatures must not complete recovery.');

    const rollbackUserId = rollback.user.id;
    await pool.query(
      `CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN
       IF NEW.user_id = ${rollbackUserId} AND NEW.event_type = ''bootstrap_succeeded'' THEN
         RAISE EXCEPTION ''intentional owner recovery audit failure'';
       END IF;
       RETURN NEW;
       END;'`,
    );
    functionCreated = true;
    await pool.query(
      `CREATE TRIGGER ${triggerName} BEFORE INSERT ON jerry_owner_recovery_audit
       FOR EACH ROW EXECUTE FUNCTION ${functionName}()`,
    );
    triggerInstalled = true;

    const rollbackSignature = await sign(rollback,rollbackChallenge.challenge);
    await assert.rejects(completeOwnerFirstDeviceRecovery(
      rollback.uid,rollback.email,rollbackChallenge.challengeId,rollbackSignature,
    ),/intentional owner recovery audit failure/i);
    const rolledBack = await pool.query(
      `SELECT cr.consumed_at AS credential_consumed,c.consumed_at AS challenge_consumed,
        (SELECT count(*)::int FROM device_registrations WHERE user_id=$2) AS device_count
       FROM jerry_owner_recovery_credentials cr
       JOIN jerry_owner_recovery_challenges c ON c.credential_id=cr.id
       WHERE cr.id=$1 AND c.id=$3`,
      [rollback.credentialId,rollback.user.id,rollbackChallenge.challengeId],
    );
    assert.equal(rolledBack.rows[0]?.credential_consumed,null);
    assert.equal(rolledBack.rows[0]?.challenge_consumed,null);
    assert.equal(rolledBack.rows[0]?.device_count,0);

    await pool.query(`DROP TRIGGER ${triggerName} ON jerry_owner_recovery_audit`);
    triggerInstalled = false;
    await pool.query(`DROP FUNCTION ${functionName}()`);
    functionCreated = false;

    const completed = await completeOwnerFirstDeviceRecovery(
      rollback.uid,rollback.email,rollbackChallenge.challengeId,rollbackSignature,
    );
    assert.ok(completed);
    assert.equal(completed.deviceId,rollback.device.deviceId);
    assert.equal(await completeOwnerFirstDeviceRecovery(
      rollback.uid,rollback.email,rollbackChallenge.challengeId,rollbackSignature,
    ),null,'Consumed challenge replay must fail.');

    const concurrent = await fixture('concurrent');
    const concurrentChallenge = await issue(concurrent,'concurrent');
    const concurrentSignature = await sign(concurrent,concurrentChallenge.challenge);
    const attempts = await Promise.allSettled([
      completeOwnerFirstDeviceRecovery(concurrent.uid,concurrent.email,concurrentChallenge.challengeId,concurrentSignature),
      completeOwnerFirstDeviceRecovery(concurrent.uid,concurrent.email,concurrentChallenge.challengeId,concurrentSignature),
    ]);
    assert.equal(attempts.filter(x=>x.status==='fulfilled' && x.value!==null).length,1);
    assert.equal(attempts.filter(x=>x.status==='fulfilled' && x.value===null).length+
      attempts.filter(x=>x.status==='rejected').length,1);
    const count = await pool.query(
      'SELECT count(*)::int AS count FROM device_registrations WHERE user_id=$1',[concurrent.user.id],
    );
    assert.equal(count.rows[0]?.count,1,'Only one concurrent bootstrap may activate a device.');

    const stopAfter = await pool.query('SELECT stopped,epoch FROM jerry_execution_control WHERE id=1');
    assert.equal(stopAfter.rows[0]?.stopped,true);
    assert.equal(Number(stopAfter.rows[0]?.epoch),stopEpoch,
      'Recovery must not release STOP or alter its epoch.');
  } finally {
    if (triggerInstalled) await pool.query(
      `DROP TRIGGER IF EXISTS ${triggerName} ON jerry_owner_recovery_audit`,
    ).catch(()=>undefined);
    if (functionCreated) await pool.query(
      `DROP FUNCTION IF EXISTS ${functionName}()`,
    ).catch(()=>undefined);
    // Keep immutable audit/challenge history intact. All fixtures are scoped
    // to this disposable GitHub Actions database, destroyed after the job.
  }
});
