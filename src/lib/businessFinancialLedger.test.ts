import test from 'node:test';
import assert from 'node:assert/strict';
import { availableBusinessSurplusUsd, businessOperatingProfitUsd, calculateBusinessFinancialLedgerTotals } from './businessFinancialLedger.ts';

const verified = (eventType: any, usdAmountMinor: number) => ({
  eventType, status: 'verified' as const, usdAmountMinor,
});

test('only verified settled receipts contribute and pending receipts are excluded', () => {
  const totals = calculateBusinessFinancialLedgerTotals([
    verified('receipt', 250000),
    { eventType: 'receipt', status: 'pending', usdAmountMinor: 900000 },
    { eventType: 'receipt', status: 'reversed', usdAmountMinor: 100000 },
  ], { complete: true, evidenceCount: 3 });
  assert.equal(totals.verifiedSettledReceiptsUsd, 2500);
  assert.equal(totals.pendingEventCount, 1);
  assert.equal(totals.reconciled, true);
  assert.equal(availableBusinessSurplusUsd(totals), 2500);
});

test('deducts refunds, chargebacks, fees, expenses, taxes, reserves and commitments', () => {
  const totals = calculateBusinessFinancialLedgerTotals([
    verified('receipt', 1000000), verified('refund', 50000),
    verified('chargeback', 25000), verified('provider_fee', 10000),
    verified('bank_fee', 5000), verified('operating_expense', 100000),
    verified('tax_obligation', 75000), verified('protected_reserve', 200000),
    verified('commitment', 150000),
  ], { complete: true, evidenceCount: 9 });
  assert.equal(availableBusinessSurplusUsd(totals), 3850);
});

test('fails closed when reconciliation is incomplete or evidence count mismatches', () => {
  const events = [verified('receipt', 100000)];
  const incomplete = calculateBusinessFinancialLedgerTotals(events, { complete: false, evidenceCount: 1 });
  const mismatch = calculateBusinessFinancialLedgerTotals(events, { complete: true, evidenceCount: 2 });
  assert.equal(availableBusinessSurplusUsd(incomplete), 0);
  assert.equal(availableBusinessSurplusUsd(mismatch), 0);
});

test('fails closed on a verified event with missing or invalid USD valuation', () => {
  const totals = calculateBusinessFinancialLedgerTotals([
    verified('receipt', 100000), { eventType: 'receipt', status: 'verified', usdAmountMinor: null },
  ], { complete: true, evidenceCount: 2 });
  assert.equal(totals.reconciled, false);
  assert.equal(availableBusinessSurplusUsd(totals), 0);
});

test('does not let expenses or reserves create negative surplus', () => {
  const totals = calculateBusinessFinancialLedgerTotals([
    verified('receipt', 10000), verified('operating_expense', 20000),
  ], { complete: true, evidenceCount: 2 });
  assert.equal(availableBusinessSurplusUsd(totals), 0);
});

test('aggregates cents exactly without floating-point drift', () => {
  const events = Array.from({ length: 10000 }, () => verified('receipt', 1));
  const totals = calculateBusinessFinancialLedgerTotals(events, { complete: true, evidenceCount: events.length });
  assert.equal(totals.verifiedSettledReceiptsUsd, 100);
  assert.equal(availableBusinessSurplusUsd(totals), 100);
});

test('fails closed when an aggregate exceeds safe integer-cent precision', () => {
  const totals = calculateBusinessFinancialLedgerTotals([
    verified('receipt', Number.MAX_SAFE_INTEGER),
    verified('receipt', 1),
  ], { complete: true, evidenceCount: 2 });
  assert.equal(totals.reconciled, false);
  assert.equal(availableBusinessSurplusUsd(totals), 0);
});

test('calculates operating profit before tax and reserves using exact cents', () => {
  const totals = calculateBusinessFinancialLedgerTotals([
    verified('receipt', 100001),
    verified('refund', 1),
    verified('provider_fee', 1),
    verified('operating_expense', 1),
    verified('tax_obligation', 10000),
    verified('protected_reserve', 20000),
  ], { complete: true, evidenceCount: 6 });
  assert.equal(businessOperatingProfitUsd(totals), 999.98);
  assert.equal(availableBusinessSurplusUsd(totals), 699.98);
});
