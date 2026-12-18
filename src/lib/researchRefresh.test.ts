import test from 'node:test';
import assert from 'node:assert/strict';
import { buildResearchMemoryEntry } from './researchMemory.ts';
import { buildResearchRefreshComparison } from './researchRefresh.ts';
import type { FactVerificationResult } from './researchEvidence.ts';

const claim = (text: string, assessment: FactVerificationResult['assessment']): FactVerificationResult => ({
  claim: text, assessment, confidence: assessment === 'corroborated' ? 'moderate' : 'low',
  supportingSources: [], contradictingSources: [], supportingSourceUrls: [], contradictingSourceUrls: [],
  independentSourceCount: 0, staleSourceCount: 0, reasons: [], contextualEvidence: [],
});
const makeReview = (id: string, sources: Array<{ title: string; url: string; publishedDate: string | null; content: string }>,
  claims: FactVerificationResult[], createdAt: string,
  retrieval?: { attempted: string[]; succeeded: string[] }) => {
  const entry = buildResearchMemoryEntry({ id, topic: 'Regional demand', createdAt, claims, sources });
  if (!retrieval) return entry;
  const record = JSON.parse(entry.content);
  record.retrievalSummary = {
    providersAttempted: retrieval.attempted,
    providersSucceeded: retrieval.succeeded,
    providerFailures: retrieval.attempted.filter(id => !retrieval.succeeded.includes(id))
      .map(providerId => ({ providerId, reason: 'provider_request_failed' })),
  };
  record.sourceManifest = record.sourceManifest.map((source: Record<string, unknown>, index: number) => ({
    ...source, retrievedByProviders: [retrieval.succeeded[index % Math.max(1, retrieval.succeeded.length)]].filter(Boolean),
  }));
  return { ...entry, content: JSON.stringify(record) };
};
const oldSources = [
  { title: 'Market report', url: 'https://alpha.example/report', publishedDate: '2026-11-01', content: 'Original market size' },
  { title: 'Industry data', url: 'https://beta.example/data', publishedDate: '2026-11-02', content: 'Original industry data' },
];
const newSources = [
  { ...oldSources[0], content: 'Updated market size' },
  { title: 'New survey', url: 'https://gamma.example/survey', publishedDate: '2026-11-20', content: 'New survey extract' },
];
const oldClaims = [claim('Demand is increasing.', 'corroborated'), claim('Revenue will double.', 'insufficient')];
const newClaims = [claim('Demand is increasing.', 'conflicted'), claim('New customers prefer mobile.', 'insufficient')];

test('compares source versions and claims while preserving both original snapshots', () => {
  const previous = makeReview('review-old', oldSources, oldClaims, '2026-11-10T00:00:00.000Z');
  const refreshed = makeReview('review-new', newSources, newClaims, '2026-11-25T00:00:00.000Z');
  const previousContent = previous.content;
  const refreshedContent = refreshed.content;
  const comparison = buildResearchRefreshComparison({
    previous, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  });
  const report = JSON.parse(comparison.content);
  assert.equal(report.recordType, 'research_refresh_comparison');
  assert.equal(report.previousReviewId, 'review-old');
  assert.equal(report.refreshedReviewId, 'review-new');
  assert.deepEqual(report.sourceChanges.map((item: { status: string }) => item.status).sort(),
    ['changed', 'missing', 'new']);
  assert.deepEqual(report.claimChanges.map((item: { status: string }) => item.status).sort(),
    ['assessment_changed', 'new_claim', 'no_longer_observed']);
  assert.equal(comparison.area, 'knowledge_experience');
  assert.ok(comparison.tags.includes('research-refresh'));
  assert.equal(previous.content, previousContent);
  assert.equal(refreshed.content, refreshedContent);
});

test('reports unchanged source content independently of metadata changes', () => {
  const previous = makeReview('review-a', [oldSources[0]], [oldClaims[0]], '2026-11-10T00:00:00.000Z');
  const refreshed = makeReview('review-b', [{
    ...oldSources[0], title: 'Revised title', publishedDate: '2026-11-05',
  }], [claim('Demand is increasing.', 'corroborated')], '2026-11-25T00:00:00.000Z');
  const report = JSON.parse(buildResearchRefreshComparison({
    previous, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  }).content);
  assert.equal(report.sourceChanges[0].status, 'unchanged');
  assert.equal(report.sourceChanges[0].titleChanged, true);
  assert.equal(report.sourceChanges[0].publicationDateChanged, true);
  assert.equal(report.claimChanges[0].status, 'unchanged');
});

test('produces deterministic append-only identity and rejects invalid comparisons', () => {
  const previous = makeReview('review-a', oldSources, oldClaims, '2026-11-10T00:00:00.000Z');
  const refreshed = makeReview('review-b', newSources, newClaims, '2026-11-25T00:00:00.000Z');
  const input = { previous, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z' };
  assert.equal(buildResearchRefreshComparison(input).id, buildResearchRefreshComparison(input).id);
  assert.equal(JSON.parse(buildResearchRefreshComparison({ ...input, refreshed: previous }).content).refreshedReviewId, previous.id);
  assert.throws(() => buildResearchRefreshComparison({ ...input, refreshed: { ...previous, content: previous.content + ' ' } }), /identity collision/);
  assert.throws(() => buildResearchRefreshComparison({ ...input, refreshedAt: 'invalid' }), /timestamp/);
  const wrongTopic = makeReview('review-c', newSources, newClaims, '2026-11-25T00:00:00.000Z');
  const changedTopic = { ...wrongTopic, content: wrongTopic.content.replace('Regional demand', 'Different topic') };
  assert.throws(() => buildResearchRefreshComparison({ ...input, refreshed: changedTopic }), /topic/);
  assert.throws(() => buildResearchRefreshComparison({ ...input, previous: { ...previous, content: '{bad json' } }), /JSON/);
});

test('rejects duplicate normalized claim keys rather than making ambiguous matches', () => {
  const previous = makeReview('review-a', oldSources, [
    claim('Demand is increasing.', 'corroborated'),
    claim('DEMAND is increasing!', 'insufficient'),
  ], '2026-11-10T00:00:00.000Z');
  const refreshed = makeReview('review-b', newSources, newClaims, '2026-11-25T00:00:00.000Z');
  assert.throws(() => buildResearchRefreshComparison({
    previous, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  }), /duplicate normalized claims/);
});

function claimWithConflict(
  text: string,
  leftAssertionId: string,
  rightAssertionId: string,
  status: 'contradiction_candidate' | 'value_disagreement_candidate',
  identityFingerprint?: string,
): FactVerificationResult {
  return {
    ...claim(text, 'conflicted'),
    reconciliation: {
      acceptedAssertionIds: [leftAssertionId, rightAssertionId],
      rejectedAssertionIds: [],
      comparisons: [{
        leftAssertionId, rightAssertionId, status,
        ...(identityFingerprint ? { identityFingerprint } : {}),
        reason: status === 'contradiction_candidate'
          ? 'Opposing directions share the same declared scope.'
          : 'Reported values differ within the declared scope.',
      }],
      unresolvedCount: 1,
      disclaimer: 'Structured assertion triage only; no semantic entailment or source authenticity is proven.',
    },
  };
}

test('tracks new and recurring contradiction candidates across refreshes', () => {
  const previous = makeReview('review-conflict-old', oldSources, [
    claimWithConflict('Demand is increasing.', 'demand-alpha', 'demand-beta', 'contradiction_candidate'),
  ], '2026-11-10T00:00:00.000Z');
  const refreshed = makeReview('review-conflict-new', newSources, [
    claimWithConflict('Demand is increasing.', 'demand-alpha', 'demand-beta', 'value_disagreement_candidate'),
    claimWithConflict('Revenue is stable.', 'revenue-alpha', 'revenue-beta', 'contradiction_candidate'),
  ], '2026-11-25T00:00:00.000Z');
  const report = JSON.parse(buildResearchRefreshComparison({
    previous, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  }).content);
  assert.deepEqual(report.conflictChanges.map((item: { status: string }) => item.status),
    ['recurring_candidate', 'new_candidate']);
  assert.equal(report.conflictChanges[0].previousStatus, 'contradiction_candidate');
  assert.equal(report.conflictChanges[0].currentStatus, 'value_disagreement_candidate');
  assert.equal(report.conflictChanges[1].currentStatus, 'contradiction_candidate');
});

test('never labels an unobserved prior conflict as resolved', () => {
  const previous = makeReview('review-conflict-old', oldSources, [
    claimWithConflict('Demand is increasing.', 'demand-alpha', 'demand-beta', 'contradiction_candidate'),
  ], '2026-11-10T00:00:00.000Z');
  const refreshed = makeReview('review-conflict-new', newSources, [
    claim('Demand is increasing.', 'corroborated'),
  ], '2026-11-25T00:00:00.000Z');
  const report = JSON.parse(buildResearchRefreshComparison({
    previous, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  }).content);
  assert.equal(report.conflictChanges[0].status, 'not_observed_in_refresh');
  assert.equal(report.conflictChanges[0].currentStatus, null);
  assert.match(report.limitations.join(' '), /never resolved/i);
});

test('compares evidence coverage without treating provider count as publisher independence', () => {
  const previous = makeReview('review-coverage-old', oldSources, oldClaims,
    '2026-11-10T00:00:00.000Z', { attempted: ['tavily'], succeeded: ['tavily'] });
  const refreshed = makeReview('review-coverage-new', newSources, newClaims,
    '2026-11-25T00:00:00.000Z', { attempted: ['tavily', 'brave'], succeeded: ['tavily', 'brave'] });
  const report = JSON.parse(buildResearchRefreshComparison({
    previous, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  }).content);
  assert.equal(report.evidenceCoverageTrend.previous.sourceCount, 2);
  assert.equal(report.evidenceCoverageTrend.current.sourceCount, 2);
  assert.equal(report.evidenceCoverageTrend.previous.distinctPublisherDomains, 2);
  assert.equal(report.evidenceCoverageTrend.current.distinctPublisherDomains, 2);
  assert.equal(report.evidenceCoverageTrend.change.providersSucceeded, 1);
  assert.equal(report.evidenceCoverageTrend.change.distinctPublisherDomains, 0);
  assert.match(report.evidenceCoverageTrend.limitations.join(' '), /not independent publishers/i);
});


function withConflictComparisons(entry: ReturnType<typeof makeReview>, perClaim: number): ReturnType<typeof makeReview> {
  const record = JSON.parse(entry.content);
  record.claims = record.claims.map((item: Record<string, unknown>, claimIndex: number) => ({
    ...item,
    reconciliation: {
      comparisons: Array.from({ length: perClaim }, (_, index) => ({
        leftAssertionId: `left-${claimIndex}-${index}`,
        rightAssertionId: `right-${claimIndex}-${index}`,
        status: 'contradiction_candidate',
        reason: 'Synthetic bounded-test candidate.',
      })),
    },
  }));
  return { ...entry, content: JSON.stringify(record) };
}

test('rejects oversized per-claim and aggregate conflict histories before comparison', () => {
  const refreshed = makeReview('refresh-small', oldSources, [oldClaims[0]], '2026-11-25T00:00:00.000Z');
  const singleClaim = withConflictComparisons(
    makeReview('review-single-heavy', oldSources, [oldClaims[0]], '2026-11-10T00:00:00.000Z'),
    496,
  );
  assert.throws(() => buildResearchRefreshComparison({
    previous: singleClaim, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  }), /too many conflict candidates/);

  const threeClaims = [
    claim('Demand is increasing.', 'conflicted'),
    claim('Revenue is declining.', 'conflicted'),
    claim('Costs are unchanged.', 'conflicted'),
  ];
  const aggregate = withConflictComparisons(
    makeReview('review-aggregate-heavy', oldSources, threeClaims, '2026-11-10T00:00:00.000Z'),
    400,
  );
  assert.throws(() => buildResearchRefreshComparison({
    previous: aggregate, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  }), /review has too many conflict candidates/);
});


test('matches recurring conflicts when model-generated assertion IDs change', () => {
  const fingerprint = 'a'.repeat(64);
  const previous = makeReview('review-stable-old', oldSources, [
    claimWithConflict('Demand is increasing.', 'old-alpha-id', 'old-beta-id', 'contradiction_candidate', fingerprint),
  ], '2026-11-10T00:00:00.000Z');
  const refreshed = makeReview('review-stable-new', newSources, [
    claimWithConflict('Demand is increasing.', 'new-alpha-id', 'new-beta-id', 'value_disagreement_candidate', fingerprint),
  ], '2026-11-25T00:00:00.000Z');
  const report = JSON.parse(buildResearchRefreshComparison({
    previous, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  }).content);
  assert.equal(report.conflictChanges.length, 1);
  assert.equal(report.conflictChanges[0].status, 'recurring_candidate');
  assert.equal(report.conflictChanges[0].identityFingerprint, fingerprint);
  assert.equal(report.conflictChanges[0].leftAssertionId, 'old-alpha-id');
  assert.equal(report.conflictChanges[0].currentLeftAssertionId, 'new-alpha-id');
  assert.equal(report.conflictChanges[0].currentRightAssertionId, 'new-beta-id');
});


test('matches source versions by canonical URL without treating fragments as new sources', () => {
  const previous = makeReview('review-url-old', [oldSources[0]], [oldClaims[0]], '2026-11-10T00:00:00.000Z');
  const refreshed = makeReview('review-url-new', [{
    ...oldSources[0],
    url: 'https://alpha.example/report#updated-section',
    content: oldSources[0].content,
  }], [oldClaims[0]], '2026-11-25T00:00:00.000Z');
  const report = JSON.parse(buildResearchRefreshComparison({
    previous, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  }).content);
  assert.equal(report.sourceChanges.length, 1);
  assert.equal(report.sourceChanges[0].status, 'unchanged');
  assert.equal(report.sourceChanges[0].url, oldSources[0].url);
});

test('rejects duplicate canonical source URLs that differ only by fragment', () => {
  const duplicateSources = [
    oldSources[0],
    { ...oldSources[0], url: oldSources[0].url + '#section-two' },
  ];
  const previous = makeReview('review-url-duplicate', duplicateSources, [oldClaims[0]], '2026-11-10T00:00:00.000Z');
  const refreshed = makeReview('review-url-next', [oldSources[0]], [oldClaims[0]], '2026-11-25T00:00:00.000Z');
  assert.throws(() => buildResearchRefreshComparison({
    previous, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  }), /duplicate canonical source URLs/);
});


test('rejects malformed persisted conflict records instead of silently omitting them', () => {
  const valid = makeReview('review-conflict-malformed', oldSources, [
    claimWithConflict('Demand is increasing.', 'demand-alpha', 'demand-beta', 'contradiction_candidate'),
  ], '2026-11-10T00:00:00.000Z');
  const record = JSON.parse(valid.content);
  record.claims[0].reconciliation.comparisons[0].leftAssertionId = 'invalid id with spaces';
  const malformed = { ...valid, content: JSON.stringify(record) };
  const refreshed = makeReview('review-conflict-next', newSources, [
    claim('Demand is increasing.', 'insufficient'),
  ], '2026-11-25T00:00:00.000Z');
  assert.throws(() => buildResearchRefreshComparison({
    previous: malformed, refreshed, refreshedAt: '2026-11-29T00:00:00.000Z',
  }), /malformed conflict metadata/);
});
