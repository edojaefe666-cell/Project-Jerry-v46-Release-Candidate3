import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFlutterwaveSuccessfulCharge, verifyFlutterwaveTransaction } from './flutterwaveChargeVerification.ts';

const body = Buffer.from(JSON.stringify({
  event: 'charge.completed',
  data: { id: 285959875, tx_ref: 'JERRY-ORDER-001', amount: 125.5,
    currency: 'USD', status: 'successful', created_at: '2026-12-04T08:00:00.000Z' },
}));

test('parses successful V3 charge.completed events only', () => {
  assert.deepEqual(parseFlutterwaveSuccessfulCharge(body), {
    version: 'v3', event: 'charge.completed', transactionId: 285959875,
    transactionReference: 'JERRY-ORDER-001', amount: '125.5', currency: 'USD', status: 'successful',
  });
  for (const status of ['pending', 'failed', 'processing']) {
    const payload = { event: 'charge.completed', data: { id: 1, tx_ref: 'R1', amount: 10, currency: 'NGN', status } };
    assert.equal(parseFlutterwaveSuccessfulCharge(Buffer.from(JSON.stringify(payload))), null);
  }
  assert.equal(parseFlutterwaveSuccessfulCharge(Buffer.from('{bad')), null);
});

test('rejects malformed identifiers, unsupported currency and precision beyond minor units', () => {
  const base = { event: 'charge.completed', data: { id: 1, tx_ref: 'R1', amount: 10, currency: 'NGN', status: 'successful' } };
  for (const data of [
    { ...base.data, id: 0 }, { ...base.data, tx_ref: 'bad ref' },
    { ...base.data, currency: 'EUR' }, { ...base.data, amount: 10.123 },
    { ...base.data, amount: '1e3' },
  ]) assert.equal(parseFlutterwaveSuccessfulCharge(Buffer.from(JSON.stringify({ ...base, data }))), null);
});

test('re-fetches transaction and preserves exact USD minor units', async () => {
  const webhook = parseFlutterwaveSuccessfulCharge(body)!;
  let requested = '';
  const verified = await verifyFlutterwaveTransaction({
    webhook, secretKey: 'FLWSECK_TEST_secret',
    fetchImpl: async url => {
      requested = String(url);
      return new Response(JSON.stringify({ status: 'success', data: {
        id: 285959875, tx_ref: 'JERRY-ORDER-001', amount: 125.5,
        currency: 'USD', status: 'successful', created_at: '2026-12-04T08:00:00.000Z',
      }}), { status: 200 });
    },
  });
  assert.match(requested, /\/v3\/transactions\/285959875\/verify$/);
  assert.equal(verified.amountMinor, '12550');
  assert.equal(verified.currency, 'USD');
  assert.equal(verified.paidAt, '2026-12-04T08:00:00.000Z');
});

test('keeps NGN as NGN and rejects mismatches or provider errors', async () => {
  const webhook = parseFlutterwaveSuccessfulCharge(Buffer.from(JSON.stringify({
    event: 'charge.completed', data: { id: 7, tx_ref: 'NGN-1', amount: 1000,
      currency: 'NGN', status: 'successful' },
  })))!;
  const run = (data: any, status = 200) => verifyFlutterwaveTransaction({
    webhook, secretKey: 'FLWSECK_TEST_secret',
    fetchImpl: async () => new Response(JSON.stringify({ status: 'success', data }), { status }),
  });
  const correct = { id: 7, tx_ref: 'NGN-1', amount: 1000, currency: 'NGN', status: 'successful' };
  assert.equal((await run(correct)).amountMinor, '100000');
  assert.equal((await run(correct)).currency, 'NGN');
  await assert.rejects(() => run({ ...correct, tx_ref: 'OTHER' }), /does not match/);
  await assert.rejects(() => run({ ...correct, amount: 999 }), /does not match/);
  await assert.rejects(() => run({ ...correct, status: 'pending' }), /does not match/);
  await assert.rejects(() => run(correct, 503), /HTTP 503/);
});
