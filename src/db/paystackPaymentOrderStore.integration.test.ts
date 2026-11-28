import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const enabled = process.env.JERRY_PAYSTACK_ORDER_TEST_DATABASE === '1';
test('Paystack payment orders persist and remain isolated between owners', {
  skip: !enabled ? 'Set JERRY_PAYSTACK_ORDER_TEST_DATABASE=1 for a disposable PostgreSQL database.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production', 'Payment-order integration tests must never run in production.');
  assert.ok(/test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Integration tests require a disposable database name containing test/tenant.');
  const { createPool } = await import('./index.ts');
  const { createPaystackPaymentOrder, getPaystackPaymentOrder, recordPaystackWebhookReceipt, finishPaystackWebhookReceipt } = await import('./paystackPaymentOrderStore.ts');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerA = { uid: `paystack-order-A-${suffix}`, email: `paystack-a-${suffix}@example.invalid` };
  const ownerB = { uid: `paystack-order-B-${suffix}`, email: `paystack-b-${suffix}@example.invalid` };
  const orderIds: string[] = [];
  const webhookEventKeys: string[] = [];
  try {
    await pool.query('INSERT INTO users(uid,email) VALUES ($1,$2),($3,$4)',
      [ownerA.uid, ownerA.email, ownerB.uid, ownerB.email]);
    const order = await createPaystackPaymentOrder({
      ownerUid: ownerA.uid, amountMinor: 125000, currency: 'NGN',
      purpose: 'Jerry digital product order', ttlMs: 5 * 60 * 1000,
    });
    orderIds.push(order.id);
    assert.equal(order.amountMinor, 125000);
    assert.equal(order.currency, 'NGN');
    assert.match(order.providerReference, /^jerry_[a-f0-9]{32}$/);
    assert.equal((await getPaystackPaymentOrder(ownerA.uid, order.id))?.id, order.id);
    assert.equal(await getPaystackPaymentOrder(ownerB.uid, order.id), null,
      'A different authenticated owner must not discover the order.');
    await assert.rejects(() => createPaystackPaymentOrder({
      ownerUid: ownerB.uid, amountMinor: 0, currency: 'NGN', purpose: 'invalid amount',
    }), /Invalid payment amount/);
    await assert.rejects(() => createPaystackPaymentOrder({
      ownerUid: ownerB.uid, amountMinor: 100, currency: 'USD' as 'NGN', purpose: 'wrong currency',
    }), /Invalid payment amount/);
    const second = await createPaystackPaymentOrder({
      ownerUid: ownerB.uid, amountMinor: 125000, currency: 'NGN',
      purpose: 'Second independent owner order',
    });
    orderIds.push(second.id);
    assert.notEqual(second.id, order.id);
    assert.notEqual(second.providerReference, order.providerReference);

    // A callback received but not completed must remain retryable. Only a
    // terminal inbox state may be acknowledged as a duplicate.
    const eventKey = `charge.success:${order.providerReference}:${suffix}`;
    webhookEventKeys.push(eventKey);
    const rawBody = Buffer.from(JSON.stringify({
      event: 'charge.success',
      data: { reference: order.providerReference, amount: 125000, currency: 'NGN', status: 'success' },
    }));
    const firstReceipt = await recordPaystackWebhookReceipt({ eventKey, rawBody });
    assert.equal(firstReceipt.duplicate, false);
    const retryReceipt = await recordPaystackWebhookReceipt({ eventKey, rawBody });
    assert.equal(retryReceipt.inboxId, firstReceipt.inboxId);
    assert.equal(retryReceipt.duplicate, false,
      'An unprocessed inbox event must be retried rather than acknowledged.');
    await assert.rejects(() => recordPaystackWebhookReceipt({
      eventKey, rawBody: Buffer.from(rawBody.toString() + 'tampered'),
    }), /collision with different payload/);
    await finishPaystackWebhookReceipt({ inboxId: firstReceipt.inboxId, status: 'processed' });
    const terminalReplay = await recordPaystackWebhookReceipt({ eventKey, rawBody });
    assert.equal(terminalReplay.inboxId, firstReceipt.inboxId);
    assert.equal(terminalReplay.duplicate, true,
      'A terminal inbox event must be acknowledged idempotently.');
  } finally {
    if (webhookEventKeys.length) await pool.query("DELETE FROM jerry_payment_webhook_inbox WHERE provider='paystack' AND provider_event_key = ANY($1::text[])", [webhookEventKeys]);
    if (orderIds.length) await pool.query('DELETE FROM jerry_payment_orders WHERE id = ANY($1::text[])', [orderIds]);
    await pool.query('DELETE FROM users WHERE uid = ANY($1::text[])', [[ownerA.uid, ownerB.uid]]);
    await pool.end();
  }
});
