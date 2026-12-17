import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { SharedHighImpactAction } from './approvalStore.ts';
import {
  getSponsorshipPledgeApprovalScope,
  pledgeSponsorshipSubmission,
} from './sponsorshipPledgeStore.ts';
import { SponsorshipSubmissionError } from './sponsorshipSubmissionStore.ts';

const ownerUid = 'firebase-owner-uid';
const submissionId = '11111111-1111-4111-8111-111111111111';
const evidenceId = '22222222-2222-4222-8222-222222222222';
const approvalId = 'approval-owner-pledge-001';
const terms = { obligations: ['Deliver research report'], deliveryDate: '2027-02-01' };
const termsHash = createHash('sha256').update(JSON.stringify(canonicalize(terms))).digest('hex');
const evidence = {
  id: evidenceId,
  object_key: 'owners/owner-hash/uploads/22222222-2222-4222-8222-222222222222',
  byte_size: 1024,
  content_sha256: 'a'.repeat(64),
};
const pendingRow = {
  id: submissionId,
  owner_user_id: 7,
  sponsor_name: 'Example Sponsor',
  amount: '2500.0000',
  currency_code: 'USD',
  purpose: 'Research and development support',
  terms_json: terms,
  evidence_object_id: evidenceId,
  status: 'pending' as const,
  created_at: new Date('2026-12-17T12:00:00.000Z'),
  pledge_approval_id: null,
  pledge_scope_hash: null,
  pledge_terms_hash: null,
  pledge_evidence_sha256: null,
  pledged_by_uid: null,
  pledged_at: null,
};
const verified = {
  objectId: evidenceId,
  objectKey: evidence.object_key,
  byteSize: evidence.byte_size,
  contentSha256: evidence.content_sha256,
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonicalize(item)]));
  }
  return value;
}
function expectedScope() {
  return {
    operation: 'sponsorship_pledge',
    submissionId,
    ownerUid,
    counterparty: 'Example Sponsor',
    sponsorName: 'Example Sponsor',
    amount: '2500.0000',
    currencyCode: 'USD',
    purpose: 'Research and development support',
    termsHash,
    evidenceObjectId: evidenceId,
    evidenceSha256: evidence.content_sha256,
  };
}
function pledgedRow() {
  const scopeHash = createHash('sha256')
    .update(JSON.stringify(canonicalize(expectedScope()))).digest('hex');
  return {
    ...pendingRow,
    status: 'pledged' as const,
    pledge_approval_id: approvalId,
    pledge_scope_hash: scopeHash,
    pledge_terms_hash: termsHash,
    pledge_evidence_sha256: evidence.content_sha256,
    pledged_by_uid: ownerUid,
    pledged_at: new Date('2026-12-17T12:10:00.000Z'),
  };
}

function fakePool(options: {
  lockedRow?: typeof pendingRow | ReturnType<typeof pledgedRow>;
  evidenceRow?: typeof evidence | null;
  stopError?: Error;
  pledgeError?: Error;
} = {}) {
  const calls: string[] = [];
  let connectCount = 0;
  const preflightRow = {
    ...pendingRow,
    storage_id: evidence.id,
    object_key: evidence.object_key,
    byte_size: evidence.byte_size,
    content_sha256: evidence.content_sha256,
  };
  const client = {
    async query(sql: string) {
      const normalized = sql.trim().replace(/\s+/g, ' ');
      calls.push(normalized.slice(0, 100));
      if (normalized === 'BEGIN' || normalized === 'COMMIT' || normalized === 'ROLLBACK') return { rows: [] };
      if (normalized.includes('jerry_acquire_execution_lease') && options.stopError) throw options.stopError;
      if (normalized.includes('FROM public.jerry_sponsorship_submissions s') && normalized.includes('FOR UPDATE OF s')) {
        return { rows: [options.lockedRow ?? pendingRow] };
      }
      if (normalized.includes('FROM public.storage_objects') && normalized.includes('user_id=$2')) {
        return { rows: options.evidenceRow === null ? [] : [options.evidenceRow ?? evidence] };
      }
      if (normalized.includes('jerry_pledge_sponsorship_submission')) {
        if (options.pledgeError) throw options.pledgeError;
        return { rows: [pledgedRow()] };
      }
      return { rows: [] };
    },
    release() { calls.push('RELEASE'); },
  };
  const pool = {
    async query() { return { rows: [preflightRow] }; },
    async connect() { connectCount += 1; return client; },
  } as unknown as Pool;
  return { pool, calls, get connectCount() { return connectCount; } };
}

function dependencies(fake: ReturnType<typeof fakePool>, options: {
  verifyError?: Error;
  consumeNull?: boolean;
  auditError?: Error;
  verifyCalls?: string[];
} = {}) {
  const calls = options.verifyCalls ?? [];
  return {
    pool: fake.pool,
    verifyEvidence: async (_owner: string, _bucket: string, metadata: unknown) => {
      calls.push('VERIFY');
      assert.deepEqual(metadata, {
        id: evidence.id, objectKey: evidence.object_key,
        byteSize: evidence.byte_size, contentSha256: evidence.content_sha256,
      });
      if (options.verifyError) throw options.verifyError;
      return verified;
    },
    consumeApproval: async (_client: PoolClient, id: string, action: SharedHighImpactAction, uid: string, scope: Record<string, unknown>) => {
      calls.push('CONSUME');
      assert.equal(id, approvalId);
      assert.equal(action, 'financial_commitment');
      assert.equal(uid, ownerUid);
      assert.deepEqual(scope, expectedScope());
      return options.consumeNull ? null : { id, action, ownerUid, summary: 'approved sponsorship pledge', amountUsd: 2500, scope, status: 'approved' as const, createdAt: new Date().toISOString() };
    },
    appendAudit: async () => {
      calls.push('AUDIT');
      if (options.auditError) throw options.auditError;
    },
  };
}

test('approval scope preview returns the exact immutable USD scope without creating approval', async () => {
  const fake = fakePool();
  const preview = await getSponsorshipPledgeApprovalScope(ownerUid, submissionId, fake.pool);
  assert.equal(preview.action, 'financial_commitment');
  assert.equal(preview.amountUsd, 2500);
  assert.deepEqual(preview.scope, expectedScope());
  assert.equal(fake.connectCount, 0);
});

test('scope preview refuses foreign currency and evidence without a digest', async () => {
  const foreign = fakePool();
  const foreignPool = {
    ...foreign.pool,
    query: async () => ({ rows: [{ ...pendingRow, currency_code: 'NGN', storage_id: evidence.id, ...{
      object_key: evidence.object_key, byte_size: evidence.byte_size, content_sha256: evidence.content_sha256,
    } }] }),
  } as unknown as Pool;
  await assert.rejects(
    getSponsorshipPledgeApprovalScope(ownerUid, submissionId, foreignPool),
    (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 409,
  );

  const missing = fakePool();
  const missingPool = {
    ...missing.pool,
    query: async () => ({ rows: [{ ...pendingRow, storage_id: evidence.id, object_key: evidence.object_key,
      byte_size: evidence.byte_size, content_sha256: null }] }),
  } as unknown as Pool;
  await assert.rejects(
    getSponsorshipPledgeApprovalScope(ownerUid, submissionId, missingPool),
    (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 409,
  );
});

test('consumes the exact approval and appends audit before the database pledge transition under one STOP lease', async () => {
  const fake = fakePool();
  const sideEffects: string[] = [];
  const deps = dependencies(fake, { verifyCalls: sideEffects });
  const result = await pledgeSponsorshipSubmission(ownerUid, submissionId, approvalId, deps);
  assert.equal(result.replayed, false);
  assert.equal(result.submission.status, 'pledged');
  assert.equal(result.submission.approvalId, approvalId);
  assert.ok(fake.calls.indexOf('BEGIN') < fake.calls.findIndex(x => x.includes('jerry_acquire_execution_lease')));
  assert.ok(fake.calls.findIndex(x => x.includes('jerry_acquire_execution_lease')) < fake.calls.findIndex(x => x.includes('FOR UPDATE OF s')));
  assert.deepEqual(sideEffects, ['VERIFY', 'CONSUME', 'AUDIT']);
  assert.ok(fake.calls.some(x => x.includes('jerry_pledge_sponsorship_submission')));
  assert.ok(fake.calls.includes('COMMIT'));
  assert.equal(fake.calls.at(-1), 'RELEASE');
});

test('exact pledge retry returns the already-bound record without re-consuming approval or re-downloading evidence', async () => {
  const pledged = pledgedRow();
  const preflight = {
    ...pledged,
    storage_id: evidence.id, object_key: evidence.object_key,
    byte_size: evidence.byte_size, content_sha256: evidence.content_sha256,
  };
  const fake = fakePool({ lockedRow: pledged });
  const pool = {
    ...fake.pool,
    query: async () => ({ rows: [preflight] }),
  } as unknown as Pool;
  const result = await pledgeSponsorshipSubmission(ownerUid, submissionId, approvalId, {
    pool,
    verifyEvidence: async () => { throw new Error('must not redownload on exact replay'); },
  });
  assert.equal(result.replayed, true);
  assert.equal(result.submission.status, 'pledged');
  assert.equal(fake.connectCount, 0);
});

test('rejects a missing or mismatched owner approval and rolls back without appending pledge audit', async () => {
  const fake = fakePool();
  const sideEffects: string[] = [];
  await assert.rejects(
    pledgeSponsorshipSubmission(ownerUid, submissionId, approvalId, dependencies(fake, {
      consumeNull: true, verifyCalls: sideEffects,
    })),
    (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 409,
  );
  assert.deepEqual(sideEffects, ['VERIFY', 'CONSUME']);
  assert.ok(fake.calls.includes('ROLLBACK'));
  assert.equal(fake.calls.some(x => x.includes('jerry_pledge_sponsorship_submission')), false);
});

test('fails closed when STOP is engaged and does not consume approval', async () => {
  const fake = fakePool({ stopError: new Error('Jerry shared emergency stop is engaged.') });
  const sideEffects: string[] = [];
  await assert.rejects(
    pledgeSponsorshipSubmission(ownerUid, submissionId, approvalId, dependencies(fake, { verifyCalls: sideEffects })),
    /emergency stop is engaged/,
  );
  assert.deepEqual(sideEffects, ['VERIFY']);
  assert.ok(fake.calls.includes('ROLLBACK'));
  assert.equal(sideEffects.includes('CONSUME'), false);
});

test('rolls back approval consumption and both audit stages if the controlled DB transition fails', async () => {
  const fake = fakePool({ pledgeError: new Error('controlled transition failed') });
  const sideEffects: string[] = [];
  await assert.rejects(
    pledgeSponsorshipSubmission(ownerUid, submissionId, approvalId, dependencies(fake, { verifyCalls: sideEffects })),
    /controlled transition failed/,
  );
  assert.deepEqual(sideEffects, ['VERIFY', 'CONSUME', 'AUDIT']);
  assert.ok(fake.calls.includes('ROLLBACK'));
  assert.equal(fake.calls.includes('COMMIT'), false);
});

test('revalidates evidence metadata after the STOP lease and before consuming approval', async () => {
  const changed = { ...evidence, content_sha256: 'b'.repeat(64) };
  const fake = fakePool({ evidenceRow: changed });
  const sideEffects: string[] = [];
  await assert.rejects(
    pledgeSponsorshipSubmission(ownerUid, submissionId, approvalId, dependencies(fake, { verifyCalls: sideEffects })),
    (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 409,
  );
  assert.deepEqual(sideEffects, ['VERIFY']);
  assert.ok(fake.calls.includes('ROLLBACK'));
  assert.equal(sideEffects.includes('CONSUME'), false);
});

test('evidence verification failure leaves approval and sponsorship state untouched', async () => {
  const fake = fakePool();
  const sideEffects: string[] = [];
  await assert.rejects(
    pledgeSponsorshipSubmission(ownerUid, submissionId, approvalId, dependencies(fake, {
      verifyError: new Error('tampered evidence'), verifyCalls: sideEffects,
    })),
    (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 409,
  );
  assert.deepEqual(sideEffects, ['VERIFY']);
  assert.equal(fake.connectCount, 0);
});
