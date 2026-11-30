import assert from 'node:assert/strict';
import { reconcileResearchAssertions } from './researchClaimReconciliation.ts';

const sources = [
  { url: 'https://alpha.example/report', content: 'Sales increased by 12 percent during Q3 among surveyed retailers.' },
  { url: 'https://beta.example/report', content: 'Sales decreased by 4 percent during Q3 among surveyed retailers.' },
  { url: 'https://gamma.example/report', content: 'Sales increased by 8 percent during Q2 among surveyed retailers.' },
  { url: 'https://delta.example/report', content: 'Sales increased by 12 percent during Q3 among surveyed retailers. Sales increased by 12 percent during Q3 among surveyed retailers.' },
  { url: 'https://epsilon.example/report', content: 'Sales increased by 14 percentage during Q3 among surveyed retailers.' },
  { url: 'https://zeta.example/report', content: 'Sales increased by 3 percentage points during Q3 among surveyed retailers.' },
  { url: 'https://eta.example/report', content: 'Sales increased by 12,000 units during Q3 among surveyed retailers.' },
  { url: 'https://theta.example/report', content: 'The report was published on 2026-11-30.' },
];

const result = reconcileResearchAssertions([
  { id: 'a1', sourceUrl: sources[0].url, evidenceQuote: sources[0].content, metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q3', population: 'surveyed retailers', numericValue: 12 },
  { id: 'a2', sourceUrl: sources[1].url, evidenceQuote: sources[1].content, metricKey: 'retail sales', direction: 'decrease', unit: '%', period: 'Q3', population: 'surveyed retailers', numericValue: 4 },
  { id: 'a3', sourceUrl: sources[2].url, evidenceQuote: sources[2].content, metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q2', population: 'surveyed retailers', numericValue: 8 },
  { id: 'a4', sourceUrl: sources[3].url, evidenceQuote: 'Sales increased by 12 percent during Q3 among surveyed retailers.', metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q3', population: 'surveyed retailers' },
  { id: 'a5', sourceUrl: 'https://forged.example/report', evidenceQuote: 'A fabricated passage about sales movement.', metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q3', population: 'surveyed retailers' },
  { id: 'a6', sourceUrl: sources[4].url, evidenceQuote: sources[4].content, metricKey: 'retail sales', direction: 'increase', unit: 'percentage', period: 'Q3', population: 'surveyed retailers', numericValue: 14 },
  { id: 'a7', sourceUrl: sources[5].url, evidenceQuote: sources[5].content, metricKey: 'retail sales', direction: 'increase', unit: 'percentage points', period: 'Q3', population: 'surveyed retailers', numericValue: 3 },
  { id: 'a8', sourceUrl: sources[4].url, evidenceQuote: sources[4].content, metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q3', population: 'surveyed retailers', numericValue: Number.POSITIVE_INFINITY },
  { id: 'a9', sourceUrl: sources[0].url, evidenceQuote: sources[0].content, metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q3', population: 'surveyed retailers', numericValue: 999 },
  { id: 'a10', sourceUrl: sources[0].url, evidenceQuote: sources[0].content, metricKey: 'retail sales', direction: 'increase', unit: 'USD', period: 'Q3', population: 'surveyed retailers', numericValue: 12 },
  { id: 'a11', sourceUrl: sources[6].url, evidenceQuote: sources[6].content, metricKey: 'retail sales', direction: 'increase', unit: 'units', period: 'Q3', population: 'surveyed retailers', numericValue: 12 },
  { id: 'a12', sourceUrl: sources[7].url, evidenceQuote: sources[7].content, metricKey: 'publication date', direction: 'level', unit: 'date', period: 'publication', population: 'report', numericValue: 11 },
], sources);

assert.deepEqual(result.acceptedAssertionIds, ['a1', 'a2', 'a3', 'a6', 'a7']);
assert.deepEqual(result.rejectedAssertionIds, ['a4', 'a5', 'a8', 'a9', 'a10', 'a11', 'a12']);
assert.equal(result.comparisons.find(x => x.leftAssertionId === 'a1' && x.rightAssertionId === 'a2')?.status, 'contradiction_candidate');
assert.equal(result.comparisons.find(x => x.leftAssertionId === 'a1' && x.rightAssertionId === 'a3')?.status, 'not_comparable');
assert.equal(result.comparisons.find(x => x.leftAssertionId === 'a1' && x.rightAssertionId === 'a6')?.status, 'value_disagreement_candidate');
assert.equal(result.comparisons.find(x => x.leftAssertionId === 'a1' && x.rightAssertionId === 'a7')?.status, 'not_comparable');
assert.ok(result.unresolvedCount >= 1);
assert.match(result.disclaimer, /no dimensional conversion/);

const regeneratedIds = reconcileResearchAssertions([
  { id: 'new-left', sourceUrl: sources[0].url, evidenceQuote: sources[0].content, metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q3', population: 'surveyed retailers', numericValue: 12 },
  { id: 'new-right', sourceUrl: sources[1].url, evidenceQuote: sources[1].content, metricKey: 'retail sales', direction: 'decrease', unit: '%', period: 'Q3', population: 'surveyed retailers', numericValue: 4 },
], sources);
assert.equal(
  result.comparisons.find(x => x.leftAssertionId === 'a1' && x.rightAssertionId === 'a2')?.identityFingerprint,
  regeneratedIds.comparisons[0]?.identityFingerprint,
);
assert.match(regeneratedIds.comparisons[0]?.identityFingerprint ?? '', /^[a-f0-9]{64}$/);
assert.throws(() => reconcileResearchAssertions([], sources), /1–100 assertions/);
console.log('researchClaimReconciliation tests passed');
