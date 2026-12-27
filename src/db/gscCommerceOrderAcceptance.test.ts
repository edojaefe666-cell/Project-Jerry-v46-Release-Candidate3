import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgresGscCommerceOrderRepository } from './gscCommerceOrderRepository.ts';

class AcceptancePool {
  calls: Array<{ sql: string; values: unknown[] }> = [];
  status = 'delivered';
  boundUid = 'firebase-customer-1';
  prior: Record<string, unknown> | null = null;
  failOnAcceptanceInsert = false;
  noDelivery = false;
  async query<Row = Record<string, unknown>>(sql: string, values: unknown[] = []) {
    this.calls.push({ sql, values });
    return { rows: [] as Row[] };
  }
  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql: string, values: unknown[] = []) => {
        this.calls.push({ sql, values });
        if (sql.includes('JOIN jerry_gsc_customer_identity_bindings')) {
          return { rows: values[2] === this.boundUid ? [{ status: this.status, customerId: 'customer-1' }] as Row[] : [] as Row[] };
        }
        if (sql.includes('FROM jerry_gsc_order_delivery_artifacts')) {
          return { rows: this.noDelivery ? [] as Row[] : [{ deliveryId: 'delivery-1', artifactId: 'artifact-1', artifactVersion: 1,
            artifactSha256: 'a'.repeat(64), deliveredAt: '2026-12-28T10:00:00.000Z' }] as Row[] };
        }
        if (sql.includes('FROM jerry_gsc_order_delivery_acceptances')) {
          return { rows: this.prior ? [this.prior] as Row[] : [] as Row[] };
        }
        if (sql.startsWith('UPDATE jerry_gsc_commerce_orders')) {
          this.status = 'accepted';
          return { rows: [{ id: 'order-1' }] as Row[] };
        }
        if (sql.includes('INSERT INTO jerry_gsc_order_delivery_acceptances')) {
          if (this.failOnAcceptanceInsert) throw new Error('simulated evidence insert failure');
          return { rows: [{ acceptedAt: '2026-12-28T10:01:00.000Z' }] as Row[] };
        }
        return { rows: [] as Row[] };
      },
      release: () => undefined,
    };
  }
}

const makeRepository = (pool: AcceptancePool) =>
  new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');

test('customer acceptance locks the bound order and atomically records accepted state, event and exact artifact evidence', async () => {
  const pool = new AcceptancePool();
  const result = await makeRepository(pool).acceptCustomerDelivery('order-1', 'firebase-customer-1', 'accept-key-0001');
  assert.equal(result.status, 'accepted');
  assert.equal(result.replayed, false);
  assert.equal(result.deliveryId, 'delivery-1');
  assert.equal(result.artifactSha256, 'a'.repeat(64));
  assert.ok(pool.calls.some(x => x.sql.includes('FOR UPDATE OF o')));
  assert.ok(pool.calls.some(x => x.sql.includes("status='delivered'")));
  assert.ok(pool.calls.some(x => x.sql.includes("VALUES ($1,$2,$3,'accepted'")));
  const evidence = pool.calls.find(x => x.sql.includes('INSERT INTO jerry_gsc_order_delivery_acceptances'));
  assert.ok(evidence);
  assert.deepEqual(evidence.values.slice(1, 10), [
    'owner-1', 'order-1', 'customer-1', 'firebase-customer-1', 'delivery-1',
    'artifact-1', 1, 'a'.repeat(64), 'accept-key-0001',
  ]);
  assert.ok(pool.calls.some(x => x.sql === 'COMMIT'));
});

test('same-customer acceptance replay returns the original immutable evidence without a second event', async () => {
  const firstPool = new AcceptancePool();
  const first = await makeRepository(firstPool).acceptCustomerDelivery('order-1', 'firebase-customer-1', 'accept-key-replay-01');
  const insert = firstPool.calls.find(x => x.sql.includes('INSERT INTO jerry_gsc_order_delivery_acceptances'))!;
  const replayPool = new AcceptancePool();
  replayPool.status = 'accepted';
  replayPool.prior = {
    acceptanceId: first.acceptanceId, deliveryId: first.deliveryId, artifactId: first.artifactId,
    artifactVersion: first.artifactVersion, artifactSha256: first.artifactSha256,
    acceptedAt: first.acceptedAt, requestSha256: insert.values[10], firebaseUid: 'firebase-customer-1',
  };
  const replay = await makeRepository(replayPool).acceptCustomerDelivery('order-1', 'firebase-customer-1', 'accept-key-replay-01');
  assert.equal(replay.replayed, true);
  assert.equal(replay.acceptanceId, first.acceptanceId);
  assert.equal(replayPool.calls.some(x => x.sql.includes("VALUES ($1,$2,$3,'accepted'")), false);
  assert.equal(replayPool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_order_delivery_acceptances')), false);
  assert.ok(replayPool.calls.some(x => x.sql === 'COMMIT'));
});

test('a reused request key with different evidence is rejected without a second acceptance', async () => {
  const pool = new AcceptancePool();
  pool.status = 'accepted';
  pool.prior = { acceptanceId: 'prior-acceptance', deliveryId: 'delivery-1', artifactId: 'artifact-1',
    artifactVersion: 1, artifactSha256: 'a'.repeat(64), acceptedAt: '2026-12-28T10:01:00.000Z',
    requestSha256: 'b'.repeat(64), firebaseUid: 'firebase-customer-1' };
  await assert.rejects(() => makeRepository(pool).acceptCustomerDelivery('order-1', 'firebase-customer-1', 'accept-key-reused-01'), /different evidence/);
  assert.equal(pool.calls.some(x => x.sql.startsWith('UPDATE jerry_gsc_commerce_orders')), false);
  assert.equal(pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_order_delivery_acceptances')), false);
  assert.ok(pool.calls.some(x => x.sql === 'ROLLBACK'));
});

test('a delivered order without immutable artifact evidence cannot be accepted', async () => {
  const pool = new AcceptancePool();
  pool.noDelivery = true;
  await assert.rejects(() => makeRepository(pool).acceptCustomerDelivery('order-1', 'firebase-customer-1', 'accept-key-no-delivery-01'), /No immutable delivered artifact/);
  assert.equal(pool.calls.some(x => x.sql.startsWith('UPDATE jerry_gsc_commerce_orders')), false);
  assert.equal(pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_order_delivery_acceptances')), false);
  assert.ok(pool.calls.some(x => x.sql === 'ROLLBACK'));
});

test('a different Firebase customer cannot accept the order', async () => {
  const pool = new AcceptancePool();
  await assert.rejects(() => makeRepository(pool).acceptCustomerDelivery('order-1', 'firebase-customer-2', 'accept-key-0002'), /not found/);
  assert.equal(pool.calls.some(x => x.sql.startsWith('UPDATE jerry_gsc_commerce_orders')), false);
  assert.equal(pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_order_delivery_acceptances')), false);
  assert.ok(pool.calls.some(x => x.sql === 'ROLLBACK'));
});

test('an order outside delivered state cannot be accepted', async () => {
  const pool = new AcceptancePool();
  pool.status = 'paid';
  await assert.rejects(() => makeRepository(pool).acceptCustomerDelivery('order-1', 'firebase-customer-1', 'accept-key-0003'), /Only a delivered order/);
  assert.equal(pool.calls.some(x => x.sql.startsWith('UPDATE jerry_gsc_commerce_orders')), false);
  assert.equal(pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_order_delivery_acceptances')), false);
});

test('acceptance evidence failure rolls back the order update and accepted event', async () => {
  const pool = new AcceptancePool();
  pool.failOnAcceptanceInsert = true;
  await assert.rejects(
    () => makeRepository(pool).acceptCustomerDelivery('order-1', 'firebase-customer-1', 'accept-key-rollback-01'),
    /simulated evidence insert failure/
  );
  assert.ok(pool.calls.some(x => x.sql.startsWith('UPDATE jerry_gsc_commerce_orders')));
  assert.ok(pool.calls.some(x => x.sql.includes("VALUES ($1,$2,$3,'accepted'")));
  assert.ok(pool.calls.some(x => x.sql === 'ROLLBACK'));
  assert.equal(pool.calls.some(x => x.sql === 'COMMIT'), false);
});

test('invalid acceptance identifiers are rejected before opening a transaction', async () => {
  const pool = new AcceptancePool();
  const repository = makeRepository(pool);
  await assert.rejects(() => repository.acceptCustomerDelivery('order-1', 'firebase-customer-1', 'short'), /request key is invalid/);
  await assert.rejects(() => repository.acceptCustomerDelivery(' ', 'firebase-customer-1', 'accept-key-0004'), /Order ID is invalid/);
  assert.equal(pool.calls.length, 0);
});
