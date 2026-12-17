import test from 'node:test';
import assert from 'node:assert/strict';
import { buildResearchMemoryEntry } from './researchMemory.ts';
import { planResearchRefreshSchedule } from './researchRefreshScheduler.ts';
import type { FactVerificationResult } from './researchEvidence.ts';

const claim = (assessment: FactVerificationResult['assessment']): FactVerificationResult => ({
  claim: 'A testable market claim', assessment, confidence: 'low',
  supportingSources: [], contradictingSources: [], supportingSourceUrls: [], contradictingSourceUrls: [],
  independentSourceCount: 0, staleSourceCount: 0, reasons: [], contextualEvidence: [],
});
function review(id: string, topic: string, reviewedAt: string, assessments: FactVerificationResult['assessment'][] = ['corroborated']) {
  return buildResearchMemoryEntry({
    id, topic, createdAt: reviewedAt, claims: assessments.map(claim),
    sources: [{ title: 'Source', url: 'https://example.test/report', publishedDate: reviewedAt, content: 'Evidence extract' }],
  });
}

test('schedules due reviews using evidence-sensitive freshness windows', () => {
  const result = planResearchRefreshSchedule({
    entries: [
      review('routine', 'Routine topic', '2026-10-20T00:00:00.000Z'),
      review('weak', 'Weak topic', '2026-11-10T00:00:00.000Z', ['insufficient']),
      review('conflict', 'Conflict topic', '2026-11-20T00:00:00.000Z', ['conflicted']),
    ],
    asOf: '2026-11-29T00:00:00.000Z',
  });
  assert.deepEqual(result.due.map(item => item.reviewId), ['conflict', 'weak', 'routine']);
  assert.deepEqual(result.due.map(item => item.priority), ['critical', 'high', 'normal']);
  assert.equal(result.due[0].freshnessWindowDays, 7);
});

test('keeps only the latest snapshot for each normalized topic', () => {
  const result = planResearchRefreshSchedule({
    entries: [
      review('older', 'Market Demand', '2026-10-01T00:00:00.000Z'),
      review('newer', ' market   demand ', '2026-11-20T00:00:00.000Z'),
    ],
    asOf: '2026-11-29T00:00:00.000Z',
  });
  assert.equal(result.due.length, 0);
  assert.equal(result.skipped.length, 0);
});

test('deduplicates in-flight work and enforces a bounded batch', () => {
  const entries = [
    review('a', 'Topic A', '2026-10-01T00:00:00.000Z', ['conflicted']),
    review('b', 'Topic B', '2026-10-01T00:00:00.000Z', ['insufficient']),
    review('c', 'Topic C', '2026-10-01T00:00:00.000Z'),
  ];
  const result = planResearchRefreshSchedule({
    entries, asOf: '2026-11-29T00:00:00.000Z', maxItems: 1, inFlightReviewIds: ['a'],
  });
  assert.equal(result.due.length, 1);
  assert.equal(result.due[0].reviewId, 'b');
  assert.ok(result.deferred.some(item => item.reviewId === 'a' && item.reason.includes('in flight')));
  assert.ok(result.deferred.some(item => item.reviewId === 'c' && item.reason.includes('batch limit')));
});

test('rejects invalid limits and timestamps and safely skips malformed or future reviews', () => {
  assert.throws(() => planResearchRefreshSchedule({ entries: [], asOf: 'bad' }), /reference time/);
  assert.throws(() => planResearchRefreshSchedule({ entries: [], asOf: '2026-11-29T00:00:00Z', maxItems: 0 }), /batch limit/);
  const future = review('future', 'Future', '2026-12-01T00:00:00.000Z');
  const malformed = { ...future, id: 'bad', content: '{not-json' };
  const result = planResearchRefreshSchedule({
    entries: [future, malformed], asOf: '2026-11-29T00:00:00.000Z',
  });
  assert.ok(result.skipped.some(item => item.reviewId === 'future' && item.reason.includes('future')));
  assert.ok(result.skipped.some(item => item.reviewId === 'bad' && item.reason.includes('valid stored')));
});

test('emits stable idempotency keys for repeated planning of the same snapshot', () => {
  const input = { entries: [review('stable', 'Stable topic', '2026-10-01T00:00:00.000Z')], asOf: '2026-11-29T00:00:00Z' };
  assert.equal(planResearchRefreshSchedule(input).due[0].idempotencyKey,
    planResearchRefreshSchedule(input).due[0].idempotencyKey);
});
