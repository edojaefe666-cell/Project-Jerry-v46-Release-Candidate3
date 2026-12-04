import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  parseFlutterwaveCompletedRefund,
  verifyFlutterwaveRefund,
  verifyFlutterwaveWebhookSignature,
} from './flutterwaveRefundVerification.ts';

const secret = 'flutterwave_test_secret_hash';
const body = Buffer.from(JSON.stringify({
  id: 89074,
  AmountRefunded: 50,
  status: 'completed-mpgs',
  FlwRef: 'FLW-REFUND-123',
  TransactionId: 8784082,
}));

test('verifies Flutterwave V3 verif-hash using constant-time shared-secret comparison', () => {
  assert.equal(verifyFlutterwaveWebhookSignature(body, secret, secret, 'v3-verif-hash'), true);
  assert.equal(verifyFlutterwaveWebhookSignature(body, 'wrong', secret, 'v3-verif-hash'), false);
  assert.equal(verifyFlutterwaveWebhookSignature(body, undefined, secret, 'v3-verif-hash'), false);
  assert.equal(verifyFlutterwaveWebhookSignature(body, secret, '', 'v3-verif-hash'), false);
});

test('verifies Flutterwave V4 HMAC-SHA256 over exact raw bytes', () => {
  const signature = createHmac('sha256', secret).update(body).digest('base64');
  assert.equal(verifyFlutterwaveWebhookSignature(body, signature, secret, 'v4-hmac-sha256'), true);
  assert.equal(verifyFlutterwaveWebhookSignature(Buffer.from(body.toString() + ' '), signature, secret, 'v4-hmac-sha256'), false);
  assert.equal(verifyFlutterwaveWebhookSignature(body, signature, 'wrong-secret', 'v4-hmac-sha256'), false);
  assert.equal(verifyFlutterwaveWebhookSignature(body, signature, secret, 'v3-verif-hash'), false);
});

test('parses only final V3 refund states and preserves exact provider identifiers', () => {
  assert.deepEqual(parseFlutterwaveCompletedRefund(body), {
    version: 'v3',
    refundId: 89074,
    transactionId: 8784082,
    refundReference: 'FLW-REFUND-123',
    amount: '50',
    status: 'completed-mpgs',
  });
  for (const status of ['completed', 'processing', 'pending-momo', 'pending-bank-transfer', 'failed']) {
    const event = { id: 89074, AmountRefunded: 50, status, FlwRef: 'FLW-REFUND-123', TransactionId: 8784082 };
    assert.equal(parseFlutterwaveCompletedRefund(Buffer.from(JSON.stringify(event))), null);
  }
});

test('parses V4 refund.completed only when the payload reports succeeded', () => {
  const event = parseFlutterwaveCompletedRefund(Buffer.from(JSON.stringify({
    webhook_id: 'hook-1',
    timestamp: 1795860000,
    type: 'refund.completed',
    data: { id: 89074, amount_refunded: '50.00', status: 'succeeded', charge_id: '8784082' },
  })));
  assert.deepEqual(event, {
    version: 'v4', refundId: 89074, transactionId: 8784082,
    refundReference: null, amount: '50.00', status: 'succeeded',
  });
  const ambiguous = { type: 'refund.completed', data: { id: 1, amount_refunded: 50, status: 'completed', charge_id: '2' } };
  assert.equal(parseFlutterwaveCompletedRefund(Buffer.from(JSON.stringify(ambiguous))), null);
});

test('rejects chargebacks, malformed IDs, fractional precision and malformed JSON', () => {
  const cases = [
    { event: 'chargeback.initiated', data: { id: 1 } },
    { id: 0, AmountRefunded: 50, status: 'completed-mpgs', TransactionId: 2 },
    { id: 1, AmountRefunded: 50.123, status: 'completed-mpgs', TransactionId: 2 },
    { id: 1, AmountRefunded: 50, status: 'completed-mpgs', TransactionId: 'bad id' },
    { id: 1, AmountRefunded: '1e3', status: 'completed-mpgs', TransactionId: 2 },
  ];
  for (const value of cases) assert.equal(parseFlutterwaveCompletedRefund(Buffer.from(JSON.stringify(value))), null);
  assert.equal(parseFlutterwaveCompletedRefund(Buffer.from('{broken')), null);
});

test('re-fetches refund and original transaction and returns exact USD minor units', async () => {
  const webhook = parseFlutterwaveCompletedRefund(body)!;
  const requested: string[] = [];
  const verified = await verifyFlutterwaveRefund({
    webhook, secretKey: 'FLWSECK_TEST_secret',
    fetchImpl: async (url, init) => {
      requested.push(String(url));
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer FLWSECK_TEST_secret');
      if (String(url).includes('/refunds/')) {
        return new Response(JSON.stringify({ status: 'success', data: {
          id: 89074, amount_refunded: 50, status: 'completed-mpgs',
          flw_ref: 'FLW-REFUND-123', transaction_id: 8784082,
        }}), { status: 200 });
      }
      return new Response(JSON.stringify({ status: 'success', data: {
        id: 8784082, tx_ref: 'JERRY-TX-1', amount: 100, currency: 'USD', status: 'successful',
      }}), { status: 200 });
    },
  });
  assert.match(requested[0], /\/v3\/refunds\/89074$/);
  assert.match(requested[1], /\/v3\/transactions\/8784082\/verify$/);
  assert.deepEqual(verified, {
    refundId: 89074, transactionId: 8784082, refundReference: 'FLW-REFUND-123',
    transactionReference: 'JERRY-TX-1', amountMinor: '5000',
    originalTransactionAmountMinor: '10000', currency: 'USD', status: 'completed',
  });
});


test('accepts Flutterwave V3 refund API root response documented by the provider', async () => {
  const webhook = parseFlutterwaveCompletedRefund(body)!;
  const verified = await verifyFlutterwaveRefund({
    webhook, secretKey: 'FLWSECK_TEST_secret',
    fetchImpl: async url => String(url).includes('/refunds/')
      ? new Response(JSON.stringify({
          id: 89074, amount_refunded: 50, status: 'completed-mpgs',
          flw_ref: 'FLW-REFUND-123', transaction_id: 8784082,
        }), { status: 200 })
      : new Response(JSON.stringify({ status: 'success', data: {
          id: 8784082, tx_ref: 'JERRY-TX-1', amount: 100, currency: 'USD', status: 'successful',
        }}), { status: 200 }),
  });
  assert.equal(verified.amountMinor, '5000');
  assert.equal(verified.transactionReference, 'JERRY-TX-1');
});

test('does not send V4 refund events through the V3 numeric-ID API adapter', async () => {
  const webhook = parseFlutterwaveCompletedRefund(Buffer.from(JSON.stringify({
    type: 'refund.completed',
    data: { id: '89074', amount_refunded: '50.00', status: 'succeeded', charge_id: '8784082' },
  })))!;
  await assert.rejects(
    () => verifyFlutterwaveRefund({ webhook, secretKey: 'FLWSECK_TEST_secret' }),
    /V4 OAuth API adapter/,
  );
});

test('keeps NGN refunds identified as NGN for pending-only downstream treatment', async () => {
  const webhook = parseFlutterwaveCompletedRefund(body)!;
  const verified = await verifyFlutterwaveRefund({
    webhook, secretKey: 'FLWSECK_TEST_secret',
    fetchImpl: async url => String(url).includes('/refunds/')
      ? new Response(JSON.stringify({ status: 'success', data: {
          id: 89074, amount_refunded: 50, status: 'completed-mpgs',
          flw_ref: 'FLW-REFUND-123', transaction_id: 8784082,
        }}), { status: 200 })
      : new Response(JSON.stringify({ status: 'success', data: {
          id: 8784082, tx_ref: 'JERRY-TX-1', amount: 100, currency: 'NGN', status: 'successful',
        }}), { status: 200 }),
  });
  assert.equal(verified.currency, 'NGN');
  assert.equal(verified.amountMinor, '5000');
});

test('rejects mismatched provider refund, non-final API status and wrong original transaction', async () => {
  const webhook = parseFlutterwaveCompletedRefund(body)!;
  const run = (refund: any, transaction: any) => verifyFlutterwaveRefund({
    webhook, secretKey: 'FLWSECK_TEST_secret',
    fetchImpl: async url => String(url).includes('/refunds/')
      ? new Response(JSON.stringify({ status: 'success', data: refund }), { status: 200 })
      : new Response(JSON.stringify({ status: 'success', data: transaction }), { status: 200 }),
  });
  const refund = { id: 89074, amount_refunded: 50, status: 'completed-mpgs',
    flw_ref: 'FLW-REFUND-123', transaction_id: 8784082 };
  const transaction = { id: 8784082, tx_ref: 'JERRY-TX-1', amount: 100, currency: 'USD', status: 'successful' };
  await assert.rejects(() => run({ ...refund, amount_refunded: 51 }, transaction), /does not match/);
  await assert.rejects(() => run({ ...refund, status: 'processing' }, transaction), /does not match/);
  await assert.rejects(() => run({ ...refund, transaction_id: 999 }, transaction), /does not match/);
  await assert.rejects(() => run(refund, { ...transaction, currency: 'EUR' }), /not linked/);
  await assert.rejects(() => run(refund, { ...transaction, amount: 40 }), /not linked/);
  await assert.rejects(() => run(refund, { ...transaction, id: 999 }), /not linked/);
});

test('rejects a refund amount greater than original transaction and API errors', async () => {
  const webhook = parseFlutterwaveCompletedRefund(body)!;
  const run = (fetchImpl: typeof fetch) => verifyFlutterwaveRefund({ webhook, secretKey: 'FLWSECK_TEST_secret', fetchImpl });
  await assert.rejects(() => run(async url => String(url).includes('/refunds/')
    ? new Response(JSON.stringify({ status: 'success', data: {
        id: 89074, amount_refunded: 150, status: 'completed-mpgs',
        flw_ref: 'FLW-REFUND-123', transaction_id: 8784082,
      }}), { status: 200 })
    : new Response(JSON.stringify({ status: 'success', data: {
        id: 8784082, tx_ref: 'JERRY-TX-1', amount: 100, currency: 'USD', status: 'successful',
      }}), { status: 200 })), /not linked/);
  await assert.rejects(() => run(async () => new Response('{}', { status: 503 })), /HTTP 503/);
});
