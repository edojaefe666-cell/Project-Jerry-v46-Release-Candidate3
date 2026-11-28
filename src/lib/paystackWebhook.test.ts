import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { parsePaystackSuccessfulCharge, verifyPaystackWebhookSignature, verifyPaystackTransaction } from './paystackWebhook.ts';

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


import { verifyPaystackSigningSecret } from './paystackWebhook.ts';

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
