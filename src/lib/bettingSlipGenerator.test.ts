import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCopyableSlip,
  calculateAccumulator,
  calculateGrossReturn,
  meetsHistoricalConfidenceThreshold,
  type SlipSelection,
} from './bettingSlipGenerator.ts';

const pick = (overrides: Partial<SlipSelection> = {}): SlipSelection => ({
  id: 'pick-1',
  event: 'North City vs South City',
  market: 'Total goals',
  pick: 'Over 1.5',
  decimalOdds: 1.5,
  status: 'verified',
  confidenceBasis: 'model-estimate',
  confidencePct: 78,
  ...overrides,
});

test('calculates accumulator odds and clearly labels raw implied probability', () => {
  const result = calculateAccumulator([
    pick({ decimalOdds: 1.5 }),
    pick({ id: 'pick-2', event: 'East FC vs West FC', decimalOdds: 2 }),
  ]);
  assert.equal(result.selectionCount, 2);
  assert.equal(result.combinedDecimalOdds, 3);
  assert.equal(result.rawImpliedProbabilityPct, 33.33);
  assert.ok(result.warnings.some((warning) => warning.includes('not a prediction or guarantee')));
  assert.ok(result.warnings.some((warning) => warning.includes('model estimate')));
});

test('rejects missing, invalid, stale and settled selections', () => {
  assert.throws(() => calculateAccumulator([]), /at least one/);
  assert.throws(() => calculateAccumulator([pick({ decimalOdds: undefined })]), /Valid decimal odds/);
  assert.throws(() => calculateAccumulator([pick({ decimalOdds: 1 })]), /Valid decimal odds/);
  assert.throws(() => calculateAccumulator([pick({ status: 'stale' })]), /not bookable/);
  assert.throws(() => calculateAccumulator([pick({ status: 'settled' })]), /not bookable/);
});

test('caps accumulator size and flags potentially correlated events', () => {
  assert.throws(() => calculateAccumulator(Array.from({ length: 21 }, (_, i) =>
    pick({ id: String(i), decimalOdds: 1.2 }),
  )), /at most 20/);
  const result = calculateAccumulator([pick()], { correlatedEvents: true });
  assert.ok(result.warnings.some((warning) => warning.includes('correlated selections were flagged')));
});

test('model estimates do not pass a historical 70 percent evidence filter', () => {
  assert.equal(meetsHistoricalConfidenceThreshold(pick()), false);
  assert.equal(meetsHistoricalConfidenceThreshold(pick({
    confidenceBasis: 'historical-calibration',
    confidencePct: 72,
    calibrationSampleSize: 80,
    evidenceUrls: ['https://example.test/results'],
  })), true);
  assert.equal(meetsHistoricalConfidenceThreshold(pick({
    confidenceBasis: 'historical-calibration',
    confidencePct: 72,
    calibrationSampleSize: 12,
    evidenceUrls: ['https://example.test/results'],
  })), false);
});

test('builds a readable manual slip without pretending to create a bookmaker code', () => {
  const text = buildCopyableSlip([pick()]);
  assert.match(text, /North City vs South City/);
  assert.match(text, /Over 1.5/);
  assert.match(text, /Not a SportyBet booking code/);
});

test('calculates gross return only when the user supplies a valid stake', () => {
  assert.equal(calculateGrossReturn(100, 3.25), 325);
  assert.throws(() => calculateGrossReturn(-1, 3.25), /non-negative/);
  assert.throws(() => calculateGrossReturn(100, 1), /greater than 1/);
});
