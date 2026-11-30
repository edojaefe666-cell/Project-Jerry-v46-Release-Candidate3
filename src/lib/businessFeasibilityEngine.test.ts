import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBusinessFeasibility } from './businessFeasibilityEngine.ts';

const base = {
  currency: 'USD',
  startupCost: 1200,
  monthlyFixedCosts: 300,
  pricePerUnit: 50,
  variableCostPerUnit: 20,
  expectedMonthlyUnits: 20,
  availableCapital: 1000,
};

test('calculates contribution, break-even, scenarios and capital shortfall', () => {
  const result = evaluateBusinessFeasibility(base);
  assert.equal(result.unitEconomics.contributionPerUnit, 30);
  assert.equal(result.unitEconomics.contributionMargin, 60);
  assert.equal(result.unitEconomics.breakEvenUnits, 10);
  assert.equal(result.unitEconomics.breakEvenRevenue, 500);
  assert.equal(result.scenarios[1].monthlyOperatingProfit, 300);
  assert.equal(result.scenarios[1].startupPaybackMonths, 4);
  assert.equal(result.capitalAssessment.capitalShortfall, 200);
  assert.equal(result.capitalAssessment.startupCostWithinAvailableCapital, false);
  assert.equal(result.assessment, 'potentially_viable_under_base_assumptions');
  assert.equal(result.evidenceStatus, 'owner_supplied_assumptions_modelled_not_verified');
});

test('does not claim viability when contribution is zero or negative', () => {
  const result = evaluateBusinessFeasibility({ ...base, pricePerUnit: 20 });
  assert.equal(result.unitEconomics.breakEvenUnits, null);
  assert.equal(result.scenarios[1].startupPaybackMonths, null);
  assert.equal(result.assessment, 'insufficient_unit_economics');
});

test('marks loss-making base assumptions as not viable and handles zero startup cost', () => {
  const result = evaluateBusinessFeasibility({
    ...base, startupCost: 0, monthlyFixedCosts: 1000, availableCapital: 0,
  });
  assert.equal(result.capitalAssessment.initialCapitalCoverage, 1);
  assert.equal(result.scenarios[1].monthlyOperatingProfit, -400);
  assert.equal(result.assessment, 'not_viable_under_base_assumptions');
});

test('validates currency, amounts and scenario multipliers', () => {
  assert.throws(() => evaluateBusinessFeasibility({ ...base, currency: 'US' }));
  assert.throws(() => evaluateBusinessFeasibility({ ...base, startupCost: -1 }));
  assert.throws(() => evaluateBusinessFeasibility({ ...base, expectedMonthlyUnits: Infinity }));
  assert.throws(() => evaluateBusinessFeasibility({
    ...base, scenarioMultipliers: { downside: 0.5, base: 20, upside: 1.5 },
  }));
});
