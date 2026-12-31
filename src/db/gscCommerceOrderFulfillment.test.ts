import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgresGscCommerceOrderRepository } from './gscCommerceOrderRepository.ts';

class FulfillmentPool {
  calls: Array<{ sql: string; values: unknown[] }> = [];
  status = 'paid';
  async query<Row = Record<string, unknown>>(sql: string, values: unknown[] = []) {
    this.calls.push({ sql, values });
    return { rows: [] as Row[] };
  }
  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql: string, values: unknown[] = []) => {
        this.calls.push({ sql, values });
        if (sql.startsWith('SELECT status FROM jerry_gsc_commerce_orders')) return { rows: [{ status: this.status }] as Row[] };
        if (sql.startsWith('UPDATE jerry_gsc_commerce_orders')) {
          this.status = String(values[2]);
          return { rows: [{ id: values[1], status: this.status }] as Row[] };
        }
        return { rows: [] as Row[] };
      },
      release: () => undefined
    };
  }
}

test('fulfillment starts only from a paid order and records an immutable event', async () => {
  const pool = new FulfillmentPool();
  const repository = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const result = await repository.startFulfillment('order-1', 'owner-1');
  assert.equal(result.status, 'in_fulfillment');
  const event = pool.calls.find(x => x.sql.includes('INSERT INTO jerry_gsc_commerce_order_events') && x.values[3] === 'fulfillment_started');
  assert.ok(event);
  assert.ok(pool.calls.some(x => x.sql === 'COMMIT'));
});

test('fulfillment cannot start for an unpaid order', async () => {
  const pool = new FulfillmentPool();
  pool.status = 'proposal_approved';
  const repository = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repository.startFulfillment('order-1', 'owner-1'), /transition is not permitted/);
  assert.equal(pool.calls.some(x => x.sql.startsWith('UPDATE jerry_gsc_commerce_orders')), false);
});

test('delivery requires a durable reference and records it in the order event', async () => {
  const pool = new FulfillmentPool();
  pool.status = 'in_fulfillment';
  const repository = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repository.markDelivered('order-1', 'owner-1', 'short'), /Deliverable reference is invalid/);
  assert.equal(pool.calls.length, 0);
  const result = await repository.markDelivered('order-1', 'owner-1', 'private-object-ref-123');
  assert.equal(result.status, 'delivered');
  const event = pool.calls.find(x => x.sql.includes('INSERT INTO jerry_gsc_commerce_order_events') && x.values[3] === 'delivered');
  assert.ok(event);
  assert.match(String(event.values[5]), /private-object-ref-123/);
});

test('delivery cannot be recorded before fulfillment starts', async () => {
  const pool = new FulfillmentPool();
  const repository = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repository.markDelivered('order-1', 'owner-1', 'private-object-ref-123'), /transition is not permitted/);
  assert.equal(pool.calls.some(x => x.sql.startsWith('UPDATE jerry_gsc_commerce_orders')), false);
});


test('owner-supplied acceptance reference cannot mark delivery accepted', async () => {
  const pool = new FulfillmentPool();
  pool.status = 'delivered';
  const repository = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(
    () => repository.acceptDelivery('order-1', 'owner-1', 'owner-entered-reference-123'),
    /Customer-authenticated delivery acceptance is not available/
  );
  assert.equal(pool.calls.length, 0);
  assert.equal(pool.status, 'delivered');
});
