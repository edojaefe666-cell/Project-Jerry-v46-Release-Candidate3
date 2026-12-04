import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeResearchSources } from './researchAnalysisEngine.ts';
import type { ResearchSource } from './liveResearch.ts';

const sources: ResearchSource[] = [
  { title: 'Official report', url: 'https://energy.gov.ng/report', publishedDate: null,
    content: 'The programme created 120 jobs in the first year. The agency estimates the programme may create 200 jobs next year.' },
  { title: 'Independent report', url: 'https://example.org/report', publishedDate: null,
    content: 'The programme did not create 120 jobs in the first year. In my opinion, the programme is an important success.' },
];

test('classifies claim language and distinguishes estimates, opinions and speculation', () => {
  const result = analyzeResearchSources(sources);
  assert.equal(result.claims[0].kind, 'factual_statement');
  assert.equal(result.claims[1].kind, 'estimate');
  assert.equal(result.claims[2].kind, 'factual_statement');
  assert.equal(result.claims[3].kind, 'opinion');
  assert.equal(result.claims[0].sourcePriority, 'primary_likely');
});

test('flags lexical opposing-polarity claims but explicitly preserves uncertainty', () => {
  const result = analyzeResearchSources(sources);
  assert.ok(result.conflicts.length >= 1);
  assert.match(result.confidence.basis, /not a probability/i);
  assert.ok(result.limitations.some((item) => /false positives/i.test(item)));
});

test('bounds inputs and handles invalid sources without upgrading evidence', () => {
  assert.throws(() => analyzeResearchSources(Array.from({ length: 26 }, () => sources[0])));
  const bounded = analyzeResearchSources(Array.from({ length: 25 }, (_, index) => ({ ...sources[0], url: `https://example.test/${index}` })));
  assert.equal(bounded.sourceAssessment.length, 25);
  const result = analyzeResearchSources([{ ...sources[0], url: 'javascript:alert(1)' }]);
  assert.equal(result.claims.length, 0);
  assert.equal(result.confidence.level, 'low');
});
