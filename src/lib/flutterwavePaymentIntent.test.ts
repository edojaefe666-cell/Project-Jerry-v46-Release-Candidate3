import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesFlutterwaveIntent, parseFlutterwaveIntentInput } from './flutterwavePaymentIntent.ts';

const intent = {
  txRef: 'jerry_0123456789abcdef0123456789abcdef0123456789abcdef',
  amountMinor: '12550',
  currency: 'USD' as const,
  purpose: 'Project Jerry test payment',
  status: 'created' as const,
  createdAt: '2026-12-05T10:00:00.000Z',
  expiresAt: '2026-12-05T10:15:00.000Z',
};

test('accepts only exact supported owner intent fields', () => {
  assert.deepEqual(parseFlutterwaveIntentInput({
    amountMinor: 12550, currency: 'USD', purpose: 'Project Jerry test payment',
  }), { amountMinor: 12550, currency: 'USD', purpose: 'Project Jerry test payment' });
  for (const value of [
    null, [], { amountMinor: 0, currency: 'USD', purpose: 'Valid purpose' },
    { amountMinor: 1.2, currency: 'USD', purpose: 'Valid purpose' },
    { amountMinor: 1, currency: 'EUR', purpose: 'Valid purpose' },
    { amountMinor: 1, currency: 'NGN', purpose: 'no' },
    { amountMinor: 1, currency: 'NGN', purpose: 'Valid purpose', ownerUid: 'spoofed' },
  ]) assert.equal(parseFlutterwaveIntentInput(value), null);
});

test('matches exact amount, currency, reference and an unexpired paid-at window', () => {
  assert.equal(matchesFlutterwaveIntent(intent, {
    transactionId: 1001, transactionReference: intent.txRef, amountMinor: '12550', currency: 'USD',
    status: 'successful', paidAt: '2026-12-05T10:05:00.000Z',
  }, Date.parse('2026-12-05T10:06:00.000Z')), true);
  assert.equal(matchesFlutterwaveIntent(intent, {
    transactionId: 1001, transactionReference: intent.txRef, amountMinor: '12549', currency: 'USD',
    status: 'successful', paidAt: '2026-12-05T10:05:00.000Z',
  }, Date.parse('2026-12-05T10:06:00.000Z')), false);
  assert.equal(matchesFlutterwaveIntent(intent, {
    transactionId: 1001, transactionReference: intent.txRef, amountMinor: '12550', currency: 'NGN',
    status: 'successful', paidAt: '2026-12-05T10:05:00.000Z',
  }, Date.parse('2026-12-05T10:06:00.000Z')), false);
  assert.equal(matchesFlutterwaveIntent(intent, {
    transactionId: 1001, transactionReference: intent.txRef, amountMinor: '12550', currency: 'USD',
    status: 'successful', paidAt: '2026-12-05T10:16:00.000Z',
  }, Date.parse('2026-12-05T10:06:00.000Z')), false);
  assert.equal(matchesFlutterwaveIntent(intent, {
    transactionId: 1001, transactionReference: intent.txRef, amountMinor: '12550', currency: 'USD',
    status: 'successful', paidAt: '2026-12-05T10:05:00.000Z',
  }, Date.parse('2026-12-05T10:16:00.000Z')), false);
});
