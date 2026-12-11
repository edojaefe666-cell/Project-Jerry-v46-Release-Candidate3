import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PostgresGscSeoCrawlApprovalStore,
  type GscSeoCrawlApprovalPool
} from './gscSeoCrawlApprovalRepository.ts';

function makePool(rows: { approval_id: string }[] = []) {
  const calls: { sql: string; values?: unknown[] }[] = [];
  const pool: GscSeoCrawlApprovalPool = {
    async query<Row = Record<string, unknown>>(sql: string, values?: unknown[]) {
      calls.push({ sql, values });
      return { rows: rows as unknown as Row[] };
    }
  };
  return { pool, calls };
}

test('approval creation is owner-scoped, normalized and quota-bounded', async () => {
  const h = makePool();
  const store = new PostgresGscSeoCrawlApprovalStore(h.pool, 'owner-uid');
  await store.create({
    approvalId: 'approval_123456',
    canonicalUrl: 'https://example.com/products',
    approvedAt: 1_800_000_000_000,
    expiresAt: 1_800_003_600_000,
    maxRequests: 4
  });
  assert.match(h.calls[0].sql, /INSERT INTO jerry_gsc_seo_crawl_approvals/);
  assert.deepEqual(h.calls[0].values, [
    'owner-uid', 'approval_123456', 'https://example.com/products',
    '2027-01-15T08:00:00.000Z', '2027-01-15T09:00:00.000Z', 4
  ]);
});

test('approval creation rejects non-HTTPS, credentialed, fragmented and over-quota targets', async () => {
  const h = makePool();
  const store = new PostgresGscSeoCrawlApprovalStore(h.pool, 'owner-uid');
  const base = {
    approvalId: 'approval_123456',
    canonicalUrl: 'https://example.com/',
    approvedAt: 1_800_000_000_000,
    expiresAt: 1_800_003_600_000,
    maxRequests: 1
  };
  await assert.rejects(() => store.create({ ...base, canonicalUrl: 'http://example.com/' }));
  await assert.rejects(() => store.create({ ...base, canonicalUrl: 'https://user:pass@example.com/' }));
  await assert.rejects(() => store.create({ ...base, canonicalUrl: 'https://example.com/#fragment' }));
  await assert.rejects(() => store.create({ ...base, maxRequests: 101 }));
  assert.equal(h.calls.length, 0);
});

test('request consumption uses one atomic conditional update and checks exact owner, URL, expiry and quota', async () => {
  const h = makePool([{ approval_id: 'approval_123456' }]);
  const store = new PostgresGscSeoCrawlApprovalStore(h.pool, 'owner-uid');
  const consumed = await store.consumeApprovedRequest({
    approvalId: 'approval_123456',
    ownerUid: 'owner-uid',
    canonicalUrl: 'https://example.com/products',
    now: 1_800_000_000_000
  });
  assert.equal(consumed, true);
  assert.equal(h.calls.length, 1);
  assert.match(h.calls[0].sql, /SET requests_used = requests_used \+ 1/);
  assert.match(h.calls[0].sql, /requests_used < max_requests/);
  assert.match(h.calls[0].sql, /expires_at > \$4/);
  assert.match(h.calls[0].sql, /canonical_url=\$3/);
  assert.deepEqual(h.calls[0].values, [
    'owner-uid', 'approval_123456', 'https://example.com/products',
    '2027-01-15T08:00:00.000Z'
  ]);
});

test('wrong owner and exhausted or revoked approvals fail closed', async () => {
  const h = makePool([]);
  const store = new PostgresGscSeoCrawlApprovalStore(h.pool, 'owner-uid');
  const claim = {
    approvalId: 'approval_123456',
    ownerUid: 'different-owner',
    canonicalUrl: 'https://example.com/',
    now: 1_800_000_000_000
  };
  assert.equal(await store.consumeApprovedRequest(claim), false);
  assert.equal(h.calls.length, 0);
  assert.equal(await store.consumeApprovedRequest({ ...claim, ownerUid: 'owner-uid' }), false);
  assert.equal(h.calls.length, 1);
});

test('approval listing is scoped to the configured owner and returns bounded management fields', async () => {
  const h = makePool([{
    approval_id: 'approval_123456',
    canonical_url: 'https://example.com/',
    status: 'active',
    approved_at: new Date('2027-01-15T08:00:00.000Z'),
    expires_at: new Date('2027-01-15T09:00:00.000Z'),
    max_requests: 4,
    requests_used: 2,
    revoked_at: null
  }] as never);
  const store = new PostgresGscSeoCrawlApprovalStore(h.pool, 'owner-uid');
  const approvals = await store.list();
  assert.equal(h.calls.length, 1);
  assert.match(h.calls[0].sql, /WHERE owner_uid=\$1/);
  assert.match(h.calls[0].sql, /LIMIT 100/);
  assert.deepEqual(h.calls[0].values, ['owner-uid']);
  assert.equal(approvals[0].requestsUsed, 2);
  assert.equal(approvals[0].status, 'active');
});

test('revocation is owner-scoped and only revokes an active approval', async () => {
  const h = makePool([{ approval_id: 'approval_123456' }]);
  const store = new PostgresGscSeoCrawlApprovalStore(h.pool, 'owner-uid');
  assert.equal(await store.revoke('approval_123456', 1_800_000_000_000), true);
  assert.match(h.calls[0].sql, /SET status='revoked'/);
  assert.match(h.calls[0].sql, /owner_uid=\$1 AND approval_id=\$2 AND status='active'/);
});
