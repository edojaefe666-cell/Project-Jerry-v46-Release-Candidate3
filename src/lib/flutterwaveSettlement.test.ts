import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFlutterwaveSettlementAllocation } from './flutterwaveSettlement.ts';

const base = {
  id: 778899,
  account_id: 445566,
  status: 'completed',
  currency: 'NGN',
  gross_amount: 1500,
  net_amount: 1465,
  transactions: [{
    id: 991122,
    tx_ref: 'canonical-order-uuid',
    status: 'successful',
    currency: 'NGN',
    charged_amount: 1500,
    app_fee: 20,
    merchant_fee: 10,
    stampduty_charge: 5,
    settlement_amount: 1465,
  }],
};

const expected = {
  settlement: base,
  expectedAccountId: '445566',
  expectedAccountRef: 'merchant-account-ng',
  expectedTransactionRef: 'canonical-order-uuid',
  expectedTransactionId: '991122',
  expectedAmountMinorUnits: '150000',
  expectedCurrency: 'NGN' as const,
};

test('allocates one transaction from a completed batch settlement and reconciles fees', () => {
  const result = validateFlutterwaveSettlementAllocation(expected);
  assert.equal(result.grossMinorUnits, '150000');
  assert.equal(result.feeMinorUnits, '3500');
  assert.equal(result.netMinorUnits, '146500');
  assert.equal(result.currency, 'NGN');
  assert.match(result.evidenceSha256, /^[a-f0-9]{64}$/);
});

test('keeps USD and NGN separate and rejects currency mismatch', () => {
  assert.throws(() => validateFlutterwaveSettlementAllocation({
    ...expected, expectedCurrency: 'USD',
  }), /currency/);
  assert.throws(() => validateFlutterwaveSettlementAllocation({
    ...expected, settlement: { ...base, currency: 'USD', transactions: [{ ...base.transactions[0], currency: 'USD' }] },
  }), /gross amount/);
});

test('rejects wrong merchant account, non-completed batch and duplicate/missing transaction refs', () => {
  assert.throws(() => validateFlutterwaveSettlementAllocation({ ...expected, expectedAccountId: '999' }), /different Flutterwave merchant account/);
  assert.throws(() => validateFlutterwaveSettlementAllocation({ ...expected, settlement: { ...base, status: 'flagged' } }), /not completed/);
  assert.throws(() => validateFlutterwaveSettlementAllocation({ ...expected, settlement: { ...base, transactions: [] } }), /exactly one/);
  assert.throws(() => validateFlutterwaveSettlementAllocation({ ...expected, settlement: { ...base, transactions: [base.transactions[0], base.transactions[0]] } }), /exactly one/);
});

test('rejects mismatched transaction identity, amount, status and fee reconciliation', () => {
  assert.throws(() => validateFlutterwaveSettlementAllocation({ ...expected, expectedTransactionId: '7' }), /transaction ID/);
  assert.throws(() => validateFlutterwaveSettlementAllocation({ ...expected, expectedAmountMinorUnits: '149999' }), /gross amount/);
  assert.throws(() => validateFlutterwaveSettlementAllocation({ ...expected, settlement: { ...base, transactions: [{ ...base.transactions[0], status: 'failed' }] } }), /not successful/);
  assert.throws(() => validateFlutterwaveSettlementAllocation({ ...expected, settlement: { ...base, transactions: [{ ...base.transactions[0], app_fee: 99 }] } }), /do not reconcile/);
});

test('rejects invalid money precision and malformed expected amounts', () => {
  assert.throws(() => validateFlutterwaveSettlementAllocation({ ...expected, expectedAmountMinorUnits: '150000.00' }), /positive integer/);
  assert.throws(() => validateFlutterwaveSettlementAllocation({
    ...expected, settlement: { ...base, transactions: [{ ...base.transactions[0], charged_amount: 1500.001 }] },
  }), /two-decimal amount/);
});
