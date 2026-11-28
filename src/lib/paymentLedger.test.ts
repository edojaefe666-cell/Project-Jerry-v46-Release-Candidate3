import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateUnifiedBusinessRevenueUsd } from './paymentLedger';
import type { BusinessPaymentRecord, WalletTransaction } from './types';

const now = '2026-11-28T12:00:00.000Z';

function payment(overrides: Partial<BusinessPaymentRecord> = {}): BusinessPaymentRecord {
  return {
    id: 'payment-1',
    provider: 'Paystack',
    paymentMethod: 'card',
    currency: 'NGN',
    amount: 1500000,
    usdExchangeRate: 0.00067,
    settledAmountUsd: 1005,
    status: 'settled',
    createdAt: now,
    settledAt: now,
    providerEventId: 'evt-1',
    settlementReference: 'settlement-1',
    verifiedAt: now,
    verificationEvidence: {
      source: 'provider_webhook',
      reference: 'provider-event:evt-1',
      verifiedAmount: 1500000,
      verifiedCurrency: 'NGN',
    },
    ...overrides,
  };
}

test('counts verified bank, card, mobile-money and wallet receipts regardless of currency', () => {
  const records = [
    payment({ id: 'card', paymentMethod: 'card', currency: 'NGN', settledAmountUsd: 1005 }),
    payment({ id: 'bank', provider: 'Bank transfer', paymentMethod: 'bank_transfer', currency: 'NGN', settledAmountUsd: 500 }),
    payment({ id: 'mobile', provider: 'Mobile money', paymentMethod: 'mobile_money', currency: 'GHS', settledAmountUsd: 200 }),
    payment({ id: 'wallet', provider: 'PayPal', paymentMethod: 'digital_wallet', currency: 'USD', settledAmountUsd: 50 }),
  ];
  const result = calculateUnifiedBusinessRevenueUsd(records, [], now, 'day');
  assert.equal(result.confirmedBusinessRevenueUsd, 1755);
  assert.equal(result.transactionCount, 4);
});

test('unverified invoices and owner-entered receipts do not count as verified revenue', () => {
  const records = [
    payment({ id: 'invoice', status: 'pending', settledAt: undefined, verifiedAt: undefined, verificationEvidence: undefined, settledAmountUsd: null }),
    payment({ id: 'manual', verifiedAt: undefined, verificationEvidence: undefined }),
    payment({ id: 'failed', status: 'failed' }),
    payment({ id: 'refund', status: 'refunded' }),
    payment({ id: 'disputed', status: 'disputed' }),
  ];
  const result = calculateUnifiedBusinessRevenueUsd(records, [], now, 'day');
  assert.equal(result.confirmedBusinessRevenueUsd, 0);
  assert.equal(result.transactionCount, 0);
});

test('subtracts verified partial refunds from settled revenue', () => {
  const records = [
    payment({ id: 'partial-refund', refundAmountUsd: 200 }),
  ];
  const result = calculateUnifiedBusinessRevenueUsd(records, [], now, 'day');
  assert.equal(result.confirmedBusinessRevenueUsd, 805);
  assert.equal(result.transactionCount, 1);
});

test('rejects settlement evidence whose amount or currency differs from the payment record', () => {
  const records = [
    payment({ id: 'amount-mismatch', amount: 2000000 }),
    payment({ id: 'currency-mismatch', currency: 'GHS' }),
  ];
  const result = calculateUnifiedBusinessRevenueUsd(records, [], now, 'day');
  assert.equal(result.confirmedBusinessRevenueUsd, 0);
  assert.equal(result.transactionCount, 0);
});

test('deduplicates webhook retries and cross-ledger imported settlement references', () => {
  const records = [
    payment({ id: 'p1', settlementReference: 'same-settlement' }),
    payment({ id: 'p2', settlementReference: 'SAME-SETTLEMENT', providerEventId: 'evt-retry' }),
  ];
  const legacy: WalletTransaction[] = [{
    id: 'legacy-1', timestamp: now, type: 'business_revenue', asset: 'BTC',
    network: 'Bitcoin Mainnet', amount: 0.001, usdValue: 1005, usdValuationAt: now,
    usdValuationSource: 'verified-settlement', fee: 0, counterparty: 'customer',
    status: 'confirmed', note: 'Imported settlement', txHash: 'same-settlement',
    isVerifiedOnChain: true,
  }];
  const result = calculateUnifiedBusinessRevenueUsd(records, legacy, now, 'day');
  assert.equal(result.confirmedBusinessRevenueUsd, 1005);
  assert.equal(result.transactionCount, 1);
  assert.equal(result.excludedCount, 2);
});

test('respects requested reporting period', () => {
  const records = [
    payment({ id: 'today', settledAt: now }),
    payment({ id: 'old', settledAt: '2026-10-01T12:00:00.000Z', settlementReference: 'old-settlement', providerEventId: 'evt-old' }),
  ];
  assert.equal(calculateUnifiedBusinessRevenueUsd(records, [], now, 'day').confirmedBusinessRevenueUsd, 1005);
  assert.equal(calculateUnifiedBusinessRevenueUsd(records, [], now, 'month').confirmedBusinessRevenueUsd, 1005);
  assert.equal(calculateUnifiedBusinessRevenueUsd(records, [], now, 'all').confirmedBusinessRevenueUsd, 2010);
});
