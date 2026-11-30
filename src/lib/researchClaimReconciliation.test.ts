import assert from 'node:assert/strict';
import { reconcileResearchAssertions } from './researchClaimReconciliation.ts';

const sources = [
  { url: 'https://alpha.example/report', content: 'Sales increased by 12 percent during Q3 among surveyed retailers.' },
  { url: 'https://beta.example/report', content: 'Sales decreased by 4 percent during Q3 among surveyed retailers.' },
  { url: 'https://gamma.example/report', content: 'Sales increased by 8 percent during Q2 among surveyed retailers.' },
  { url: 'https://delta.example/report', content: 'Sales increased by 12 percent during Q3 among surveyed retailers. Sales increased by 12 percent during Q3 among surveyed retailers.' },
];

const result = reconcileResearchAssertions([
  { id: 'a1', sourceUrl: sources[0].url, evidenceQuote: 'Sales increased by 12 percent during Q3 among surveyed retailers.', metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q3', population: 'surveyed retailers' },
  { id: 'a2', sourceUrl: sources[1].url, evidenceQuote: 'Sales decreased by 4 percent during Q3 among surveyed retailers.', metricKey: 'retail sales', direction: 'decrease', unit: 'percent', period: 'Q3', population: 'surveyed retailers' },
  { id: 'a3', sourceUrl: sources[2].url, evidenceQuote: 'Sales increased by 8 percent during Q2 among surveyed retailers.', metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q2', population: 'surveyed retailers' },
  { id: 'a4', sourceUrl: sources[3].url, evidenceQuote: 'Sales increased by 12 percent during Q3 among surveyed retailers.', metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q3', population: 'surveyed retailers' },
  { id: 'a5', sourceUrl: 'https://forged.example/report', evidenceQuote: 'A fabricated passage about sales movement.', metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q3', population: 'surveyed retailers' },
], sources);

assert.deepEqual(result.acceptedAssertionIds, ['a1', 'a2', 'a3']);
assert.deepEqual(result.rejectedAssertionIds, ['a4', 'a5']);
assert.equal(result.comparisons.find(x => x.leftAssertionId === 'a1' && x.rightAssertionId === 'a2')?.status, 'contradiction_candidate');
assert.equal(result.comparisons.find(x => x.leftAssertionId === 'a1' && x.rightAssertionId === 'a3')?.status, 'not_comparable');
assert.equal(result.comparisons.find(x => x.leftAssertionId === 'a1' && x.rightAssertionId === 'a2')?.unresolved, undefined);
assert.ok(result.unresolvedCount >= 1);
assert.match(result.disclaimer, /not independently proven/);

assert.throws(() => reconcileResearchAssertions([], sources), /1–100 assertions/);
console.log('researchClaimReconciliation tests passed');
