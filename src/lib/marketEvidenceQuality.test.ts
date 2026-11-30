import test from 'node:test';
import assert from 'node:assert/strict';
import { assessMarketEvidenceQuality } from './marketEvidenceQuality.ts';
import type { ResearchSource } from './liveResearch.ts';

const now = new Date('2026-11-30T12:00:00.000Z');
const sources: ResearchSource[] = [
  { title: 'Official current market report', url: 'https://agency.gov.ng/report', publishedDate: '2026-11-01T00:00:00.000Z',
    content: 'The market survey found 120 active buyers in the region during the reporting period. This is an official survey summary with detailed methodology and sample size.' },
  { title: 'Independent contrary report', url: 'https://research.example/report', publishedDate: '2026-10-15T00:00:00.000Z',
    content: 'The survey did not find 120 active buyers in the region during the reporting period. This independent report provides a different sample and methodology.' },
  { title: 'Undated price listing', url: 'https://vendor.example/pricing', publishedDate: null,
    content: 'Published monthly subscription pricing and fees are listed on this product pricing page for business customers.' },
];

test('scores source freshness and official-domain candidates transparently', () => {
  const result = assessMarketEvidenceQuality(sources, [
    { category: 'customer_demand', sourceUrls: [sources[0].url, sources[1].url] },
    { category: 'pricing', sourceUrls: [sources[2].url] },
  ], now);
  assert.equal(result.sources[0].publisherClass, 'official_or_academic_domain_candidate');
  assert.equal(result.sources[0].freshness, 'fresh');
  assert.equal(result.sources[2].freshness, 'undated');
  assert.equal(result.categories[0].sourceCount, 2);
  assert.ok(result.categories[0].conflictCount >= 1);
  assert.equal(result.categories[0].confidence, 'low');
  assert.match(result.caveats[0], /not probabilities/i);
});

test('no category sources produces low confidence, not a negative market claim', () => {
  const result = assessMarketEvidenceQuality([], [
    { category: 'regulatory', sourceUrls: [] },
  ], now);
  assert.equal(result.categories[0].score, 0);
  assert.equal(result.categories[0].confidence, 'low');
  assert.match(result.categories[0].interpretation, /not evidence of absence/i);
});

test('rejects oversized or invalid inputs', () => {
  assert.throws(() => assessMarketEvidenceQuality(Array.from({ length: 6 }, () => sources[0]), [], now));
  assert.throws(() => assessMarketEvidenceQuality([], [], new Date('invalid')));
});


test('recognises common government and academic namespaces across countries without trusting generic domains', () => {
  const domains = ['https://agency.gov.uk/a', 'https://ministry.gouv.fr/a', 'https://portal.gob.mx/a',
    'https://agency.go.jp/a', 'https://university.edu.au/a', 'https://college.ac.in/a',
    'https://example.gov.com/a', 'https://example.edu.com/a'];
  const result = assessMarketEvidenceQuality(domains.map((url) => ({
    title: 'Current public information',
    url,
    publishedDate: '2026-11-20T00:00:00.000Z',
    content: 'Public information and regulatory guidance with a detailed explanation for this market.',
  })), [], now);
  assert.ok(result.sources.slice(0, 6).every((source) => source.publisherClass === 'official_or_academic_domain_candidate'));
  assert.ok(result.sources.slice(6).every((source) => source.publisherClass === 'other_or_unknown'));
});
