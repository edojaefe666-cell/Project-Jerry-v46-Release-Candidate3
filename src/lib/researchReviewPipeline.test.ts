import assert from 'node:assert/strict';
import { buildLiveResearchReview } from './researchReviewPipeline.ts';
import type { ResearchSource } from './liveResearch.ts';

const sources: ResearchSource[] = [
  { title: 'One', url: 'https://alpha.example/report', publishedDate: '2026-11-20T00:00:00.000Z', content: 'Extract one: customer demand increased by twelve percent.' },
  { title: 'Two', url: 'https://beta.example/report', publishedDate: '2026-11-21T00:00:00.000Z', content: 'Extract two: independent sales data shows demand increased.' },
];

const review = buildLiveResearchReview({
  id: 'research-review-1',
  topic: 'Market demand',
  createdAt: '2026-11-22T00:00:00.000Z',
  sources,
  candidates: [{
    claim: 'Demand is increasing.',
    evidence: [
      { sourceUrl: sources[0].url, evidenceQuote: 'customer demand increased by twelve percent.', supportsClaim: true, contradictsClaim: false, relevance: 0.9 },
      { sourceUrl: sources[1].url, evidenceQuote: 'independent sales data shows demand increased.', supportsClaim: true, contradictsClaim: false, relevance: 0.8 },
      { sourceUrl: 'https://forged.example/fake', evidenceQuote: 'forged passage that does not exist in retrieved material', supportsClaim: true, contradictsClaim: false, relevance: 1 },
    ],
  }],
});
assert.equal(review.claims[0].assessment, 'corroborated');
assert.equal(review.claims[0].contextualEvidence.length, 2);
assert.equal(review.claims[0].contextualEvidence[0].evidenceQuote.length > 0, true);
assert.equal(typeof review.claims[0].contextualEvidence[0].contextBefore, 'string');
assert.equal(typeof review.claims[0].contextualEvidence[0].contextAfter, 'string');
assert.ok(review.claims[0].contextualEvidence.every((item: { contextBefore: string; contextAfter: string }) =>
  item.contextBefore.length <= 400 && item.contextAfter.length <= 400));
assert.equal(review.claims[0].independentSourceCount, 2);
assert.deepEqual(review.claims[0].supportingSourceUrls, [sources[0].url, sources[1].url].sort());
const storedReview = JSON.parse(review.memoryEntry.content);
assert.deepEqual(storedReview.claims[0].supportingSourceUrls, [sources[0].url, sources[1].url].sort());
assert.equal(storedReview.sourceManifest.length, 2);
assert.equal(storedReview.sourceManifest[0].publisherDomain, 'alpha.example');
assert.equal(storedReview.sourceManifest[0].publishedAt, sources[0].publishedDate);
assert.match(storedReview.sourceManifest[0].contentSha256, /^[a-f0-9]{64}$/);
assert.equal(storedReview.sourceManifest[0].title, 'One');
assert.deepEqual(storedReview.sourceManifest[0].retrievedByProviders, []);
assert.equal(storedReview.claims[0].contextualEvidence.length, 2);
const firstContext = storedReview.claims[0].contextualEvidence.find((item: { sourceUrl: string }) => item.sourceUrl === sources[0].url);
assert.equal(firstContext.evidenceQuote, 'customer demand increased by twelve percent.');
assert.equal(firstContext.contextBefore, 'Extract one: ');
assert.equal(firstContext.contextAfter, '');
assert.ok(storedReview.claims[0].contextualEvidence.every((item: { contextBefore: string; contextAfter: string }) =>
  item.contextBefore.length <= 400 && item.contextAfter.length <= 400));

assert.equal(review.memoryEntry.area, 'knowledge_experience');
assert.match(review.memoryEntry.content, /evidence assessments, not guarantees/);
assert.equal(review.sourceCount, 2);

const unsupported = buildLiveResearchReview({
  id: 'research-review-2',
  topic: 'Market demand',
  createdAt: '2026-11-22T00:00:00.000Z',
  sources,
  candidates: [{
    claim: 'A fabricated claim.',
    evidence: [{ sourceUrl: 'https://not-retrieved.example/', evidenceQuote: 'fabricated passage for the claim', supportsClaim: true, contradictsClaim: false, relevance: 1 }],
  }],
});
assert.equal(unsupported.claims[0].assessment, 'insufficient');
assert.equal(unsupported.claims[0].independentSourceCount, 0);

assert.throws(() => buildLiveResearchReview({
  id: 'bad', topic: 'Bad', createdAt: '2026-11-22T00:00:00.000Z', sources, candidates: [],
}), /1–50/);
console.log('researchReviewPipeline tests passed');

const quoteMissing = buildLiveResearchReview({
  id: 'research-review-3', topic: 'Market demand',
  createdAt: '2026-11-22T00:00:00.000Z', sources,
  candidates: [{ claim: 'Demand is increasing.', evidence: [
    { sourceUrl: sources[0].url, evidenceQuote: 'This quote is invented and absent from the retrieved source.', supportsClaim: true, contradictsClaim: false, relevance: 1 },
    { sourceUrl: sources[1].url, evidenceQuote: 'This other invented quote is absent too.', supportsClaim: true, contradictsClaim: false, relevance: 1 },
  ] }],
});
assert.equal(quoteMissing.claims[0].assessment, 'insufficient');
assert.equal(quoteMissing.claims[0].independentSourceCount, 0);

const irrelevantQuotes = buildLiveResearchReview({
  id: 'research-review-4', topic: 'Market demand',
  createdAt: '2026-11-22T00:00:00.000Z', sources,
  candidates: [{ claim: 'Quantum satellites discovered ocean planets.', evidence: [
    { sourceUrl: sources[0].url, evidenceQuote: 'customer demand increased by twelve percent.', supportsClaim: true, contradictsClaim: false, relevance: 1 },
    { sourceUrl: sources[1].url, evidenceQuote: 'independent sales data shows demand increased.', supportsClaim: true, contradictsClaim: false, relevance: 1 },
  ] }],
});
assert.equal(irrelevantQuotes.claims[0].assessment, 'insufficient');
assert.equal(irrelevantQuotes.claims[0].independentSourceCount, 0);

const polaritySources: ResearchSource[] = [
  { title: 'Polarity source A', url: 'https://polarity-a.example/report', publishedDate: '2026-11-20T00:00:00.000Z', content: 'Demand is not increasing this quarter.' },
  { title: 'Polarity source B', url: 'https://polarity-b.example/report', publishedDate: '2026-11-21T00:00:00.000Z', content: 'Demand is not increasing in this period.' },
];
const reversedPolarity = buildLiveResearchReview({
  id: 'research-review-5', topic: 'Demand', createdAt: '2026-11-22T00:00:00.000Z',
  sources: polaritySources,
  candidates: [{ claim: 'Demand is increasing.', evidence: polaritySources.map(source => ({
    sourceUrl: source.url, evidenceQuote: source.content,
    supportsClaim: true, contradictsClaim: false, relevance: 1,
  })) }],
});
assert.equal(reversedPolarity.claims[0].assessment, 'insufficient');
assert.equal(reversedPolarity.claims[0].independentSourceCount, 0);

const explicitContradiction = buildLiveResearchReview({
  id: 'research-review-6', topic: 'Demand', createdAt: '2026-11-22T00:00:00.000Z',
  sources: polaritySources,
  candidates: [{ claim: 'Demand is increasing.', evidence: polaritySources.map(source => ({
    sourceUrl: source.url, evidenceQuote: source.content,
    supportsClaim: false, contradictsClaim: true, relevance: 1,
  })) }],
});
assert.equal(explicitContradiction.claims[0].assessment, 'insufficient');
assert.equal(explicitContradiction.claims[0].contradictingSources.length, 2);

const matchingNegativeClaim = buildLiveResearchReview({
  id: 'research-review-7', topic: 'Demand', createdAt: '2026-11-22T00:00:00.000Z',
  sources: polaritySources,
  candidates: [{ claim: 'Demand is not increasing.', evidence: polaritySources.map(source => ({
    sourceUrl: source.url, evidenceQuote: source.content,
    supportsClaim: true, contradictsClaim: false, relevance: 1,
  })) }],
});
assert.equal(matchingNegativeClaim.claims[0].assessment, 'corroborated');

const syndicatedSources: ResearchSource[] = [
  { title: 'Syndicated original', url: 'https://publisher-one.example/market', publishedDate: '2026-11-20T00:00:00.000Z', content: 'Demand increased by twelve percent across the market.' },
  { title: 'Syndicated copy', url: 'https://publisher-two.example/market', publishedDate: '2026-11-21T00:00:00.000Z', content: '  DEMAND increased by twelve percent across the market.  ' },
];
const syndicatedReview = buildLiveResearchReview({
  id: 'research-review-8', topic: 'Demand', createdAt: '2026-11-22T00:00:00.000Z',
  sources: syndicatedSources,
  candidates: [{ claim: 'Demand increased across the market.', evidence: syndicatedSources.map(source => ({
    sourceUrl: source.url, evidenceQuote: 'increased by twelve percent across the market.',
    supportsClaim: true, contradictsClaim: false, relevance: 1,
  })) }],
});
assert.equal(syndicatedReview.claims[0].assessment, 'insufficient');
assert.equal(syndicatedReview.claims[0].independentSourceCount, 1);

const multiProviderProvenance = buildLiveResearchReview({
  id: 'research-review-9', topic: 'Market demand', createdAt: '2026-11-22T00:00:00.000Z',
  sources: [
    { ...sources[0], retrievedByProviders: ['provider-beta', 'provider-alpha', 'provider-alpha'] },
    sources[1],
  ],
  candidates: [{ claim: 'Demand is increasing.', evidence: [
    { sourceUrl: sources[0].url, evidenceQuote: 'customer demand increased by twelve percent.', supportsClaim: true, contradictsClaim: false, relevance: 0.9 },
    { sourceUrl: sources[1].url, evidenceQuote: 'independent sales data shows demand increased.', supportsClaim: true, contradictsClaim: false, relevance: 0.8 },
  ] }],
});
const multiProviderManifest = JSON.parse(multiProviderProvenance.memoryEntry.content).sourceManifest;
assert.deepEqual(multiProviderManifest.find((item: { url: string }) => item.url === sources[0].url).retrievedByProviders, ['provider-alpha', 'provider-beta']);


const contextSource: ResearchSource = {
  title: 'Contextual report',
  url: 'https://context.example/report',
  publishedDate: '2026-11-20T00:00:00.000Z',
  content: 'Important qualification: figures are preliminary. Demand increased by twelve percent. However, the sample excludes rural customers and should not be generalized.',
};
const contextReview = buildLiveResearchReview({
  id: 'research-context-1', topic: 'Demand', createdAt: '2026-11-22T00:00:00.000Z',
  sources: [contextSource],
  candidates: [{ claim: 'Demand increased by twelve percent.', evidence: [{
    sourceUrl: contextSource.url,
    evidenceQuote: 'Demand increased by twelve percent.',
    supportsClaim: true, contradictsClaim: false, relevance: 1,
  }] }],
});
assert.equal(contextReview.claims[0].contextualEvidence.length, 1);
assert.match(contextReview.claims[0].contextualEvidence[0].contextBefore, /figures are preliminary/);
assert.match(contextReview.claims[0].contextualEvidence[0].contextAfter, /sample excludes rural customers/);

const repeatedQuoteSource: ResearchSource = {
  ...contextSource,
  url: 'https://context.example/repeated',
  content: 'Demand increased by twelve percent. An editor repeated this: Demand increased by twelve percent.',
};
const ambiguousContextReview = buildLiveResearchReview({
  id: 'research-context-2', topic: 'Demand', createdAt: '2026-11-22T00:00:00.000Z',
  sources: [repeatedQuoteSource],
  candidates: [{ claim: 'Demand increased by twelve percent.', evidence: [{
    sourceUrl: repeatedQuoteSource.url,
    evidenceQuote: 'Demand increased by twelve percent.',
    supportsClaim: true, contradictsClaim: false, relevance: 1,
  }] }],
});
assert.equal(ambiguousContextReview.claims[0].assessment, 'insufficient');
assert.equal(ambiguousContextReview.claims[0].contextualEvidence.length, 0);


const repeatedClaimQuoteSource: ResearchSource = {
  title: 'Repeated quotation',
  url: 'https://repeat.example/report',
  publishedDate: '2026-11-20T00:00:00.000Z',
  content: 'Context A: demand increased this quarter. Context B: demand increased this quarter.',
};
const repeatedQuoteReview = buildLiveResearchReview({
  id: 'research-review-10', topic: 'Demand', createdAt: '2026-11-22T00:00:00.000Z',
  sources: [repeatedClaimQuoteSource],
  candidates: [{ claim: 'Demand increased this quarter.', evidence: [{
    sourceUrl: repeatedClaimQuoteSource.url,
    evidenceQuote: 'demand increased this quarter.',
    supportsClaim: true, contradictsClaim: false, relevance: 1,
  }] }],
});
const repeatedQuoteMemory = JSON.parse(repeatedQuoteReview.memoryEntry.content);
assert.equal(repeatedQuoteMemory.claims[0].contextualEvidence.length, 0);
assert.equal(repeatedQuoteMemory.claims[0].assessment, 'insufficient');


const caveatSource: ResearchSource = {
  title: 'Caveated estimate',
  url: 'https://caveat.example/report',
  publishedDate: '2026-11-20T00:00:00.000Z',
  content: 'Preliminary estimate: The figures are not independently audited. Demand increased this quarter, subject to seasonal effects.',
};
const caveatReview = buildLiveResearchReview({
  id: 'research-review-11', topic: 'Demand', createdAt: '2026-11-22T00:00:00.000Z',
  sources: [caveatSource],
  candidates: [{ claim: 'Demand increased this quarter.', evidence: [{
    sourceUrl: caveatSource.url,
    evidenceQuote: 'Demand increased this quarter,',
    supportsClaim: true, contradictsClaim: false, relevance: 1,
  }] }],
});
const caveatContext = caveatReview.claims[0].contextualEvidence[0];
assert.ok(caveatContext.contextFlags.includes('qualification'));
assert.ok(caveatContext.contextFlags.includes('nearby_negation'));
assert.ok(caveatContext.contextFlags.includes('exception_or_contrast'));
assert.equal(caveatReview.claims[0].assessment, 'insufficient');

const reconciliationReview = buildLiveResearchReview({
  id: 'research-review-reconciliation', topic: 'Retail sales', createdAt: '2026-11-22T00:00:00.000Z',
  sources: [
    { title: 'Alpha', url: 'https://alpha.example/q3', publishedDate: '2026-11-20T00:00:00.000Z', content: 'Retail sales increased by 12 percent in Q3 among surveyed retailers.' },
    { title: 'Beta', url: 'https://beta.example/q3', publishedDate: '2026-11-21T00:00:00.000Z', content: 'Retail sales decreased by 4 percent in Q3 among surveyed retailers.' },
  ],
  candidates: [{
    claim: 'Retail sales are increasing.',
    evidence: [],
    reconciliationAssertions: [
      { id: 'alpha-q3', sourceUrl: 'https://alpha.example/q3', evidenceQuote: 'Retail sales increased by 12 percent in Q3 among surveyed retailers.', metricKey: 'retail sales', direction: 'increase', unit: 'percent', period: 'Q3', population: 'surveyed retailers' },
      { id: 'beta-q3', sourceUrl: 'https://beta.example/q3', evidenceQuote: 'Retail sales decreased by 4 percent in Q3 among surveyed retailers.', metricKey: 'retail sales', direction: 'decrease', unit: 'percent', period: 'Q3', population: 'surveyed retailers' },
    ],
  }],
});
assert.equal(reconciliationReview.claims[0].assessment, 'insufficient');
assert.equal(reconciliationReview.claims[0].reconciliation?.comparisons[0].status, 'contradiction_candidate');
assert.equal(reconciliationReview.claims[0].reconciliation?.unresolvedCount, 1);
const storedReconciliation = JSON.parse(reconciliationReview.memoryEntry.content);
assert.equal(storedReconciliation.claims[0].reconciliation.comparisons[0].status, 'contradiction_candidate');
assert.match(storedReconciliation.claims[0].reconciliation.disclaimer, /not independently proven/);
assert.match(storedReconciliation.claims[0].reconciliation.comparisons[0].identityFingerprint, /^[a-f0-9]{64}$/);
