import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const enabled = process.env.JERRY_FLUTTERWAVE_TEST_DATABASE === '1';

test('Flutterwave verified receipts enter the owner ledger exactly once and preserve currency boundaries', {
  skip: !enabled ? 'Set JERRY_FLUTTERWAVE_TEST_DATABASE=1 for a disposable PostgreSQL database.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production',
    'Flutterwave settlement integration tests must never run in production.');
  assert.ok(/test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Integration tests require a disposable database name containing test/tenant.');

  const { createPool } = await import('./index.ts');
  const {
    createFlutterwavePaymentIntent,
    getFlutterwavePaymentIntentForOwner,
    recordVerifiedFlutterwaveSettlement,
    recordFlutterwaveWebhookReceipt,
    finishFlutterwaveWebhookReceipt,
  } = await import('./flutterwavePaymentIntentStore.ts');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerA = { uid: 'flw-owner-A-' + suffix, email: 'flw-owner-a-' + suffix + '@example.invalid' };
  const ownerB = { uid: 'flw-owner-B-' + suffix, email: 'flw-owner-b-' + suffix + '@example.invalid' };

  try {
    await pool.query('INSERT INTO users(uid,email) VALUES ($1,$2),($3,$4)',
      [ownerA.uid, ownerA.email, ownerB.uid, ownerB.email]);

    const usdIntent = await createFlutterwavePaymentIntent({
      ownerUid: ownerA.uid, amountMinor: 12550, currency: 'USD',
      purpose: 'Jerry USD ledger integration test',
    });
    assert.equal(await getFlutterwavePaymentIntentForOwner(ownerB.uid, usdIntent.id), null,
      'Another owner must not discover this payment intent.');

    const usdCharge = {
      transactionId: Number(BigInt(Date.now()) * 1000n + 101n),
      transactionReference: usdIntent.txRef,
      amountMinor: '12550',
      currency: 'USD' as const,
      status: 'successful' as const,
      paidAt: new Date().toISOString(),
    };
    const usdSettlement = await recordVerifiedFlutterwaveSettlement({
      txRef: usdIntent.txRef, charge: usdCharge,
    });
    assert.equal(usdSettlement.duplicate, false);
    assert.ok(usdSettlement.ledgerEventId);

    const usdLedger = await pool.query(
      `SELECT event_type,status,amount_minor::text,currency,usd_amount_minor::text,
              source,provider_reference,evidence_reference,evidence_sha256,idempotency_key
         FROM jerry_business_financial_events
        WHERE user_id=(SELECT id FROM users WHERE uid=$1)
          AND idempotency_key=$2`,
      [ownerA.uid, 'flutterwave:settlement:' + String(usdCharge.transactionId)],
    );
    assert.equal(usdLedger.rowCount, 1);
    assert.equal(usdLedger.rows[0].event_type, 'receipt');
    assert.equal(usdLedger.rows[0].status, 'verified');
    assert.equal(usdLedger.rows[0].amount_minor, '12550');
    assert.equal(usdLedger.rows[0].currency, 'USD');
    assert.equal(usdLedger.rows[0].usd_amount_minor, '12550');
    assert.equal(usdLedger.rows[0].source, 'flutterwave');
    assert.equal(usdLedger.rows[0].provider_reference, usdIntent.txRef);
    assert.match(usdLedger.rows[0].evidence_sha256, /^[a-f0-9]{64}$/);

    const usdReplay = await recordVerifiedFlutterwaveSettlement({
      txRef: usdIntent.txRef, charge: usdCharge,
    });
    assert.equal(usdReplay.duplicate, true);
    assert.equal(usdReplay.ledgerEventId, usdSettlement.ledgerEventId);
    await assert.rejects(() => recordVerifiedFlutterwaveSettlement({
      txRef: usdIntent.txRef,
      charge: { ...usdCharge, transactionId: usdCharge.transactionId + 1 },
    }), /already settled|inconsistent/);

    const ngnIntent = await createFlutterwavePaymentIntent({
      ownerUid: ownerA.uid, amountMinor: 500000, currency: 'NGN',
      purpose: 'Jerry NGN ledger integration test',
    });
    const ngnCharge = {
      transactionId: usdCharge.transactionId + 2,
      transactionReference: ngnIntent.txRef,
      amountMinor: '500000',
      currency: 'NGN' as const,
      status: 'successful' as const,
      paidAt: new Date().toISOString(),
    };
    const ngnSettlement = await recordVerifiedFlutterwaveSettlement({
      txRef: ngnIntent.txRef, charge: ngnCharge,
    });
    assert.equal(ngnSettlement.duplicate, false);
    const ngnLedger = await pool.query(
      `SELECT status,amount_minor::text,currency,usd_amount_minor::text,source
         FROM jerry_business_financial_events
        WHERE user_id=(SELECT id FROM users WHERE uid=$1)
          AND idempotency_key=$2`,
      [ownerA.uid, 'flutterwave:settlement:' + String(ngnCharge.transactionId)],
    );
    assert.equal(ngnLedger.rowCount, 1);
    assert.equal(ngnLedger.rows[0].status, 'pending',
      'NGN receipts must remain pending until separate immutable FX valuation.');
    assert.equal(ngnLedger.rows[0].amount_minor, '500000');
    assert.equal(ngnLedger.rows[0].currency, 'NGN');
    assert.equal(ngnLedger.rows[0].usd_amount_minor, null);
    assert.equal(ngnLedger.rows[0].source, 'flutterwave');

    // Inbox retries remain processable until a terminal state; a reused event
    // key with altered raw bytes is rejected as a digest collision.
    const eventKey = 'charge.completed:test-' + suffix;
    const rawBody = Buffer.from(JSON.stringify({ event: 'charge.completed', test: suffix }));
    const inboxFirst = await recordFlutterwaveWebhookReceipt({ eventKey, rawBody });
    assert.equal(inboxFirst.duplicate, false);
    const inboxRetry = await recordFlutterwaveWebhookReceipt({ eventKey, rawBody });
    assert.equal(inboxRetry.inboxId, inboxFirst.inboxId);
    assert.equal(inboxRetry.duplicate, false);
    await assert.rejects(() => recordFlutterwaveWebhookReceipt({
      eventKey, rawBody: Buffer.from(rawBody.toString() + '-tampered'),
    }), /collision with different payload/);
    await finishFlutterwaveWebhookReceipt({ inboxId: inboxFirst.inboxId, status: 'processed' });
    const terminalReplay = await recordFlutterwaveWebhookReceipt({ eventKey, rawBody });
    assert.equal(terminalReplay.inboxId, inboxFirst.inboxId);
    assert.equal(terminalReplay.duplicate, true);

    const ownerBIntent = await createFlutterwavePaymentIntent({
      ownerUid: ownerB.uid, amountMinor: 12550, currency: 'USD',
      purpose: 'Second owner isolation test',
    });
    assert.notEqual(ownerBIntent.id, usdIntent.id);
    assert.notEqual(ownerBIntent.txRef, usdIntent.txRef);
  } finally {
    // Settlement and financial evidence are append-only by design. The CI
    // workflow creates a fresh disposable PostgreSQL database for this suite;
    // dropping that database is the cleanup boundary, never deleting evidence.
    await pool.end();
  }
});
