import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGscDailyOpportunityFeed, gscDeduplicationKey, GscDailyCandidate } from './gscDailyOpportunityEngine.ts';

const now = '2026-12-01T12:00:00.000Z';
function candidate(id: string, overrides: Partial<GscDailyCandidate> = {}): GscDailyCandidate {
  return {
    opportunity: {
      id, title: 'Workflow software for small teams',
      customerProblem: 'Teams need a low-cost workflow tool', market: 'Worldwide',
      offerType: 'software', salesModel: 'affiliate',
      evidence: [{ source: 'https://research.example/source', observedAt: '2026-12-01T10:00:00.000Z', confidence: 0.9 }],
      currency: 'USD', approvalStatus: 'approved', nextAction: 'Verify program terms'
    },
    customerSegment: 'small teams', countryCode: 'US', compliance: 'verified',
    estimatedRevenueMinor: 10000, estimatedCostMinor: 3000, currency: 'USD',
    ...overrides
  };
}

test('ranks fresh, positive-contribution, compliance-verified opportunities without granting execution', () => {
  const feed = buildGscDailyOpportunityFeed([candidate('gsc-a')], now);
  assert.equal(feed.qualified.length, 1);
  assert.equal(feed.qualified[0].estimatedContributionMinor, 7000);
  assert.equal(feed.qualified[0].score > 0, true);
  assert.equal(feed.qualified[0].executionAuthorized, false);
  assert.equal(feed.needsReview.length, 0);
});

test('deduplicates semantically identical offers within a feed', () => {
  const first = candidate('gsc-a');
  const duplicate = candidate('gsc-b');
  assert.equal(gscDeduplicationKey(first), gscDeduplicationKey(duplicate));
  const feed = buildGscDailyOpportunityFeed([first, duplicate], now);
  assert.equal(feed.qualified.length, 1);
  assert.equal(feed.duplicatesRemoved, 1);
});

test('routes compliance uncertainty, stale evidence and negative economics to review', () => {
  const uncertain = candidate('gsc-review', { compliance: 'review_required' });
  const stale = candidate('gsc-stale', { opportunity: {
    ...candidate('unused').opportunity,
    title: 'Legacy workflow software for small teams',
    evidence: [{source:'https://research.example/old', observedAt:'2026-10-01T00:00:00.000Z', confidence:0.95}]
  }});
  const unprofitable = candidate('gsc-loss', { opportunity: { ...candidate('unused').opportunity, title: 'Loss-making workflow software offer' }, estimatedRevenueMinor: 1000, estimatedCostMinor: 1200 });
  const feed = buildGscDailyOpportunityFeed([uncertain, stale, unprofitable], now);
  assert.equal(feed.needsReview.length, 3);
});

test('blocked compliance remains blocked and never appears in qualified feed', () => {
  const feed = buildGscDailyOpportunityFeed([candidate('gsc-blocked', { compliance: 'blocked' })], now);
  assert.equal(feed.blocked.length, 1);
  assert.equal(feed.qualified.length, 0);
});

test('rejects malformed economics, currency, compliance and future evidence', () => {
  assert.throws(() => buildGscDailyOpportunityFeed([candidate('bad', { estimatedCostMinor: -1 })], now), /Economics/);
  assert.throws(() => buildGscDailyOpportunityFeed([candidate('bad-currency', { currency: 'US' })], now), /Economics/);
  assert.throws(() => buildGscDailyOpportunityFeed([candidate('bad-compliance', { compliance: 'maybe' as GscDailyCandidate['compliance'] })], now), /Compliance/);
  const future = candidate('future', { opportunity: {
    ...candidate('unused').opportunity,
    evidence: [{source:'https://research.example/future', observedAt:'2026-12-02T00:00:00.000Z', confidence:0.8}]
  }});
  assert.throws(() => buildGscDailyOpportunityFeed([future], now), /future/);
});
