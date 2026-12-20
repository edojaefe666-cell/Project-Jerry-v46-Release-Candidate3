import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgresGscCommerceOrderRepository } from './gscCommerceOrderRepository.ts';

class LifecyclePool {
  calls: Array<{ sql: string; values: unknown[] }> = [];
  status = 'proposal_draft';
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
          const next = sql.includes("status='proposal_approved'") ? 'proposal_approved' : 'cancelled';
          this.status = next;
          return { rows: [{ id: values[1], status: next, ownerApprovalRef: values[2] }] as Row[] };
        }
        return { rows: [] as Row[] };
      },
      release: () => undefined
    };
  }
}

test('proposal approval locks order, applies owner policy and writes append-only evidence atomically', async () => {
  const pool = new LifecyclePool();
  const repository = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const result = await repository.approveProposal('order-1', 'owner-1');
  assert.equal(result.status, 'proposal_approved');
  assert.ok(result.ownerApprovalRef);
  assert.ok(pool.calls.some(x => x.sql.includes('FOR UPDATE')));
  assert.ok(pool.calls.some(x => x.sql.includes("status='proposal_approved'")));
  const event = pool.calls.find(x => x.sql.includes("VALUES ($1,$2,$3,'proposal_approved'"));
  assert.ok(event);
  assert.equal(event.values[1], 'owner-1');
  assert.ok(pool.calls.some(x => x.sql === 'COMMIT'));
});

test('proposal approval cannot be performed by a different actor', async () => {
  const pool = new LifecyclePool();
  const repository = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repository.approveProposal('order-1', 'other-user'), /authenticated configured owner/);
  assert.equal(pool.calls.some(x => x.sql.startsWith('UPDATE jerry_gsc_commerce_orders')), false);
  assert.ok(pool.calls.some(x => x.sql === 'ROLLBACK'));
});

test('proposal approval rejects a paid order and never bypasses lifecycle rules', async () => {
  const pool = new LifecyclePool();
  pool.status = 'paid';
  const repository = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repository.approveProposal('order-1', 'owner-1'), /transition is not permitted/);
  assert.equal(pool.calls.some(x => x.sql.startsWith('UPDATE jerry_gsc_commerce_orders')), false);
});

test('draft cancellation records reason and terminal status in one transaction', async () => {
  const pool = new LifecyclePool();
  const repository = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const result = await repository.cancelDraftOrder('order-1', 'owner-1', 'Customer withdrew request');
  assert.equal(result.status, 'cancelled');
  const event = pool.calls.find(x => x.sql.includes("VALUES ($1,$2,$3,'cancelled'"));
  assert.ok(event);
  assert.match(String(event.values[4]), /Customer withdrew request/);
  assert.ok(pool.calls.some(x => x.sql === 'COMMIT'));
});

test('paid orders cannot be cancelled through the draft cancellation operation', async () => {
  const pool = new LifecyclePool();
  pool.status = 'paid';
  const repository = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repository.cancelDraftOrder('order-1', 'owner-1', 'Cancel request'), /transition is not permitted/);
  assert.equal(pool.calls.some(x => x.sql.startsWith('UPDATE jerry_gsc_commerce_orders')), false);
});
