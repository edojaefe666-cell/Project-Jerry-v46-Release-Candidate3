import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlutterwaveHostedCheckout, minorUnitsToFlutterwaveAmount } from './flutterwaveHostedCheckout.ts';

const order = {
  ownerId: 7,
  orderId: 'd8f6bb84-4a47-47f1-a765-4f18b78b2db1',
  idempotencyKey: 'customer-order-1',
  amountMinorUnits: '125000',
  currency: 'USD' as const,
  customerEmail: 'customer@example.com',
  redirectUrl: 'https://jerry.example/payments/return',
};

test('converts minor units exactly and rejects fractional major-unit amounts', () => {
  assert.equal(minorUnitsToFlutterwaveAmount('125000'), '1250');
  assert.throws(() => minorUnitsToFlutterwaveAmount('125050'), /whole-unit amounts/);
  assert.throws(() => minorUnitsToFlutterwaveAmount('0'), /positive integer/);
});

test('sends server-authenticated Standard request and validates hosted URL', async () => {
  let request: RequestInit | undefined;
  const result = await createFlutterwaveHostedCheckout({
    secretKey: 'server-only-test-secret',
    order,
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://api.flutterwave.com/v3/payments');
      request = init;
      return new Response(JSON.stringify({
        status: 'success',
        message: 'Hosted Link',
        data: { link: 'https://checkout.flutterwave.com/v3/hosted/pay/test-link' },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  assert.equal(result.providerReference, order.orderId);
  assert.equal(result.checkoutUrl, 'https://checkout.flutterwave.com/v3/hosted/pay/test-link');
  assert.equal((request?.headers as Record<string, string>).Authorization, 'Bearer server-only-test-secret');
  const body = JSON.parse(String(request?.body));
  assert.equal(body.amount, '1250.00');
  assert.equal(body.currency, 'USD');
  assert.equal(body.tx_ref, order.orderId);
  assert.equal(body.customer.email, order.customerEmail);
});

test('rejects non-success provider responses and non-official checkout domains', async () => {
  await assert.rejects(createFlutterwaveHostedCheckout({
    secretKey: 'secret', order,
    fetchImpl: async () => new Response(JSON.stringify({ status: 'error' }), { status: 200 }),
  }), /did not confirm/);
  await assert.rejects(createFlutterwaveHostedCheckout({
    secretKey: 'secret', order,
    fetchImpl: async () => new Response(JSON.stringify({
      status: 'success', data: { link: 'https://flutterwave.com.attacker.invalid/pay' },
    }), { status: 200 }),
  }), /official Flutterwave domain/);
});

test('rejects HTTP errors and does not silently retry', async () => {
  let calls = 0;
  await assert.rejects(createFlutterwaveHostedCheckout({
    secretKey: 'secret', order,
    fetchImpl: async () => { calls++; return new Response('{}', { status: 503 }); },
  }), /HTTP 503/);
  assert.equal(calls, 1);
});
