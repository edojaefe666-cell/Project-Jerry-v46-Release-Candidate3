import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeOwnerLedgerRows } from './businessFinancialLedgerSummary.ts';

const row = (eventType: string, status: string, currency: string, usdAmountMinor: number | string | null) =>
  ({ eventType, status, currency, usdAmountMinor });

test('summarizes verified revenue and deductions while excluding pending receipts', () => {
  const summary = summarizeOwnerLedgerRows([
    row('receipt','verified','USD','100000'),
    row('receipt','pending','NGN',null),
    row('refund','verified','USD','10000'),
    row('provider_fee','verified','USD','5000'),
    row('operating_expense','verified','USD','15000'),
    row('tax_obligation','verified','USD','5000'),
    row('protected_reserve','verified','USD','10000'),
    row('commitment','verified','USD','5000'),
  ], 8, '2026-11-28T12:00:00.000Z');
  assert.equal(summary.totals.verifiedSettledReceiptsUsd, 1000);
  assert.equal(summary.operatingProfitUsd, 700);
  assert.equal(summary.availableSurplusUsd, 550);
  assert.equal(summary.totals.pendingEventCount, 1);
  assert.equal(summary.totals.reconciled, true);
});

test('an empty authoritative ledger is a reconciled zero balance', () => {
  const summary = summarizeOwnerLedgerRows([], 0, '2026-11-28T12:00:00.000Z');
  assert.equal(summary.eventCount, 0);
  assert.equal(summary.totals.verifiedSettledReceiptsUsd, 0);
  assert.equal(summary.availableSurplusUsd, 0);
});

test('rejects mismatched counts and malformed/unsupported rows', () => {
  assert.throws(() => summarizeOwnerLedgerRows([row('receipt','verified','USD',100)], 2));
  assert.throws(() => summarizeOwnerLedgerRows([row('mystery','verified','USD',100)], 1));
  assert.throws(() => summarizeOwnerLedgerRows([row('receipt','verified','US',100)], 1));
});

test('fails closed when a verified row has missing, negative or unsafe USD valuation', () => {
  for (const amount of [null, -1, Number.MAX_SAFE_INTEGER + 1, 'not-a-number']) {
    assert.throws(() => summarizeOwnerLedgerRows([row('receipt','verified','USD',amount)], 1));
  }
});

test('accepts decimal-string minor units without floating-point conversion', () => {
  const summary = summarizeOwnerLedgerRows([row('receipt','verified','USD','12345')], 1);
  assert.equal(summary.totals.verifiedSettledReceiptsUsd, 123.45);
});
