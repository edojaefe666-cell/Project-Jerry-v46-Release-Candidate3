import test from 'node:test';
import assert from 'node:assert/strict';
import { saveOwnerOpportunitySignalTrend } from './opportunitySignalHistoryService.ts';
import type { OwnerOpportunitySignalSnapshot } from './opportunitySignalHistoryService.ts';

const makeSnapshot = (id: string, strength: number): OwnerOpportunitySignalSnapshot => ({
  id, topic: 'SME workflow opportunity', observedAt: '2026-11-20T00:00:00.000Z',
  signals: [{
    signalId: 'workflow-demand', label: 'Workflow demand', category: 'market-demand',
    direction: 'positive', strength, observedAt: '2026-11-20T00:00:00.000Z',
    sourceUrls: ['https://publisher.example/report'], confidence: 'low',
    limitingFactors: ['Customer willingness to pay is unverified'],
  }],
});

test('persists opportunity trends only through the authenticated owner persistence boundary', async () => {
  const writes: Array<{ uid: string; email: string; id: string }> = [];
  const result = await saveOwnerOpportunitySignalTrend({
    ownerUid: 'authenticated-owner-1', ownerEmail: 'owner@example.test',
    previous: makeSnapshot('snapshot-1', 0.2), current: makeSnapshot('snapshot-2', 0.8),
    comparedAt: '2026-11-30T00:00:00.000Z',
  }, {
    isEmergencyStopped: () => false,
    persistForOwner: async (uid, email, entry) => {
      writes.push({ uid, email, id: entry.id });
      return entry;
    },
  });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].uid, 'authenticated-owner-1');
  assert.equal(writes[0].email, 'owner@example.test');
  assert.equal(result.id, writes[0].id);
  assert.match(JSON.parse(result.content).changes[0].status, /strengthened/);
});

test('does not persist when the emergency stop is active or request is aborted', async () => {
  let writes = 0;
  const dependencies = {
    isEmergencyStopped: () => true,
    persistForOwner: async (_uid: string, _email: string, entry: import('./types.ts').MemoryEntry) => {
      writes++;
      return entry;
    },
  };
  const input = {
    ownerUid: 'authenticated-owner-1', ownerEmail: 'owner@example.test',
    previous: makeSnapshot('snapshot-1', 0.2), current: makeSnapshot('snapshot-2', 0.8),
    comparedAt: '2026-11-30T00:00:00.000Z',
  };
  await assert.rejects(() => saveOwnerOpportunitySignalTrend(input, dependencies), /emergency stop/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(() => saveOwnerOpportunitySignalTrend({ ...input, signal: controller.signal }, {
    ...dependencies, isEmergencyStopped: () => false,
  }), /emergency stop/);
  assert.equal(writes, 0);
});
