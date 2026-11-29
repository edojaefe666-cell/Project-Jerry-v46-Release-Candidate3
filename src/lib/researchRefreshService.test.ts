import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLiveResearchReview } from './researchReviewPipeline.ts';
import { runOwnerResearchRefresh, type ResearchRefreshServiceDependencies } from './researchRefreshService.ts';
import type { MemoryEntry } from './types.ts';
import type { ResearchSource } from './liveResearch.ts';

const sources: ResearchSource[] = [
  { title: 'Alpha', url: 'https://alpha.example/report', publishedDate: '2026-11-20T00:00:00.000Z', content: 'Demand evidence alpha' },
  { title: 'Beta', url: 'https://beta.example/report', publishedDate: '2026-11-21T00:00:00.000Z', content: 'Demand evidence beta' },
];
const annotations = { text: JSON.stringify({ claims: [{ claim: 'Demand is rising.', evidence: [
  { sourceUrl: sources[0].url, supportsClaim: true, contradictsClaim: false, relevance: 0.9 },
  { sourceUrl: sources[1].url, supportsClaim: true, contradictsClaim: false, relevance: 0.9 },
] }] }), provider: 'test', model: 'test-model' };
const previous = buildLiveResearchReview({
  id: 'ignored', topic: 'Market demand', createdAt: '2026-11-22T00:00:00.000Z',
  candidates: [{ claim: 'Demand is rising.', evidence: sources.map(source => ({
    sourceUrl: source.url, supportsClaim: true, contradictsClaim: false, relevance: 0.9,
  })) }], sources,
}).memoryEntry;
const input = {
  ownerUid: 'owner-1', ownerEmail: 'owner@example.invalid', previousReview: previous,
  topic: 'Market demand', refreshedReviewId: 'request-refresh-1',
  refreshedAt: '2026-11-29T00:00:00.000Z',
};
function harness(overrides: Partial<ResearchRefreshServiceDependencies> = {}) {
  const persisted: MemoryEntry[] = [];
  const calls: string[] = [];
  const dependencies: ResearchRefreshServiceDependencies = {
    assertProviderSpend: () => { calls.push('spend'); },
    reserveProviderOperation: async uid => { calls.push('reserve:' + uid); },
    retrieveSources: async topic => { calls.push('retrieve:' + topic); return sources; },
    generateClaimAnnotations: async ({ ownerUid }) => { calls.push('generate:' + ownerUid); return annotations; },
    isEmergencyStopped: () => false,
    persistForOwner: async (uid, email, entry) => {
      assert.equal(uid, input.ownerUid); assert.equal(email, input.ownerEmail);
      calls.push('persist:' + entry.tags.includes('research-refresh'));
      persisted.push(entry); return entry;
    },
    ...overrides,
  };
  return { dependencies, persisted, calls };
}

test('refresh uses owner-scoped review pipeline and appends a separate comparison', async () => {
  const h = harness();
  const oldContent = previous.content;
  const result = await runOwnerResearchRefresh(input, h.dependencies);
  assert.equal(previous.content, oldContent);
  assert.equal(result.refreshedReview.area, 'knowledge_experience');
  assert.equal(result.comparison.tags.includes('research-refresh'), true);
  assert.equal(JSON.parse(result.comparison.content).previousReviewId, previous.id);
  assert.equal(JSON.parse(result.comparison.content).refreshedReviewId, result.refreshedReview.id);
  assert.equal(h.persisted.length, 2);
  assert.equal(h.persisted[0].tags.includes('research-refresh'), false);
  assert.equal(h.persisted[1].tags.includes('research-refresh'), true);
  assert.equal(result.modelUsed, 'test:test-model');
});

test('emergency stop after refreshed snapshot blocks comparison persistence', async () => {
  let checks = 0;
  const h = harness({ isEmergencyStopped: () => ++checks >= 5 });
  await assert.rejects(runOwnerResearchRefresh(input, h.dependencies), /emergency stop/i);
  assert.equal(h.persisted.length, 1);
  assert.equal(h.persisted[0].tags.includes('research-refresh'), false);
});

test('rejects non-research prior entries before spending or retrieval', async () => {
  const h = harness();
  const invalid = { ...previous, tags: ['lesson'] };
  await assert.rejects(runOwnerResearchRefresh({ ...input, previousReview: invalid }, h.dependencies), /previously stored research review/i);
  assert.deepEqual(h.calls, []);
});
