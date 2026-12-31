import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { PostgresGscCustomerIdentityBindingStore } from './gscCustomerIdentityBindingStore.ts';

const secret = 'test-secret-that-is-at-least-thirty-two-bytes-long';
const email = 'buyer@example.com';
const digest = createHmac('sha256', secret).update(email).digest('hex');

function harness(options: {
  matches?: Array<{ customerId: string }>;
  existing?: Array<{ customerId: string; firebaseUid: string; verifiedEmailHmac: string; linkedAt: string }>;
  inserted?: Array<{ linkedAt: string }>;
  resolved?: Array<{ customerId: string }>;
} = {}) {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  const client = {
    async query(sql: string, values?: unknown[]) {
      calls.push({ sql, values });
      if (sql.includes('FROM jerry_gsc_customers')) return { rows: options.matches ?? [{ customerId: 'customer-1' }] };
      if (sql.includes('FROM jerry_gsc_customer_identity_bindings') && sql.includes('FOR UPDATE')) {
        return { rows: options.existing ?? [] };
      }
      if (sql.includes('INSERT INTO jerry_gsc_customer_identity_bindings')) {
        return { rows: options.inserted ?? [{ linkedAt: '2026-12-27T00:00:00.000Z' }] };
      }
      return { rows: [] };
    },
    release() { calls.push({ sql: 'RELEASE' }); },
  };
  const pool = {
    async connect() { return client; },
    async query(sql: string, values?: unknown[]) {
      calls.push({ sql, values });
      return { rows: options.resolved ?? [] };
    },
  };
  return { store: new PostgresGscCustomerIdentityBindingStore(pool as any, 'owner-1', secret), calls };
}

test('binds verified email HMAC to the unique owner-scoped customer', async () => {
  const x = harness();
  const result = await x.store.bindVerifiedIdentity('firebase-uid-1', email);
  assert.equal(result.customerId, 'customer-1');
  assert.equal(result.firebaseUid, 'firebase-uid-1');
  const lookup = x.calls.find(c => c.sql.includes('FROM jerry_gsc_customers'))!;
  assert.deepEqual(lookup.values, ['owner-1', digest]);
  assert.ok(x.calls.some(c => c.sql === 'COMMIT'));
});

test('rejects zero or multiple matching registered customer records', async () => {
  for (const matches of [[], [{ customerId: 'a' }, { customerId: 'b' }]]) {
    const x = harness({ matches });
    await assert.rejects(() => x.store.bindVerifiedIdentity('uid', email), /does not match exactly one/);
    assert.ok(x.calls.some(c => c.sql === 'ROLLBACK'));
  }
});

test('returns an idempotent replay only for the exact same immutable binding', async () => {
  const x = harness({ existing: [{
    customerId: 'customer-1', firebaseUid: 'firebase-uid-1',
    verifiedEmailHmac: digest, linkedAt: '2026-12-27T00:00:00.000Z',
  }] });
  const result = await x.store.bindVerifiedIdentity('firebase-uid-1', email);
  assert.equal(result.customerId, 'customer-1');
  assert.ok(x.calls.some(c => c.sql === 'COMMIT'));
  assert.ok(!x.calls.some(c => c.sql.includes('INSERT INTO jerry_gsc_customer_identity_bindings')));
});

test('rejects reassignment of a customer or a UID already bound elsewhere', async () => {
  const cases = [
    [{ customerId: 'customer-1', firebaseUid: 'other-uid', verifiedEmailHmac: digest, linkedAt: 'now' }],
    [{ customerId: 'other-customer', firebaseUid: 'firebase-uid-1', verifiedEmailHmac: digest, linkedAt: 'now' }],
  ];
  for (const existing of cases) {
    const x = harness({ existing });
    await assert.rejects(() => x.store.bindVerifiedIdentity('firebase-uid-1', email), /cannot be silently reassigned/);
  }
});

test('rejects invalid UID and email claims before opening a transaction', async () => {
  const x = harness();
  await assert.rejects(() => x.store.bindVerifiedIdentity('', email), /UID is invalid/);
  await assert.rejects(() => x.store.bindVerifiedIdentity('uid', 'not-an-email'), /email is invalid/);
  assert.equal(x.calls.length, 0);
});

test('resolves only within the configured owner scope', async () => {
  const x = harness({ resolved: [{ customerId: 'customer-1' }] });
  assert.equal(await x.store.resolveCustomerId('firebase-uid-1'), 'customer-1');
  assert.deepEqual(x.calls[0].values, ['owner-1', 'firebase-uid-1']);
});
