import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const enabled = process.env.JERRY_SEO_VAULT_AUDIT_TEST_DATABASE === '1';

test('vault rotation audit events reject UPDATE and DELETE at the PostgreSQL boundary', {
  skip: !enabled ? 'Set JERRY_SEO_VAULT_AUDIT_TEST_DATABASE=1 for a disposable PostgreSQL database with Jerry migrations applied.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production',
    'Vault audit integration tests must never run in production.');
  assert.ok(/test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Vault audit integration tests require a disposable database name containing test/tenant.');

  const { createPool } = await import('./index.ts');
  const pool = createPool();
  const client = await pool.connect();
  const suffix = randomUUID();
  const ownerUid = `seo-vault-audit-${suffix}`;
  const email = `seo-vault-audit-${suffix}@example.invalid`;
  const rotationId = randomUUID();
  const eventId = randomUUID();

  try {
    await client.query('BEGIN');
    const owner = await client.query(
      'INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id',
      [ownerUid, email],
    );
    await client.query(
      `INSERT INTO seo_publishing_vault_rotations
        (rotation_id,user_id,owner_uid,from_key_version,to_key_version,status,expected_record_count)
       VALUES($1,$2,$3,1,2,'running',0)`,
      [rotationId, owner.rows[0].id, ownerUid],
    );
    await client.query(
      `INSERT INTO seo_publishing_vault_rotation_events
        (id,rotation_id,user_id,owner_uid,event_type,details)
       VALUES($1,$2,$3,$4,'rotation_started','{"fromKeyVersion":1,"toKeyVersion":2}'::jsonb)`,
      [eventId, rotationId, owner.rows[0].id, ownerUid],
    );

    await client.query('SAVEPOINT before_event_update');
    await assert.rejects(
      () => client.query(
        'UPDATE seo_publishing_vault_rotation_events SET details=$1::jsonb WHERE id=$2',
        ['{"tampered":true}', eventId],
      ),
      /append-only/,
    );
    await client.query('ROLLBACK TO SAVEPOINT before_event_update');

    await client.query('SAVEPOINT before_event_delete');
    await assert.rejects(
      () => client.query(
        'DELETE FROM seo_publishing_vault_rotation_events WHERE id=$1',
        [eventId],
      ),
      /append-only/,
    );
    await client.query('ROLLBACK TO SAVEPOINT before_event_delete');

    const persisted = await client.query(
      'SELECT details FROM seo_publishing_vault_rotation_events WHERE id=$1',
      [eventId],
    );
    assert.equal(persisted.rowCount, 1);
    assert.deepEqual(persisted.rows[0].details, { fromKeyVersion: 1, toKeyVersion: 2 });
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});
