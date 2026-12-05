import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const optedIn = process.env.JERRY_JOURNAL_TEST_DATABASE === '1';
const dbName = process.env.SQL_DB_NAME ?? '';

test('PostgreSQL reconciliation lease is single-owner, expiring and owner-safe', {
  skip: !optedIn ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(dbName),
    'Reconciliation lease integration requires a disposable PostgreSQL database name containing test/tenant.');

  const { createPool } = await import('./index.ts');
  const { acquireConfiguredBitcoinReconciliationLease } = await import('./reconciliationLease.ts');
  const pool = createPool();
  const ownerUid = `reconciliation-lease-${randomUUID()}`;
  const leaseKey = `bitcoin-reconciliation:${ownerUid}`;
  const env = { JERRY_OWNER_UID: ownerUid };

  try {
    const table = await pool.query("SELECT to_regclass('public.reconciliation_leases') AS table_name");
    assert.ok(table.rows[0]?.table_name, 'Migration 0018 must create reconciliation_leases before this integration test.');

    const [first, competing] = await Promise.all([
      acquireConfiguredBitcoinReconciliationLease('instance-A', 60, pool, env),
      acquireConfiguredBitcoinReconciliationLease('instance-B', 60, pool, env),
    ]);
    assert.equal([first, competing].filter(Boolean).length, 1,
      'Concurrent instances must have exactly one winner.');

    const winner = first ?? competing;
    assert.ok(winner, 'One instance must acquire the lease.');
    const loserId = first ? 'instance-B' : 'instance-A';
    assert.equal(await winner.renew(), true, 'The current owner must renew its live lease.');

    await pool.query(
      "UPDATE reconciliation_leases SET expires_at=now()-interval '1 second' WHERE lease_key=$1",
      [leaseKey],
    );
    const takeover = await acquireConfiguredBitcoinReconciliationLease(loserId, 60, pool, env);
    assert.ok(takeover, 'A different instance may take over only after expiry.');
    assert.equal(await winner.renew(), false, 'The old owner cannot renew after takeover.');
    assert.equal(await winner.release(), false, 'The old owner cannot delete the new owner lease.');
    assert.equal(await takeover.release(), true, 'The current owner can release its lease.');
    assert.equal(await takeover.release(), false, 'Release is idempotent.');
  } finally {
    await pool.query('DELETE FROM reconciliation_leases WHERE lease_key=$1', [leaseKey]);
  }
});
