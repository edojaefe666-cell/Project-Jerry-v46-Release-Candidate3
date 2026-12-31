import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgresGscCommerceOrderRepository } from './gscCommerceOrderRepository.ts';

class FakePool {
  calls: Array<{ sql: string; values: unknown[] }> = [];
  customerRow = { id: 'customer-1', displayName: 'Acme Finance', countryCode: 'US', createdAt: '2026-12-20T00:00:00.000Z' };
  orderRow = { id: 'order-1', status: 'proposal_draft', amountMinorUnits: '2500', currency: 'USD', termsVersion: 'v1', createdAt: '2026-12-20T00:00:00.000Z' };
  priorOrder: Record<string, unknown>[] = [];
  async query<Row = Record<string, unknown>>(sql: string, values: unknown[] = []) {
    this.calls.push({ sql, values });
    return { rows: [] as Row[] };
  }
  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql: string, values: unknown[] = []) => {
        this.calls.push({ sql, values });
        if (sql.includes('INSERT INTO jerry_gsc_customers')) return { rows: [this.customerRow] as Row[] };
        if (sql.includes('FROM jerry_gsc_order_idempotency')) return { rows: this.priorOrder as Row[] };
        if (sql.includes('FROM jerry_gsc_commerce_offers')) return { rows: [{ amountMinorUnits: '2500', currency: 'USD', termsVersion: 'v1' }] as Row[] };
        if (sql.includes('SELECT 1 FROM jerry_gsc_customers')) return { rows: [{ '?column?': 1 }] as Row[] };
        if (sql.includes('INSERT INTO jerry_gsc_commerce_orders')) return { rows: [this.orderRow] as Row[] };
        return { rows: [] as Row[] };
      },
      release: () => undefined
    };
  }
}

test('customer creation HMAC-protects email and persists owner-scoped consent audit atomically', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const result = await repo.createCustomer({
    displayName: 'Acme Finance', email: 'BILLING@EXAMPLE.COM',
    countryCode: 'US', consentReference: 'consent-record-123'
  });
  assert.equal(result.id, 'customer-1');
  const insert = pool.calls.find(x => x.sql.includes('INSERT INTO jerry_gsc_customers'));
  assert.ok(insert);
  assert.equal(insert.values[0], 'owner-1');
  assert.equal(insert.values[3], '526705dcba16f4425ca08286e2fff65b16d176bd5d170ee754446abb7fabcd8c');
  assert.ok(!JSON.stringify(pool.calls).includes('BILLING@EXAMPLE.COM'));
  assert.ok(pool.calls.some(x => x.sql === 'BEGIN'));
  assert.ok(pool.calls.some(x => x.sql === 'COMMIT'));
});

test('customer validation rejects malformed email and country before database access', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repo.createCustomer({
    displayName: 'Customer', email: 'not-an-email', countryCode: 'US', consentReference: 'consent-1'
  }), /email is invalid/);
  await assert.rejects(() => repo.createCustomer({
    displayName: 'Customer', email: 'a@example.com', countryCode: 'usa', consentReference: 'consent-1'
  }), /ISO alpha-2/);
  assert.equal(pool.calls.length, 0);
});

test('draft order uses owner-approved offer, customer ownership and idempotency lock', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const order = await repo.createDraftOrder({
    customerId: 'customer-1', offerId: 'offer-1', idempotencyKey: 'request-key-0001'
  });
  assert.equal(order.id, 'order-1');
  assert.equal(order.status, 'proposal_draft');
  assert.ok(pool.calls.some(x => x.sql.includes('pg_advisory_xact_lock')));
  assert.ok(pool.calls.some(x => x.sql.includes("status='approved'")));
  assert.ok(pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_order_idempotency')));
  assert.ok(pool.calls.some(x => x.sql.includes("VALUES ($1,$2,$3,'created'")));
});

test('draft order returns existing result for a repeated idempotency key', async () => {
  const pool = new FakePool();
  pool.priorOrder = [{ ...pool.orderRow, requestSha256: '958005ee9fdc9e9ba689f414e8870b112b3b81d4514536a762972aa3063d9c3e' }];
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const order = await repo.createDraftOrder({
    customerId: 'customer-1', offerId: 'offer-1', idempotencyKey: 'request-key-0001'
  });
  assert.equal(order.id, 'order-1');
  assert.equal(pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_commerce_orders')), false);
});

test('repository rejects an invalid owner before any database call', () => {
  const pool = new FakePool();
  assert.throws(() => new PostgresGscCommerceOrderRepository(pool, '  ', 'test-customer-email-hmac-secret-key'), /owner UID is invalid/);
  assert.equal(pool.calls.length, 0);
});

test('draft order rejects reuse of an idempotency key with different order parameters', async () => {
  const pool = new FakePool();
  pool.priorOrder = [{ ...pool.orderRow, requestSha256: '0'.repeat(64) }];
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repo.createDraftOrder({
    customerId: 'customer-1', offerId: 'offer-1', idempotencyKey: 'request-key-0001'
  }), /different order request/);
  assert.equal(pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_commerce_orders')), false);
});
