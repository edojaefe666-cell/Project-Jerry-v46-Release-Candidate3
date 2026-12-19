import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateFlutterwaveCheckoutOrder,
  validateFlutterwaveCheckoutResponse,
  type FlutterwaveCheckoutOrder,
} from './flutterwaveCheckoutPolicy.ts';

const order = (): FlutterwaveCheckoutOrder => ({
  ownerId: 7,
  orderId: 'order-123',
  idempotencyKey: 'checkout-123',
  amountMinorUnits: '12500',
  currency: 'USD',
  customerEmail: 'buyer@example.com',
  redirectUrl: 'https://app.example.com/payment/complete',
});

test('validates an owner-bound USD order using integer minor units', () => {
  assert.equal(validateFlutterwaveCheckoutOrder(order()).amountMinorUnits, '12500');
});

test('rejects invalid owner, amount, currency, email and non-HTTPS redirect', () => {
  assert.throws(() => validateFlutterwaveCheckoutOrder({ ...order(), ownerId: 0 }), /owner ID/);
  assert.throws(() => validateFlutterwaveCheckoutOrder({ ...order(), amountMinorUnits: '12.50' }), /positive integer/);
  assert.throws(() => validateFlutterwaveCheckoutOrder({ ...order(), currency: 'BTC' as 'USD' }), /USD or NGN/);
  assert.throws(() => validateFlutterwaveCheckoutOrder({ ...order(), customerEmail: 'not-an-email' }), /valid customer email/);
  assert.throws(() => validateFlutterwaveCheckoutOrder({ ...order(), redirectUrl: 'http://app.example.com/return' }), /HTTPS/);
});

test('accepts only successful responses with official HTTPS Flutterwave hosted checkout links', () => {
  const result = validateFlutterwaveCheckoutResponse({
    order: order(),
    response: { status: 'success', data: { link: 'https://checkout.flutterwave.com/v3/hosted/pay/example' } },
  });
  assert.equal(result.orderId, 'order-123');
  assert.equal(result.currency, 'USD');
  assert.equal(result.checkoutUrl, 'https://checkout.flutterwave.com/v3/hosted/pay/example');
});

test('rejects failed, missing, insecure and lookalike checkout URLs', () => {
  assert.throws(() => validateFlutterwaveCheckoutResponse({
    order: order(), response: { status: 'error', data: { link: 'https://checkout.flutterwave.com/pay/x' } },
  }), /did not confirm/);
  assert.throws(() => validateFlutterwaveCheckoutResponse({
    order: order(), response: { status: 'success', data: {} },
  }), /did not include/);
  assert.throws(() => validateFlutterwaveCheckoutResponse({
    order: order(), response: { status: 'success', data: { link: 'http://checkout.flutterwave.com/pay/x' } },
  }), /official Flutterwave domain/);
  assert.throws(() => validateFlutterwaveCheckoutResponse({
    order: order(), response: { status: 'success', data: { link: 'https://flutterwave.com.attacker.example/pay/x' } },
  }), /official Flutterwave domain/);
});

test('preserves NGN as NGN without attempting currency conversion', () => {
  const ngn = { ...order(), currency: 'NGN' as const };
  const result = validateFlutterwaveCheckoutResponse({
    order: ngn,
    response: { status: 'success', data: { link: 'https://checkout.flutterwave.com/pay/ngn' } },
  });
  assert.equal(result.currency, 'NGN');
  assert.equal(result.amountMinorUnits, '12500');
});
