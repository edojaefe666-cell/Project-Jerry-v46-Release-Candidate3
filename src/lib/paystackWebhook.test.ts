import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { parsePaystackSuccessfulCharge, parsePaystackProcessedRefund, verifyPaystackWebhookSignature, verifyPaystackTransaction, verifyPaystackRefund, verifyPaystackSigningSecret } from './paystackWebhook.ts';

const secret = 'test_secret_only';
const payload = Buffer.from(JSON.stringify({
  event: 'charge.success',
  data: { status: 'success', reference: 'JERRY-ORDER-123', amount: 125000,
    currency: 'NGN', paid_at: '2026-11-28T10:00:00.000Z',
    customer: { email: 'buyer@example.test' } },
}));
const signature = () => createHmac('sha512', secret).update(payload).digest('hex');

test('verifies Paystack HMAC over exact raw request bytes', () => {
  assert.equal(verifyPaystackWebhookSignature(payload, signature(), secret), true);
  assert.equal(verifyPaystackWebhookSignature(Buffer.from(payload.toString() + ' '), signature(), secret), false);
  assert.equal(verifyPaystackWebhookSignature(payload, signature().slice(2), secret), false);
  assert.equal(verifyPaystackWebhookSignature(payload, undefined, secret), false);
});

test('parses only successful NGN charge events with safe reference and amount', () => {
  const event = parsePaystackSuccessfulCharge(payload);
  assert.equal(event?.reference, 'JERRY-ORDER-123');
  assert.equal(event?.amountKobo, 125000);
  assert.equal(event?.currency, 'NGN');
  assert.equal(event?.customerEmail, 'buyer@example.test');
});

test('rejects non-success, wrong currency, malformed amount, reference and timestamp', () => {
  const base = { event: 'charge.success', data: { status: 'success', reference: 'ref-1',
    amount: 100, currency: 'NGN', paid_at: '2026-11-28T10:00:00Z' } };
  for (const change of [
    { ...base, event: 'transfer.success' },
    { ...base, data: { ...base.data, status: 'pending' } },
    { ...base, data: { ...base.data, currency: 'USD' } },
    { ...base, data: { ...base.data, amount: 0 } },
    { ...base, data: { ...base.data, amount: Number.MAX_SAFE_INTEGER + 1 } },
    { ...base, data: { ...base.data, reference: 'bad ref' } },
    { ...base, data: { ...base.data, paid_at: 'not-a-date' } },
  ]) assert.equal(parsePaystackSuccessfulCharge(Buffer.from(JSON.stringify(change))), null);
  assert.equal(parsePaystackSuccessfulCharge(Buffer.from('{bad json')), null);
});

test('parses final processed USD refund facts without numeric precision loss', () => {
  const event = parsePaystackProcessedRefund(Buffer.from(JSON.stringify({
    event: 'refund.processed',
    data: { status: 'processed', refund_reference: 'RF-100', transaction_reference: 'TX-200',
      amount: '9007199254740991', currency: 'USD' },
  })));
  assert.deepEqual(event, {
    event: 'refund.processed', refundReference: 'RF-100',
    transactionReference: 'TX-200', amountMinor: '9007199254740991',
    currency: 'USD', status: 'processed',
  });
});

test('parses documented processed NGN refund payload shape without treating it as USD', () => {
  const event = parsePaystackProcessedRefund(Buffer.from(JSON.stringify({
    event: 'refund.processed', data: { status: 'processed', transaction_reference: 'tx_ref_123',
      refund_reference: 'rf_ref_123', amount: '125000', currency: 'NGN' },
  })));
  assert.equal(event?.transactionReference, 'tx_ref_123');
  assert.equal(event?.amountMinor, '125000');
  assert.equal(event?.currency, 'NGN');
});

test('refund parser rejects pending, processing, failed and malformed evidence', () => {
  const base = { event: 'refund.processed', data: { status: 'processed',
    refund_reference: 'RF-100', transaction_reference: 'TX-200', amount: '10000', currency: 'USD' } };
  for (const change of [
    { ...base, event: 'refund.pending' },
    { ...base, data: { ...base.data, status: 'pending' } },
    { ...base, data: { ...base.data, status: 'processing' } },
    { ...base, data: { ...base.data, status: 'failed' } },
    { ...base, data: { ...base.data, currency: 'EUR' } },
    { ...base, data: { ...base.data, amount: '0' } },
    { ...base, data: { ...base.data, amount: '1.25' } },
    { ...base, data: { ...base.data, refund_reference: null } },
    { ...base, data: { ...base.data, transaction_reference: 'bad ref' } },
  ]) assert.equal(parsePaystackProcessedRefund(Buffer.from(JSON.stringify(change))), null);
  assert.equal(parsePaystackProcessedRefund(Buffer.from('{bad json')), null);
});

test('signature verification fails closed for empty secret and malformed digest', () => {
  assert.equal(verifyPaystackWebhookSignature(payload, signature(), ''), false);
  assert.equal(verifyPaystackWebhookSignature(payload, 'abc', secret), false);
});

test('server-verifies exact Paystack transaction, order amount and NGN currency', async () => {
  let requestedUrl = '';
  let authorization = '';
  const verified = await verifyPaystackTransaction({
    reference: 'JERRY-ORDER-123', expectedAmountKobo: 125000, secretKey: 'sk_test_secret',
    fetchImpl: async (url, init) => {
      requestedUrl = String(url);
      authorization = new Headers(init?.headers).get('authorization') ?? '';
      return new Response(JSON.stringify({ status: true, data: {
        id: 9001, reference: 'JERRY-ORDER-123', amount: 125000, currency: 'NGN',
        status: 'success', paid_at: '2026-11-28T10:00:00.000Z',
      }}), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  assert.match(requestedUrl, /transaction\/verify\/JERRY-ORDER-123$/);
  assert.equal(authorization, 'Bearer sk_test_secret');
  assert.equal(verified.providerTransactionId, 9001);
  assert.equal(verified.amountKobo, 125000);
});

test('server verification rejects mismatched reference, amount, currency and provider failure', async () => {
  const base = { id: 9001, reference: 'JERRY-ORDER-123', amount: 125000, currency: 'NGN',
    status: 'success', paid_at: '2026-11-28T10:00:00.000Z' };
  for (const data of [
    { ...base, reference: 'OTHER' },
    { ...base, amount: 125001 },
    { ...base, currency: 'USD' },
    { ...base, status: 'pending' },
    { ...base, id: Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    await assert.rejects(() => verifyPaystackTransaction({
      reference: 'JERRY-ORDER-123', expectedAmountKobo: 125000, secretKey: 'sk_test_secret',
      fetchImpl: async () => new Response(JSON.stringify({ status: true, data }), { status: 200 }),
    }));
  }
  await assert.rejects(() => verifyPaystackTransaction({
    reference: 'JERRY-ORDER-123', expectedAmountKobo: 125000, secretKey: 'sk_test_secret',
    fetchImpl: async () => new Response('{}', { status: 503 }),
  }), /HTTP 503/);
});

test('verifies timestamped Paystack-Signature using whole whsec secret', () => {
  const signingSecret = 'whsec_test_signing_secret_123';
  const timestamp = 1795860000;
  const digest = createHmac('sha512', signingSecret)
    .update(Buffer.concat([Buffer.from(String(timestamp) + '.'), payload])).digest('hex');
  const header = `t=${timestamp},v1=whk_test123:${digest}`;
  assert.equal(verifyPaystackSigningSecret(payload, header, [{ secret: signingSecret }], timestamp), 'whk_test123');
});

test('supports overlapping rotation signatures and ignores unknown header fields', () => {
  const oldSecret = 'whsec_old_signing_secret_123';
  const newSecret = 'whsec_new_signing_secret_456';
  const timestamp = 1795860000;
  const digest = createHmac('sha512', newSecret)
    .update(Buffer.concat([Buffer.from(String(timestamp) + '.'), payload])).digest('hex');
  const header = `ignored=anything,t=${timestamp},v1=whk_new:${digest},future=value`;
  assert.equal(verifyPaystackSigningSecret(payload, header,
    [{ secret: oldSecret }, { secret: newSecret }], timestamp), 'whk_new');
});

test('rejects stale/future timestamps, malformed and duplicate timestamps, wrong secrets', () => {
  const signingSecret = 'whsec_test_signing_secret_123';
  const timestamp = 1795860000;
  const digest = createHmac('sha512', signingSecret)
    .update(Buffer.concat([Buffer.from(String(timestamp) + '.'), payload])).digest('hex');
  const header = `t=${timestamp},v1=whk_test:${digest}`;
  assert.equal(verifyPaystackSigningSecret(payload, header, [{ secret: signingSecret }], timestamp + 301), null);
  assert.equal(verifyPaystackSigningSecret(payload, header, [{ secret: signingSecret }], timestamp - 301), null);
  assert.equal(verifyPaystackSigningSecret(payload, `t=${timestamp},t=${timestamp},v1=whk_test:${digest}`,
    [{ secret: signingSecret }], timestamp), null);
  assert.equal(verifyPaystackSigningSecret(payload, header, [{ secret: 'wrong-secret' }], timestamp), null);
  assert.equal(verifyPaystackSigningSecret(payload, header, [{ secret: signingSecret }], timestamp + 300), 'whk_test');
  assert.equal(verifyPaystackSigningSecret(payload, header, [{ secret: signingSecret }], timestamp - 300), 'whk_test');
});


test('server-verifies processed refund against Paystack refund and original transaction records', async () => {
  const requested: string[] = [];
  const verified = await verifyPaystackRefund({
    refundReference: 'RF-100', transactionReference: 'TX-200',
    amountMinor: '2500', currency: 'USD', secretKey: 'sk_test_secret',
    fetchImpl: async (url) => {
      requested.push(String(url));
      if (String(url).includes('/refund?')) return new Response(JSON.stringify({
        status: true, data: [{ id: 71, reference: 'RF-100', transaction: 9001,
          amount: 2500, currency: 'USD', status: 'processed' }],
      }), { status: 200 });
      return new Response(JSON.stringify({ status: true, data: {
        id: 9001, reference: 'TX-200', amount: 10000, currency: 'USD', status: 'reversed',
      }}), { status: 200 });
    },
  });
  assert.equal(requested.length, 2);
  assert.ok(requested[0].includes('/refund?reference=RF-100'));
  assert.ok(requested[1].includes('/transaction/verify/TX-200'));
  assert.deepEqual(verified, {
    refundReference: 'RF-100', transactionReference: 'TX-200',
    refundId: 71, providerTransactionId: 9001,
    amountMinor: '2500', originalTransactionAmountMinor: '10000', currency: 'USD', status: 'processed',
  });
});

test('Paystack refund verification rejects mismatched refund facts and transaction binding', async () => {
  const refund = { id: 71, reference: 'RF-100', transaction: 9001,
    amount: 2500, currency: 'USD', status: 'processed' };
  const transaction = { id: 9001, reference: 'TX-200', amount: 10000,
    currency: 'USD', status: 'reversed' };
  const call = (refundData: any, transactionData: any) => verifyPaystackRefund({
    refundReference: 'RF-100', transactionReference: 'TX-200',
    amountMinor: '2500', currency: 'USD', secretKey: 'sk_test_secret',
    fetchImpl: async (url) => new Response(JSON.stringify({
      status: true, data: String(url).includes('/refund?') ? [refundData] : transactionData,
    }), { status: 200 }),
  });
  await assert.rejects(() => call({ ...refund, amount: 2501 }, transaction), /does not match/);
  await assert.rejects(() => call({ ...refund, status: 'pending' }, transaction), /does not match/);
  await assert.rejects(() => call(refund, { ...transaction, id: 9002 }), /not linked/);
  await assert.rejects(() => call(refund, { ...transaction, reference: 'OTHER' }), /not linked/);
  await assert.rejects(() => call(refund, { ...transaction, currency: 'NGN' }), /not linked/);
  await assert.rejects(() => call(refund, { ...transaction, status: 'failed' }), /not linked/);
});


test('Paystack refund verification rejects a refund larger than the verified original transaction', async () => {
  await assert.rejects(() => verifyPaystackRefund({
    refundReference: 'RF-OVER', transactionReference: 'TX-ORIGINAL',
    amountMinor: '10001', currency: 'USD', secretKey: 'sk_test_secret',
    fetchImpl: async (url) => String(url).includes('/refund?')
      ? new Response(JSON.stringify({ status: true, data: [{
          id: 88, reference: 'RF-OVER', transaction: 9002,
          amount: 10001, currency: 'USD', status: 'processed',
        }] }), { status: 200 })
      : new Response(JSON.stringify({ status: true, data: {
          id: 9002, reference: 'TX-ORIGINAL', amount: 10000,
          currency: 'USD', status: 'reversed',
        }}), { status: 200 }),
  }), /not linked/);
});

test('Paystack refund verification supports an exact NGN refund without USD conversion', async () => {
  const verified = await verifyPaystackRefund({
    refundReference: 'RF-NGN-1', transactionReference: 'TX-NGN-1',
    amountMinor: '125000', currency: 'NGN', secretKey: 'sk_test_secret',
    fetchImpl: async (url) => String(url).includes('/refund?')
      ? new Response(JSON.stringify({ status: true, data: [{
          id: 89, reference: 'RF-NGN-1', transaction: 9003,
          amount: 125000, currency: 'NGN', status: 'processed',
        }] }), { status: 200 })
      : new Response(JSON.stringify({ status: true, data: {
          id: 9003, reference: 'TX-NGN-1', amount: 250000,
          currency: 'NGN', status: 'success',
        }}), { status: 200 }),
  });
  assert.equal(verified.currency, 'NGN');
  assert.equal(verified.amountMinor, '125000');
});
