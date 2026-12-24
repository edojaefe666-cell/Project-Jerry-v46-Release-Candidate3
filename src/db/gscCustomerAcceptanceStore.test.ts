import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { acceptGscCustomerDelivery, issueGscCustomerAcceptance } from './gscCustomerAcceptanceStore.ts';

class FakePool {
  calls: Array<{ sql: string; values: unknown[] }> = [];
  orderStatus = 'delivered';
  tokenConsumed = false;
  async query<Row = Record<string, unknown>>() { return { rows: [] as Row[] }; }
  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql: string, values: unknown[] = []) => {
        this.calls.push({ sql, values });
        if (sql.includes('SELECT o.status')) return { rows: [{ status: this.orderStatus, deliveryReference: 'private-deliverable-123' }] as Row[] };
        if (sql.includes('SELECT t.token_id')) return { rows: [{
          tokenId: 'token-id', ownerUid: 'owner-1', orderId: 'order-1',
          deliveryReference: 'private-deliverable-123', expiresAt: '2026-12-22T00:00:00.000Z',
          consumedAt: this.tokenConsumed ? '2026-12-21T00:00:00.000Z' : null,
          revokedAt: null, status: this.orderStatus,
        }] as Row[] };
        if (sql.includes('UPDATE jerry_gsc_customer_acceptance_tokens')) {
          this.tokenConsumed = true; return { rows: [] as Row[], rowCount: 1 };
        }
        if (sql.includes('UPDATE jerry_gsc_commerce_orders')) {
          this.orderStatus = 'accepted'; return { rows: [] as Row[], rowCount: 1 };
        }
        return { rows: [] as Row[], rowCount: 1 };
      },
      release: () => undefined,
    };
  }
}

test('issues a high-entropy customer token bound to the delivered artifact and stores only its digest', async () => {
  const pool = new FakePool();
  const issued = await issueGscCustomerAcceptance({ pool: pool as never, ownerUid: 'owner-1', orderId: 'order-1', now: Date.parse('2026-12-21T00:00:00.000Z') });
  assert.equal(issued.token.length, 43);
  assert.equal(issued.deliveryReference, 'private-deliverable-123');
  assert.equal(pool.calls.some(call => call.sql.includes('INSERT INTO jerry_gsc_customer_acceptance_tokens') &&
    call.values[3] === createHash('sha256').update(issued.token).digest('hex')), true);
  assert.equal(pool.calls.some(call => call.values.includes(issued.token)), false);
  assert.ok(pool.calls.some(call => call.sql === 'COMMIT'));
});

test('customer acceptance consumes token and changes delivered order to accepted atomically', async () => {
  const pool = new FakePool();
  const result = await acceptGscCustomerDelivery({
    pool: pool as never, token: 'a'.repeat(43), accepted: true, now: Date.parse('2026-12-21T00:00:00.000Z'),
  });
  assert.equal(result.status, 'accepted');
  assert.equal(pool.orderStatus, 'accepted');
  assert.equal(pool.tokenConsumed, true);
  assert.ok(pool.calls.some(call => call.sql.includes("event_type,actor_uid,details") && call.values[3] === 'customer_acceptance:token-id'));
  assert.ok(pool.calls.some(call => call.sql === 'COMMIT'));
});

test('does not accept a customer action unless the explicit acceptance flag is true', async () => {
  const pool = new FakePool();
  await assert.rejects(() => acceptGscCustomerDelivery({ pool: pool as never, token: 'a'.repeat(43), accepted: false }));
  assert.equal(pool.calls.length, 0);
});

test('rolls back when an order is no longer delivered', async () => {
  const pool = new FakePool();
  pool.orderStatus = 'paid';
  await assert.rejects(() => issueGscCustomerAcceptance({ pool: pool as never, ownerUid: 'owner-1', orderId: 'order-1' }), /Only a delivered order/);
  assert.ok(pool.calls.some(call => call.sql === 'ROLLBACK'));
});
