import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool, PoolClient } from 'pg';
import {
  pledgeSponsorshipSubmission,
  SponsorshipPledgeError,
} from './sponsorshipPledgeStore.ts';

const ownerUid = 'pledge-owner-test';
const digest = 'a'.repeat(64);
const evidenceId = '00000000-0000-4000-8000-000000000001';
const terms = { deliverables: ['report'], dueDate: '2027-01-15' };
const row = {
  id: 'submission-1', owner_user_id: 7, sponsor_name: 'Example Sponsor',
  amount: '125.0000', currency_code: 'USD', purpose: 'Fund a defined project',
  terms_json: terms, evidence_object_id: evidenceId, status: 'pending',
  pledge_approval_id: null, pledge_scope_hash: null, pledge_terms_hash: null,
  pledge_evidence_sha256: null, object_key: `owners/${'b'.repeat(64)}/uploads/${evidenceId}`,
  byte_size: 12, content_sha256: digest, owner_uid: ownerUid,
};

function harness(options: { stop?: boolean; lockedDigest?: string } = {}) {
  const calls: string[] = [];
  const client = {
    async query(sql: string) {
      const normalized = sql.replace(/\\s+/g, ' ').trim();
      calls.push(normalized);
      if (normalized === 'SELECT * FROM public.jerry_acquire_execution_lease()' && options.stop) {
        throw new Error('Jerry shared emergency stop is engaged.');
      }
      if (normalized.includes('FROM public.jerry_sponsorship_submissions s')) {
        return { rows: [{ ...row, content_sha256: options.lockedDigest ?? digest }] };
      }
      if (normalized.startsWith('SELECT * FROM public.jerry_pledge_sponsorship_submission')) {
        return { rows: [{ ...row, status: 'pledged' }] };
      }
      return { rows: [] };
    },
    release() { calls.push('RELEASE'); },
  } as unknown as PoolClient;
  const pool = {
    async query() { return { rows: [{ ...row }] }; },
    async connect() { return client; },
  } as unknown as Pool;
  const auditEvents: string[] = [];
  let consumed = 0;
  return {
    pool, calls, auditEvents,
    dependencies: {
      pool,
      verifyEvidence: async () => ({
        objectId: evidenceId, objectKey: row.object_key, byteSize: 12, contentSha256: digest,
      }),
      consumeApproval: async (_client: PoolClient, _id: string, action: string) => {
        consumed += 1;
        assert.equal(action, 'financial_commitment');
        return { amountUsd: 125 } as never;
      },
      appendAudit: async (_client: PoolClient, _owner: string, _actor: string, event: string) => {
        auditEvents.push(event);
      },
    },
    consumed: () => consumed,
  };
}

test('pledge service consumes exact owner approval and audits in one STOP-fenced transaction', async () => {
  const h = harness();
  const result = await pledgeSponsorshipSubmission(
    { ownerUid, submissionId: 'submission-1', approvalId: 'approval-1' },
    h.dependencies,
  );
  assert.equal(result.replayed, false);
  assert.equal(h.consumed(), 1);
  assert.deepEqual(h.auditEvents, ['sponsorship.submission.pledged']);
  assert.ok(h.calls.indexOf('BEGIN') < h.calls.findIndex(x => x.includes('jerry_acquire_execution_lease')));
  assert.ok(h.calls.findIndex(x => x.includes('jerry_acquire_execution_lease')) < h.calls.findIndex(x => x.includes('FROM public.jerry_sponsorship_submissions s')));
  assert.ok(h.calls.some(x => x.includes('jerry_pledge_sponsorship_submission')));
  assert.equal(h.calls.at(-2), 'COMMIT');
});

test('pledge service rolls back and does not consume approval when Emergency STOP is engaged', async () => {
  const h = harness({ stop: true });
  await assert.rejects(
    pledgeSponsorshipSubmission(
      { ownerUid, submissionId: 'submission-1', approvalId: 'approval-1' },
      h.dependencies,
    ),
    (error: unknown) => error instanceof SponsorshipPledgeError && error.statusCode === 423,
  );
  assert.equal(h.consumed(), 0);
  assert.deepEqual(h.auditEvents, []);
  assert.ok(h.calls.includes('ROLLBACK'));
  assert.equal(h.calls.some(x => x.includes('jerry_pledge_sponsorship_submission')), false);
});

test('pledge service rolls back if evidence metadata changes after download verification', async () => {
  const h = harness({ lockedDigest: 'c'.repeat(64) });
  await assert.rejects(
    pledgeSponsorshipSubmission(
      { ownerUid, submissionId: 'submission-1', approvalId: 'approval-1' },
      h.dependencies,
    ),
    (error: unknown) => error instanceof SponsorshipPledgeError && error.statusCode === 409,
  );
  assert.equal(h.consumed(), 0);
  assert.deepEqual(h.auditEvents, []);
  assert.ok(h.calls.includes('ROLLBACK'));
});
