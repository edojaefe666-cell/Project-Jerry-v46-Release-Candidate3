import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acquireConfiguredBitcoinReconciliationLease,
  getConfiguredBitcoinReconciliationOwnerUid,
} from './reconciliationLease.ts';

class FakeQueryable {
  calls: Array<{ sql: string; values?: unknown[] }> = [];
  acquireRows = 1;
  renewRows = 1;
  releaseRows = 1;
  async query(sql: string, values?: unknown[]) {
    this.calls.push({ sql, values });
    const rowCount = sql.startsWith('INSERT') ? this.acquireRows
      : sql.startsWith('UPDATE') ? this.renewRows : this.releaseRows;
    return { rowCount, rows: rowCount ? [{ lease_key: values?.[0] }] : [] };
  }
}

test('missing owner configuration disables scheduled reconciliation', async () => {
  assert.equal(getConfiguredBitcoinReconciliationOwnerUid({}), undefined);
  const result = await acquireConfiguredBitcoinReconciliationLease('instance-1', 120, new FakeQueryable(), {});
  assert.equal(result, undefined);
});

test('configured owner is trimmed and never enumerated from database users', () => {
  assert.equal(getConfiguredBitcoinReconciliationOwnerUid({ JERRY_OWNER_UID: ' owner-1 ' }), 'owner-1');
});

test('acquires a lease scoped to the configured owner with database-time expiry', async () => {
  const fake = new FakeQueryable();
  const lease = await acquireConfiguredBitcoinReconciliationLease('instance-A', 120, fake, { JERRY_OWNER_UID: ' owner-1 ' });
  assert.ok(lease);
  assert.equal(lease.leaseKey, 'bitcoin-reconciliation:owner-1');
  assert.match(fake.calls[0].sql, /ON CONFLICT \(lease_key\) DO UPDATE/);
  assert.match(fake.calls[0].sql, /expires_at <= now\(\)/);
  assert.deepEqual(fake.calls[0].values, ['bitcoin-reconciliation:owner-1', 'instance-A', 120]);
});

test('a second instance cannot acquire an unexpired lease', async () => {
  const fake = new FakeQueryable();
  fake.acquireRows = 0;
  const lease = await acquireConfiguredBitcoinReconciliationLease('instance-B', 120, fake, { JERRY_OWNER_UID: 'owner-1' });
  assert.equal(lease, undefined);
});

test('renews only while this instance still owns a live lease', async () => {
  const fake = new FakeQueryable();
  const lease = await acquireConfiguredBitcoinReconciliationLease('instance-A', 120, fake, { JERRY_OWNER_UID: 'owner-1' });
  assert.ok(lease);
  assert.equal(await lease.renew(), true);
  fake.renewRows = 0;
  assert.equal(await lease.renew(), false);
  assert.equal(await lease.renew(), false);
});

test('release is owner-scoped and idempotent', async () => {
  const fake = new FakeQueryable();
  const lease = await acquireConfiguredBitcoinReconciliationLease('instance-A', 120, fake);
  assert.ok(lease);
  assert.equal(await lease.release(), true);
  assert.equal(await lease.release(), false);
  assert.match(fake.calls.at(-1)?.sql ?? '', /WHERE lease_key = \$1 AND owner = \$2/);
});

test('rejects unsafe lease durations', async () => {
  await assert.rejects(
    acquireConfiguredBitcoinReconciliationLease('instance-A', 5, new FakeQueryable(), { JERRY_OWNER_UID: 'owner-1' }),
    /TTL must be between 30 and 3600/,
  );
});
