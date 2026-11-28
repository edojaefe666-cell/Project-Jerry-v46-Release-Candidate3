import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { parsePaystackSuccessfulCharge, verifyPaystackWebhookSignature } from './paystackWebhook.ts';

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
