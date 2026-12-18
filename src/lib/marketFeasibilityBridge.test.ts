import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMarketFeasibilityBridge } from './marketFeasibilityBridge.ts';
import type { MarketValidationReport } from './marketValidationSpecialist.ts';

const inputs = {
  currency: 'USD', startupCost: 1200, monthlyFixedCosts: 300,
  pricePerUnit: 50, variableCostPerUnit: 20, expectedMonthlyUnits: 20, availableCapital: 1000,
};
const report = {
  status: 'completed', currency: 'USD', geography: 'Worldwide',
  marketComparisons: [], query: 'fixture', sourceCount: 2,
  evidenceStatus: 'live_search_leads_not_independently_verified',
  sources: [{ title: 'Pricing', url: 'https://vendor.example/pricing', content: 'Published plan price' }],
  sections: [{ category: 'pricing', coverage: 'limited_source_leads', sourceUrls: ['https://vendor.example/pricing'], observations: ['Published plan'] }],
  convertedPriceObservations: [{
    label: 'Competitor monthly plan', originalAmount: 1500, originalCurrency: 'NGN',
    estimatedAmountUsd: 0.98, fxRateUsdPerUnit: 0.00065, fxRateDate: '2026-11-29',
    fxSourceUrl: 'https://fx.example/rates', priceSourceUrl: 'https://vendor.example/pricing',
    evidenceStatus: 'converted_using_supplied_dated_fx_rate_not_independently_verified',
  }],
  assumptionComparison: [], limitations: [],
} as unknown as MarketValidationReport;

test('keeps owner price by default and connects market evidence to feasibility', () => {
  const result = buildMarketFeasibilityBridge(report, inputs);
  assert.equal(result.feasibility.assumptions.pricePerUnit, 50);
  assert.equal(result.ownerPricePreserved, true);
  assert.equal(result.financialExecutionAuthorized, false);
  assert.equal(result.marketEvidence.pricingCoverage, 'limited_source_leads');
});

test('uses a competitor benchmark only when an explicit observation index is selected', () => {
  const result = buildMarketFeasibilityBridge(report, inputs, 0);
  assert.equal(result.feasibility.assumptions.pricePerUnit, 0.98);
  assert.equal(result.selectedMarketBenchmark?.observedPriceUsd, 0.98);
  assert.equal(result.selectedMarketBenchmark?.ownerPriceUsd, 50);
  assert.equal(result.selectedMarketBenchmark?.sourceUrl, 'https://vendor.example/pricing');
  assert.equal(result.financialExecutionAuthorized, false);
});

test('rejects invalid report and benchmark selections', () => {
  assert.throws(() => buildMarketFeasibilityBridge({ ...report, currency: 'NGN' } as unknown as MarketValidationReport, inputs));
  assert.throws(() => buildMarketFeasibilityBridge(report, inputs, 2));
  assert.throws(() => buildMarketFeasibilityBridge(report, inputs, -1));
});
