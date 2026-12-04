import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

const enabled = process.env.JERRY_SEO_VAULT_RECOVERY_TEST_DATABASE === '1';

test('vault rotation recovery rolls back failed batches and serializes concurrent retries', {
  skip: !enabled ? 'Set JERRY_SEO_VAULT_RECOVERY_TEST_DATABASE=1 for an isolated disposable PostgreSQL database with Jerry migrations applied.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production',
    'Vault recovery integration tests must never run in production.');
  assert.ok(/test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Vault recovery integration tests require a disposable database name containing test/tenant.');

  const { createPool } = await import('./index.ts');
  const { PostgresSeoPublishingTokenVault } = await import('./postgresSeoPublishingTokenVault.ts');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `seo-vault-recovery-${suffix}`;
  const email = `seo-vault-recovery-${suffix}@example.invalid`;
  const oldKey = randomBytes(32);
  const newKey = randomBytes(32);
  const vault = new PostgresSeoPublishingTokenVault({
    activeVersion: 2,
    keys: new Map([[1, oldKey], [2, newKey]]),
  });

  try {
    await pool.query('INSERT INTO users(uid,email) VALUES($1,$2)', [ownerUid, email]);
    const references = await Promise.all([
      vault.put({
        ownerUid, platform: 'wordpress', connectionId: `conn_a_${suffix.replace(/-/g, '')}`,
      }, { accessToken: 'integration-secret-a' }),
      vault.put({
        ownerUid, platform: 'shopify', connectionId: `conn_b_${suffix.replace(/-/g, '')}`,
      }, { accessToken: 'integration-secret-b' }),
    ]);
    const rotationId = await vault.startRotation(ownerUid, 1);

    // Deliberately corrupt one envelope. The first batch must roll back both
    // its checkpoint and its recovery audit events when authenticated
    // decryption fails on that record.
    const corruptedReference = references[1];
    const original = await pool.query(
      'SELECT envelope FROM seo_publishing_token_vault_records WHERE reference=$1',
      [corruptedReference],
    );
    assert.equal(original.rowCount, 1);
    await pool.query(
      `UPDATE seo_publishing_token_vault_records
         SET envelope=jsonb_set(envelope,'{ciphertext}','"not-valid-ciphertext"'::jsonb)
       WHERE reference=$1`,
      [corruptedReference],
    );
    await pool.query(
      'UPDATE seo_publishing_vault_rotations SET updated_at=now()-interval \'3 minutes\' WHERE rotation_id=$1',
      [rotationId],
    );

    await assert.rejects(
      () => vault.processRotationBatch(ownerUid, rotationId, 25, {
        requiredIdleMs: 120_000, targetKeyVersion: 2,
      }),
    );
    const afterRollback = await pool.query(
      `SELECT status,processed_count,verified_count FROM seo_publishing_vault_rotations
        WHERE rotation_id=$1`,
      [rotationId],
    );
    assert.equal(afterRollback.rows[0].status, 'running');
    assert.equal(afterRollback.rows[0].processed_count, 0);
    assert.equal(afterRollback.rows[0].verified_count, 0);
    const recoveryEventsAfterRollback = await pool.query(
      `SELECT event_type FROM seo_publishing_vault_rotation_events
        WHERE rotation_id=$1 AND event_type IN ('retry_authorized','rotation_resumed')`,
      [rotationId],
    );
    assert.equal(recoveryEventsAfterRollback.rowCount, 0,
      'Failed batch must roll back its recovery authorization events.');

    await pool.query(
      'UPDATE seo_publishing_token_vault_records SET envelope=$1::jsonb WHERE reference=$2',
      [JSON.stringify(original.rows[0].envelope), corruptedReference],
    );
    await pool.query(
      'UPDATE seo_publishing_vault_rotations SET updated_at=now()-interval \'3 minutes\' WHERE rotation_id=$1',
      [rotationId],
    );

    const attempts = await Promise.allSettled([
      vault.processRotationBatch(ownerUid, rotationId, 25, {
        requiredIdleMs: 120_000, targetKeyVersion: 2,
      }),
      vault.processRotationBatch(ownerUid, rotationId, 25, {
        requiredIdleMs: 120_000, targetKeyVersion: 2,
      }),
    ]);
    assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1,
      'Only one concurrent recovery attempt may commit.');
    assert.equal(attempts.filter(result => result.status === 'rejected').length, 1,
      'The competing recovery must fail after observing the committed checkpoint.');

    const finalRotation = await pool.query(
      `SELECT status,processed_count,verified_count,expected_record_count
         FROM seo_publishing_vault_rotations WHERE rotation_id=$1`,
      [rotationId],
    );
    assert.equal(finalRotation.rows[0].status, 'completed');
    assert.equal(finalRotation.rows[0].processed_count, 2);
    assert.equal(finalRotation.rows[0].verified_count, 2);
    assert.equal(finalRotation.rows[0].expected_record_count, 2);

    const events = await pool.query(
      `SELECT event_type FROM seo_publishing_vault_rotation_events
        WHERE rotation_id=$1 ORDER BY created_at,id`,
      [rotationId],
    );
    assert.equal(events.rows.filter(row => row.event_type === 'retry_authorized').length, 1);
    assert.equal(events.rows.filter(row => row.event_type === 'rotation_resumed').length, 1);
    assert.equal(events.rows.filter(row => row.event_type === 'rotation_completed').length, 1);
  } finally {
    // This test intentionally leaves append-only audit evidence and its
    // referenced owner/rotation fixtures intact. Run only in a disposable DB.
    await pool.end();
  }
});
