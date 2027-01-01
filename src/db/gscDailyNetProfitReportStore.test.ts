import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateGscDailyNetProfit } from '../lib/gscNetProfitTarget.ts';

test('GSC daily profit report contract blocks target attainment while cost completeness is unknown', () => {
  const result = evaluateGscDailyNetProfit({
    dayStart: '2026-12-20T00:00:00.000Z', dayEnd: '2026-12-21T00:00:00.000Z',
    currency: 'USD', targetMinorUnits: '10000',
    entries: [{
      id: 'journal:line', kind: 'settled_customer_receipt', amountMinorUnits: '50000',
      currency: 'USD', occurredAt: '2026-12-20T12:00:00.000Z',
      settlementReference: 'settlement:transaction', reconciliationReference: 'sha256-evidence',
      journalEntryReference: 'journal', revenueRecognized: true,
    }],
    coverage: {
      settledReceipts: true, refundsAndChargebacks: false, providerFees: false,
      directDeliveryCosts: false, acquisitionCosts: false, operatingCosts: false,
      taxAndRequiredReserves: false,
    },
  });
  assert.equal(result.status, 'NOT_PROVEN');
  assert.equal(result.netProfitMinorUnits, null);
  assert.ok(result.blockers.includes('cost_or_receipt_coverage_incomplete:operatingCosts'));
});
