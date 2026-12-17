import assert from 'node:assert/strict';
import test from 'node:test';
import { initializePaystackTransaction } from './paystackPaymentInitialization.ts';

const validInput = {
  amountKobo: 125000,
  email: 'customer@example.com',
  reference: 'jerry_order_123456',
  secretKey: 'sk_test_example',
};

test('initializes the exact stored NGN order and returns trusted checkout URL', async () => {
  let request: any;
  const result = await initializePaystackTransaction({
    ...validInput,
    fetchImpl: async (url, init) => {
      request = { url, init };
      return new Response(JSON.stringify({
        status: true,
        data: {
          reference: validInput.reference,
          access_code: 'access_code_123456',
          authorization_url: 'https://checkout.paystack.com/example',
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  assert.equal(request.url, 'https://api.paystack.co/transaction/initialize');
  assert.equal(request.init.method, 'POST');
  assert.equal(request.init.headers.authorization, 'Bearer sk_test_example');
  assert.deepEqual(JSON.parse(request.init.body), {
    email: validInput.email,
    amount: validInput.amountKobo,
    currency: 'NGN',
    reference: validInput.reference,
  });
  assert.equal(result.reference, validInput.reference);
  assert.equal(result.authorizationUrl, 'https://checkout.paystack.com/example');
});

test('rejects invalid amount, email and reference before network call', async () => {
  let called = false;
  const fetchImpl = async () => { called = true; throw new Error('must not call'); };
  await assert.rejects(() => initializePaystackTransaction({ ...validInput, amountKobo: 0, fetchImpl }));
  await assert.rejects(() => initializePaystackTransaction({ ...validInput, email: 'not-an-email', fetchImpl }));
  await assert.rejects(() => initializePaystackTransaction({ ...validInput, reference: 'bad reference', fetchImpl }));
  assert.equal(called, false);
});

test('rejects provider response with a different reference', async () => {
  await assert.rejects(() => initializePaystackTransaction({
    ...validInput,
    fetchImpl: async () => new Response(JSON.stringify({
      status: true,
      data: {
        reference: 'attacker_reference',
        access_code: 'access_code_123456',
        authorization_url: 'https://checkout.paystack.com/example',
      },
    }), { status: 200 }),
  }));
});

test('rejects non-HTTPS and non-Paystack checkout URLs', async () => {
  for (const authorization_url of [
    'http://checkout.paystack.com/example',
    'https://evil.example/checkout',
    'https://checkout.paystack.com.evil.example/checkout',
  ]) {
    await assert.rejects(() => initializePaystackTransaction({
      ...validInput,
      fetchImpl: async () => new Response(JSON.stringify({
        status: true,
        data: {
          reference: validInput.reference,
          access_code: 'access_code_123456',
          authorization_url,
        },
      }), { status: 200 }),
    }));
  }
});

test('rejects provider HTTP errors and malformed response bodies', async () => {
  await assert.rejects(() => initializePaystackTransaction({
    ...validInput,
    fetchImpl: async () => new Response('unavailable', { status: 503 }),
  }));
  await assert.rejects(() => initializePaystackTransaction({
    ...validInput,
    fetchImpl: async () => new Response('{bad json', { status: 200 }),
  }));
});
