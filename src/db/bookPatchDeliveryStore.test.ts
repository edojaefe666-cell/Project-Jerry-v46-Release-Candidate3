import test from 'node:test';
import assert from 'node:assert/strict';
import { BookPatchDeliveryStore } from './bookPatchDeliveryStore.ts';

function fakePool(handler: (sql: string, values?: unknown[]) => Promise<{ rows: any[] }>) {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  return {
    calls,
    query: async (sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      return handler(sql, values);
    },
  };
}

test('book review decisions are written with authenticated owner and exact proposal digest', async () => {
  const digest = 'a'.repeat(64);
  const pool = fakePool(async (_sql, values) => ({
    rows: [{
      owner_uid: values?.[0], proposal_id: values?.[1], proposal_sha256: values?.[2],
      decision: values?.[3], decided_at: new Date('2026-11-29T16:00:00.000Z'),
    }],
  }));
  const store = new BookPatchDeliveryStore(pool as any);
  const result = await store.decide('owner-A', 'proposal-A', digest, 'approved_for_code_review');
  assert.equal(result.ownerUid, 'owner-A');
  assert.equal(result.proposalId, 'proposal-A');
  assert.equal(result.proposalSha256, digest);
  assert.equal(result.decision, 'approved_for_code_review');
  assert.deepEqual(pool.calls[0].values, ['owner-A', 'proposal-A', digest, 'approved_for_code_review']);
  assert.match(pool.calls[0].sql, /ON CONFLICT/);
  assert.match(pool.calls[0].sql, /WHERE jerry_book_patch_review_decisions\.proposal_sha256=EXCLUDED\.proposal_sha256/);
});

test('conflicting or stale owner decisions are rejected instead of overwritten', async () => {
  const pool = fakePool(async () => ({ rows: [] }));
  const store = new BookPatchDeliveryStore(pool as any);
  await assert.rejects(
    store.decide('owner-A', 'proposal-A', 'b'.repeat(64), 'rejected'),
    /conflicting or stale owner decision/i,
  );
});

test('review decision history is tenant-scoped and bounded', async () => {
  const pool = fakePool(async (_sql, values) => ({
    rows: [{
      owner_uid: values?.[0], proposal_id: 'proposal-A', proposal_sha256: 'c'.repeat(64),
      decision: 'rejected', decided_at: new Date('2026-11-29T16:00:00.000Z'),
    }],
  }));
  const store = new BookPatchDeliveryStore(pool as any);
  const result = await store.listDecisions('owner-B', 25);
  assert.equal(result.length, 1);
  assert.equal(result[0].ownerUid, 'owner-B');
  assert.deepEqual(pool.calls[0].values, ['owner-B', 25]);
  assert.match(pool.calls[0].sql, /WHERE owner_uid=\$1/);
  await assert.rejects(store.listDecisions('owner-B', 101), /between 1 and 100/);
});

test('invalid proposal identity and digest cannot be persisted', async () => {
  const pool = fakePool(async () => ({ rows: [] }));
  const store = new BookPatchDeliveryStore(pool as any);
  await assert.rejects(
    store.decide('owner-A', 'proposal-A', 'not-a-digest', 'approved_for_code_review'),
    /valid owner, proposal and SHA-256 digest/i,
  );
  assert.equal(pool.calls.length, 0);
});
