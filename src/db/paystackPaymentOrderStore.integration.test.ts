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


test('Paystack processed refunds persist immutable owner evidence and link only verified USD reversals', {
  skip: !enabled ? 'Requires a disposable PostgreSQL database with Jerry migrations applied.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(/test|tenant/i.test(process.env.SQL_DB_NAME ?? ''));
  const { createPool } = await import('./index.ts');
  const { recordVerifiedPaystackRefund } = await import('./paystackPaymentOrderStore.ts');
  const { listPaystackRefundsForOwnerReview, linkPaystackRefundAfterOwnerReview } = await import('./paystackRefundReview.ts');
  const pool = createPool();
  const suffix = randomUUID();
  const owner = { uid: `paystack-refund-${suffix}`, email: `paystack-refund-${suffix}@example.invalid` };
  const nonOwner = { uid: `paystack-refund-non-owner-${suffix}`, email: `paystack-refund-non-owner-${suffix}@example.invalid` };
  const usdReceiptId = randomUUID();
  const concurrentUsdReceiptId = randomUUID();
  const ngnReceiptId = randomUUID();
  const refundIds = [201, 202, 203, 204, 205];
  const transactionIds = [81001, 81002, 81003];
  try {
    await pool.query('INSERT INTO users(uid,email) VALUES($1,$2),($3,$4)', [owner.uid, owner.email, nonOwner.uid, nonOwner.email]);
    const user = await pool.query('SELECT id FROM users WHERE uid=$1', [owner.uid]);
    const userId = user.rows[0].id;
    const usdReference = `TX-USD-${suffix}`;
    const ngnReference = `TX-NGN-${suffix}`;
    await pool.query(
      `INSERT INTO jerry_business_financial_events
        (id,user_id,event_type,status,amount_minor,currency,usd_amount_minor,occurred_at,verified_at,
         source,provider_reference,evidence_reference,evidence_sha256,idempotency_key,metadata)
       VALUES
        ($1,$2,'receipt','verified',10000,'USD',10000,now(),now(),'paystack',$3,$4,repeat('a',64),$5,$6::jsonb),
        ($7,$2,'receipt','verified',10000,'USD',10000,now(),now(),'paystack',$8,$9,repeat('c',64),$10,$11::jsonb),
        ($12,$2,'receipt','pending',200000,'NGN',NULL,now(),NULL,'paystack',$13,$14,repeat('b',64),$15,$16::jsonb)`,
      [usdReceiptId,userId,usdReference,`test://${usdReference}`,`paystack:settlement:${transactionIds[0]}`,
       JSON.stringify({ providerTransactionId: transactionIds[0] }),
       concurrentUsdReceiptId,`TX-CONCURRENT-${suffix}`,`test://TX-CONCURRENT-${suffix}`,
       `paystack:settlement:${transactionIds[2]}`,JSON.stringify({ providerTransactionId: transactionIds[2] }),
       ngnReceiptId,ngnReference,`test://${ngnReference}`,`paystack:settlement:${transactionIds[1]}`,
       JSON.stringify({ providerTransactionId: transactionIds[1] })],
    );

    const usdRefund = {
      refundReference: `RF-USD-${suffix}`, transactionReference: usdReference,
      refundId: refundIds[0], providerTransactionId: transactionIds[0],
      amountMinor: '3000', originalTransactionAmountMinor: '10000',
      currency: 'USD' as const, status: 'processed' as const,
    };
    const first = await recordVerifiedPaystackRefund({ refund: usdRefund, signatureKeyId: 'whk_initial' });
    assert.equal(first.currency, 'USD');
    assert.equal(first.linked, true);
    assert.equal(first.reversal?.cumulativeReversedMinor, '3000');
    assert.equal(first.reversal?.remainingReceiptMinor, '7000');

    const replay = await recordVerifiedPaystackRefund({ refund: usdRefund, signatureKeyId: 'whk_rotated' });
    assert.equal(replay.duplicate, true);
    assert.equal(replay.linked, true);
    assert.equal(replay.reversal?.duplicate, true);

    const excessive = await recordVerifiedPaystackRefund({
      refund: {
        ...usdRefund, refundReference: `RF-OVER-${suffix}`,
        refundId: refundIds[1], amountMinor: '8000',
      },
      signatureKeyId: 'whk_initial',
    });
    assert.equal(excessive.linked, false);
    assert.equal(excessive.linkRequiresOwnerReview, true);
    const { listPaystackRefundsForOwnerReview } = await import('./paystackRefundReview.ts');
    const ownerQueue = await listPaystackRefundsForOwnerReview(owner);
    assert.equal(ownerQueue.length, 1);
    assert.equal(ownerQueue[0].refundReference, `RF-OVER-${suffix}`);
    assert.equal(ownerQueue[0].receiptEventId, usdReceiptId);
    assert.equal(ownerQueue[0].canLink, false,
      'An over-limit refund must be presented for owner review but cannot be linked.');
    assert.equal(ownerQueue[0].reviewReason, 'cumulative_refund_limit_exceeded');
    assert.deepEqual(await listPaystackRefundsForOwnerReview(nonOwner), [],
      'The review queue must never disclose another owner’s refund evidence.');

    // The UI disables linking when a refund exceeds the receipt's remaining
    // balance, but the server must independently enforce the same invariant.
    // Calling the owner-review endpoint directly must not bypass that guard.
    await assert.rejects(
      () => linkPaystackRefundAfterOwnerReview({
        uid: owner.uid, email: owner.email, refundEventId: excessive.refundEventId,
      }),
      /cannot exceed the original receipt/i,
    );
    assert.deepEqual(
      (await listPaystackRefundsForOwnerReview(owner)).map(item => item.refundReference),
      [`RF-OVER-${suffix}`],
      'A rejected over-limit review must remain visible and unlinked.',
    );

    const linked = await pool.query(
      'SELECT amount_minor::text FROM jerry_business_financial_event_reversals WHERE user_id=$1 AND receipt_event_id=$2',
      [userId, usdReceiptId],
    );
    assert.deepEqual(linked.rows.map((row) => row.amount_minor), ['3000']);

    // Two independently processed refunds race against the same receipt.
    // The receipt-row lock in the reversal linker must admit only one 6,000
    // reversal against a 10,000 receipt; the other remains owner-review only.
    const concurrentResults = await Promise.all([
      recordVerifiedPaystackRefund({
        refund: {
          refundReference: `RF-RACE-A-${suffix}`,
          transactionReference: `TX-CONCURRENT-${suffix}`,
          refundId: refundIds[3], providerTransactionId: transactionIds[2],
          amountMinor: '6000', originalTransactionAmountMinor: '10000',
          currency: 'USD', status: 'processed',
        },
        signatureKeyId: 'whk_initial',
      }),
      recordVerifiedPaystackRefund({
        refund: {
          refundReference: `RF-RACE-B-${suffix}`,
          transactionReference: `TX-CONCURRENT-${suffix}`,
          refundId: refundIds[4], providerTransactionId: transactionIds[2],
          amountMinor: '6000', originalTransactionAmountMinor: '10000',
          currency: 'USD', status: 'processed',
        },
        signatureKeyId: 'whk_initial',
      }),
    ]);
    assert.equal(concurrentResults.filter((item) => item.linked).length, 1);
    assert.equal(concurrentResults.filter((item) => item.linkRequiresOwnerReview).length, 1);
    const concurrentLinks = await pool.query(
      'SELECT amount_minor::text FROM jerry_business_financial_event_reversals WHERE user_id=$1 AND receipt_event_id=$2',
      [userId, concurrentUsdReceiptId],
    );
    assert.deepEqual(concurrentLinks.rows.map((row) => row.amount_minor), ['6000']);

    const ownerReview = await listPaystackRefundsForOwnerReview(owner);
    const unmatchedConcurrentRefund = ownerReview.find(item =>
      item.transactionReference === `TX-CONCURRENT-${suffix}`);
    assert.ok(unmatchedConcurrentRefund, 'The unlinked verified refund must appear in owner review.');
    assert.equal(unmatchedConcurrentRefund.canLink, false,
      'The remaining receipt balance is too small for the unlinked refund.');
    assert.equal(unmatchedConcurrentRefund.cumulativeReversedMinor, '6000');
    assert.equal(unmatchedConcurrentRefund.remainingReceiptMinor, '4000');
    await assert.rejects(() => linkPaystackRefundAfterOwnerReview({
      ...owner,
      refundEventId: unmatchedConcurrentRefund.refundEventId,
    }), /cannot exceed the original receipt/);

    const ngn = await recordVerifiedPaystackRefund({
      refund: {
        refundReference: `RF-NGN-${suffix}`, transactionReference: ngnReference,
        refundId: refundIds[2], providerTransactionId: transactionIds[1],
        amountMinor: '50000', originalTransactionAmountMinor: '200000',
        currency: 'NGN', status: 'processed',
      },
      signatureKeyId: 'whk_initial',
    });
    assert.equal(ngn.currency, 'NGN');
    assert.equal(ngn.linked, false);
    const ngnEvent = await pool.query(
      'SELECT status,currency,usd_amount_minor FROM jerry_business_financial_events WHERE id=$1',
      [ngn.refundEventId],
    );
    assert.equal(ngnEvent.rows[0].status, 'pending');
    assert.equal(ngnEvent.rows[0].currency, 'NGN');
    assert.equal(ngnEvent.rows[0].usd_amount_minor, null);
  } finally {
    // Financial facts and reversal links are immutable in production. Disable
    // only user triggers inside this explicitly disposable test database so
    // the isolated fixture can be removed after assertions.
    await pool.query('ALTER TABLE jerry_business_financial_event_reversals DISABLE TRIGGER USER');
    await pool.query('ALTER TABLE jerry_business_financial_events DISABLE TRIGGER USER');
    try {
      const user = await pool.query('SELECT id FROM users WHERE uid=$1', [owner.uid]);
      if (user.rows[0]) {
        await pool.query('DELETE FROM jerry_business_financial_event_reversals WHERE user_id=$1', [user.rows[0].id]);
        await pool.query('DELETE FROM jerry_business_financial_events WHERE user_id=$1', [user.rows[0].id]);
      }
      await pool.query('DELETE FROM users WHERE uid = ANY($1::text[])', [[owner.uid, nonOwner.uid]]);
    } finally {
      await pool.query('ALTER TABLE jerry_business_financial_events ENABLE TRIGGER USER');
      await pool.query('ALTER TABLE jerry_business_financial_event_reversals ENABLE TRIGGER USER');
      await pool.end();
    }
  }
});
