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

test('owner can explicitly revoke or replace a prior review decision', async () => {
  const digest = 'b'.repeat(64);
  const pool = fakePool(async (_sql, values) => ({
    rows: [{
      owner_uid: values?.[0], proposal_id: values?.[1], proposal_sha256: values?.[2],
      decision: values?.[3], decided_at: new Date('2026-11-29T16:05:00.000Z'),
    }],
  }));
  const store = new BookPatchDeliveryStore(pool as any);
  const result = await store.decide('owner-A', 'proposal-A', digest, 'rejected');
  assert.equal(result.decision, 'rejected');
  assert.equal(result.proposalSha256, digest);
  assert.match(pool.calls[0].sql, /decision=EXCLUDED\.decision/);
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

const deliveryFixture = {
  schemaVersion: 1 as const,
  id: 'delivery-123',
  proposalId: 'proposal-A',
  proposalDigest: 'd'.repeat(64),
  status: 'prepared_for_owner_review' as const,
  requiresOwnerApproval: true as const,
  applied: false as const,
  deployed: false as const,
  sourceSha256: '1'.repeat(64),
  testSha256: '2'.repeat(64),
  patchSha256: '3'.repeat(64),
  verificationDigest: '4'.repeat(64),
  runnerRequestId: 'runner-123',
  testDurationMs: 100,
  language: 'typescript',
  patch: 'diff --git a/a.ts b/a.ts',
  createdAt: '2026-11-29T16:00:00.000Z',
  blockers: [],
};

test('delivery persistence is transactional and requires matching owner approval', async () => {
  const statements: string[] = [];
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('SELECT proposal_sha256,decision')) {
        return { rows: [{ proposal_sha256: deliveryFixture.proposalDigest, decision: 'approved_for_code_review' }] };
      }
      if (sql.includes('INSERT INTO jerry_book_patch_deliveries')) {
        return { rows: [{ delivery_json: deliveryFixture }] };
      }
      return { rows: [] };
    },
    release: () => undefined,
  };
  const pool = {
    query: async () => ({ rows: [] }),
    connect: async () => client,
  };
  const store = new BookPatchDeliveryStore(pool as any);
  const saved = await store.saveDelivery('owner-A', deliveryFixture as any);
  assert.equal(saved.id, deliveryFixture.id);
  assert.deepEqual(statements[0], 'BEGIN');
  assert.ok(statements.some(sql => sql.includes('WHERE owner_uid=$1 AND proposal_id=$2 FOR SHARE')));
  assert.ok(statements.includes('COMMIT'));
  assert.equal(statements.includes('ROLLBACK'), false);
});

test('delivery persistence rolls back when owner decision does not match exact proposal', async () => {
  const statements: string[] = [];
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('SELECT proposal_sha256,decision')) {
        return { rows: [{ proposal_sha256: 'e'.repeat(64), decision: 'approved_for_code_review' }] };
      }
      return { rows: [] };
    },
    release: () => undefined,
  };
  const pool = { query: async () => ({ rows: [] }), connect: async () => client };
  const store = new BookPatchDeliveryStore(pool as any);
  await assert.rejects(store.saveDelivery('owner-A', deliveryFixture as any), /No matching owner approval/);
  assert.ok(statements.includes('ROLLBACK'));
  assert.equal(statements.some(sql => sql.includes('INSERT INTO jerry_book_patch_deliveries')), false);
});

test('delivery retrieval and listing always scope by authenticated owner UID', async () => {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      return { rows: sql.includes('LIMIT') ? [{ delivery_json: deliveryFixture }] : [{ delivery_json: deliveryFixture }] };
    },
  };
  const store = new BookPatchDeliveryStore(pool as any);
  assert.equal((await store.getDelivery('owner-C', 'delivery-123'))?.id, 'delivery-123');
  assert.equal((await store.listDeliveries('owner-C', 10)).length, 1);
  assert.deepEqual(calls[0].values, ['owner-C', 'delivery-123']);
  assert.deepEqual(calls[1].values, ['owner-C', 10]);
  assert.ok(calls.every(call => call.sql.includes('WHERE owner_uid=$1')));
});
