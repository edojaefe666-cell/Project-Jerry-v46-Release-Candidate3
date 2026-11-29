import test from 'node:test';
import assert from 'node:assert/strict';
import { runOwnerResearchReview, type ResearchReviewServiceDependencies } from './researchReviewService.ts';
import type { MemoryEntry } from './types.ts';
import type { ResearchSource } from './liveResearch.ts';

const sources: ResearchSource[] = [
  { title: 'Source A', url: 'https://alpha.example/report', publishedDate: '2026-11-20T00:00:00.000Z', content: 'Evidence A: customer demand increased by twelve percent.' },
  { title: 'Source B', url: 'https://beta.example/report', publishedDate: '2026-11-21T00:00:00.000Z', content: 'Evidence B: independent sales data confirms rising demand.' },
];
const generated = { text: JSON.stringify({ claims: [{ claim: 'Demand is rising.', evidence: [
  { sourceUrl: sources[0].url, evidenceQuote: 'customer demand increased by twelve percent.', supportsClaim: true, contradictsClaim: false, relevance: 0.9 },
  { sourceUrl: sources[1].url, evidenceQuote: 'independent sales data confirms rising demand.', supportsClaim: true, contradictsClaim: false, relevance: 0.8 },
] }] }), provider: 'test-provider', model: 'test-model' };
function harness(overrides: Partial<ResearchReviewServiceDependencies> = {}) {
  const calls: string[] = [];
  let savedOwner: string | null = null;
  let savedEmail: string | null = null;
  const dependencies: ResearchReviewServiceDependencies = {
    assertProviderSpend: () => { calls.push('spend-check'); },
    reserveProviderOperation: async uid => { calls.push('reserve:' + uid); },
    retrieveSources: async topic => { calls.push('retrieve:' + topic); return sources; },
    generateClaimAnnotations: async ({ ownerUid }) => { calls.push('generate:' + ownerUid); return generated; },
    isEmergencyStopped: () => false,
    persistForOwner: async (uid, email, entry) => {
      calls.push('persist:' + uid); savedOwner = uid; savedEmail = email; return entry;
    },
    ...overrides,
  };
  return { dependencies, calls, savedOwner: () => savedOwner, savedEmail: () => savedEmail };
}
const input = {
  ownerUid: 'authenticated-owner-1', ownerEmail: 'owner@example.invalid',
  topic: 'Market demand', id: 'research-review-test-1', createdAt: '2026-11-22T00:00:00.000Z',
};

test('research review persists only to authenticated owner and preserves evidence assessment', async () => {
  const h = harness();
  const result = await runOwnerResearchReview(input, h.dependencies);
  assert.equal(h.savedOwner(), input.ownerUid);
  assert.equal(h.savedEmail(), input.ownerEmail);
  assert.equal(result.review.claims[0].assessment, 'corroborated');
  assert.equal(result.memoryEntry.area, 'knowledge_experience');
  assert.equal(result.modelUsed, 'test-provider:test-model');
  assert.deepEqual(h.calls, ['spend-check', 'reserve:' + input.ownerUid, 'retrieve:Market demand', 'generate:' + input.ownerUid, 'persist:' + input.ownerUid]);
});

test('missing authenticated owner is rejected before provider or storage actions', async () => {
  const h = harness();
  await assert.rejects(runOwnerResearchReview({ ...input, ownerUid: '' }, h.dependencies), /authenticated owner/i);
  assert.deepEqual(h.calls, []);
});

test('provider spend policy failure prevents retrieval, model calls and persistence', async () => {
  const h = harness({ assertProviderSpend: () => { throw new Error('Provider spend disabled'); } });
  await assert.rejects(runOwnerResearchReview(input, h.dependencies), /spend disabled/i);
  assert.deepEqual(h.calls, []);
  assert.equal(h.savedOwner(), null);
});

test('emergency stop before work prevents provider reservation and persistence', async () => {
  const h = harness({ isEmergencyStopped: () => true });
  await assert.rejects(runOwnerResearchReview(input, h.dependencies), /emergency stop/i);
  assert.deepEqual(h.calls, []);
  assert.equal(h.savedOwner(), null);
});

test('emergency stop after model generation prevents memory persistence', async () => {
  let checks = 0;
  const h = harness({ isEmergencyStopped: () => ++checks >= 4 });
  await assert.rejects(runOwnerResearchReview(input, h.dependencies), /emergency stop/i);
  assert.equal(h.savedOwner(), null);
  assert.ok(!h.calls.some(call => call.startsWith('persist:')));
});

test('empty retrieval and malformed model output never persist memory', async () => {
  const noSources = harness({ retrieveSources: async () => [] });
  await assert.rejects(runOwnerResearchReview(input, noSources.dependencies), /No usable source extracts/);
  assert.equal(noSources.savedOwner(), null);
  const malformed = harness({ generateClaimAnnotations: async () => ({ ...generated, text: 'not-json' }) });
  await assert.rejects(runOwnerResearchReview(input, malformed.dependencies));
  assert.equal(malformed.savedOwner(), null);
});

test('model output cannot select another owner for generation or persistence', async () => {
  const h = harness({
    generateClaimAnnotations: async ({ ownerUid }) => { assert.equal(ownerUid, input.ownerUid); return generated; },
    persistForOwner: async (uid, email, entry: MemoryEntry) => {
      assert.equal(uid, input.ownerUid); assert.equal(email, input.ownerEmail); return entry;
    },
  });
  await runOwnerResearchReview(input, h.dependencies);
});
console.log('researchReviewService tests passed');

test('identical evidence refreshed at different times creates distinct immutable snapshots', async () => {
  const ids: string[] = [];
  const h = harness({
    persistForOwner: async (_uid, _email, entry) => { ids.push(entry.id); return entry; },
  });
  await runOwnerResearchReview(input, h.dependencies);
  await runOwnerResearchReview({ ...input, id: 'a-new-request-id', createdAt: '2026-11-23T00:00:00.000Z' }, h.dependencies);
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1]);
  assert.match(ids[0], /^research-[a-f0-9]{64}$/);
});

test('multi-provider outcomes are returned and persisted with owner research memory', async () => {
  const retrievalSummary = {
    providersAttempted: ['provider-alpha', 'provider-beta'],
    providersSucceeded: ['provider-alpha'],
    providerFailures: [{ providerId: 'provider-beta', reason: 'provider_request_failed' as const }],
  };
  let persisted: MemoryEntry | null = null;
  const h = harness({
    retrieveSources: async () => ({
      query: 'Market demand',
      sources,
      ...retrievalSummary,
    }),
    persistForOwner: async (_uid, _email, entry) => { persisted = entry; return entry; },
  });
  const result = await runOwnerResearchReview(input, h.dependencies);
  assert.deepEqual(result.retrievalSummary, retrievalSummary);
  assert.deepEqual(JSON.parse((persisted as MemoryEntry).content).retrievalSummary, retrievalSummary);
});

test('threads exact search and hosted-model authorization hooks through the review pipeline', async () => {
  const events:string[]=[];
  const h=harness({
    beforeResearchProviderRequest:async providerId=>{events.push('search:'+providerId);},
    reserveAuthorizedModelOperation:async input=>{events.push('model:'+input.provider+':'+input.model+':'+input.estimatedCostMicroUsd);},
    retrieveSources:async (_topic,_signal,before)=>{await before?.('tavily');return sources;},
    generateClaimAnnotations:async input=>{await input.reserveAuthorizedOperation?.('openai','gpt-test',1234);return generated;},
  });
  await runOwnerResearchReview(input,h.dependencies);
  assert.deepEqual(events,['search:tavily','model:openai:gpt-test:1234']);
});
