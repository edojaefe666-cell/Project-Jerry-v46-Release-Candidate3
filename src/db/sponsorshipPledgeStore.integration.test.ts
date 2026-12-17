import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import {
  appendSharedSecurityAuditInTransaction,
  createSharedApproval,
  decideSharedApproval,
} from './approvalStore.ts';
import { createPendingSponsorshipSubmission } from './sponsorshipSubmissionStore.ts';
import {
  getSponsorshipPledgeApprovalScope,
  pledgeSponsorshipSubmission,
} from './sponsorshipPledgeStore.ts';
import { SponsorshipSubmissionError } from './sponsorshipSubmissionStore.ts';

test('pledge service consumes exact approval and commits state plus audit atomically in disposable PostgreSQL', {
  skip: process.env.JERRY_SPONSORSHIP_PLEDGE_TEST_DATABASE !== '1'
    ? 'Set JERRY_SPONSORSHIP_PLEDGE_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production',
    'Pledge integration must never run against production.');
  assert.equal(process.env.DATABASE_URL, undefined,
    'DATABASE_URL must be unset to prevent remote database redirection.');
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.SQL_HOST ?? ''),
    'Pledge integration must use loopback PostgreSQL.');
  assert.ok(process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Pledge integration requires a disposable test/tenant database.');

  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `pledge-service-${suffix}`;
  const ownerEmail = `${suffix}@example.invalid`;
  const original = await pool.query('SELECT stopped FROM public.jerry_execution_control WHERE id=1');
  assert.equal(typeof original.rows[0]?.stopped, 'boolean');
  const originalStopped = original.rows[0].stopped as boolean;
  let releaseAudit: () => void = () => {};
  let inFlight: Promise<{ submission: unknown; replayed: boolean }> | undefined;
  let ownerId = 0;

  const verifyEvidence = async (
    _uid: string,
    _bucket: string,
    metadata: { id: string; objectKey: string; byteSize: number; contentSha256: string | null },
  ) => ({
    objectId: metadata.id,
    objectKey: metadata.objectKey,
    byteSize: metadata.byteSize,
    contentSha256: metadata.contentSha256!,
  });

  try {
    const user = await pool.query(
      'INSERT INTO public.users(uid,email) VALUES($1,$2) RETURNING id',
      [ownerUid, ownerEmail],
    );
    ownerId = Number(user.rows[0].id);
    await pool.query(
      "UPDATE public.jerry_execution_control SET stopped=false,epoch=epoch+1,reason='pledge service integration fixture',updated_by='test-fixture',updated_at=now() WHERE id=1",
    );

    async function createOffer(key: string) {
      const evidenceId = randomUUID();
      const bytes = Buffer.from(`private sponsorship evidence ${key}`, 'utf8');
      const digest = createHash('sha256').update(bytes).digest('hex');
      const objectKey = `owners/${createHash('sha256').update(ownerUid).digest('hex')}/uploads/${evidenceId}`;
      await pool.query(
        `INSERT INTO public.storage_objects
          (id,user_id,object_key,content_type,file_name,byte_size,content_sha256)
         VALUES($1,$2,$3,'application/pdf',$4,$5,$6)`,
        [evidenceId, ownerId, objectKey, `${key}.pdf`, bytes.byteLength, digest],
      );
      const created = await createPendingSponsorshipSubmission({
        ownerUid, ownerEmail, sponsorName: 'Integration Sponsor', amount: '1250.50',
        currencyCode: 'USD', purpose: 'Research and development support',
        terms: { deliverable: 'Research report', deliveryDate: '2027-02-01', key },
        evidenceObjectId: evidenceId, idempotencyKey: key,
      }, { pool });
      const preview = await getSponsorshipPledgeApprovalScope(ownerUid, created.submission.id, pool);
      return { submissionId: created.submission.id, preview, evidenceId, digest };
    }

    async function approve(preview: Awaited<ReturnType<typeof getSponsorshipPledgeApprovalScope>>) {
      const approval = await createSharedApproval({
        ownerUid,
        action: 'financial_commitment',
        summary: preview.summary,
        amountUsd: preview.amountUsd,
        scope: preview.scope,
      });
      const decided = await decideSharedApproval(approval.id, 'approved', ownerUid);
      assert.equal(decided?.status, 'approved');
      return approval.id;
    }

    const successOffer = await createOffer(`success-${suffix}`);
    const successApproval = await approve(successOffer.preview);
    const success = await pledgeSponsorshipSubmission(
      ownerUid, successOffer.submissionId, successApproval,
      { pool, verifyEvidence },
    );
    assert.equal(success.replayed, false);
    assert.equal(success.submission.status, 'pledged');
    assert.equal(success.submission.approvalId, successApproval);

    const persisted = await pool.query(
      `SELECT status,pledge_approval_id,pledge_scope_hash,pledge_terms_hash,pledge_evidence_sha256
         FROM public.jerry_sponsorship_submissions WHERE id=$1`,
      [successOffer.submissionId],
    );
    assert.equal(persisted.rows[0].status, 'pledged');
    assert.equal(persisted.rows[0].pledge_approval_id, successApproval);
    assert.equal(persisted.rows[0].pledge_evidence_sha256, successOffer.digest);

    const consumed = await pool.query(
      'SELECT consumed_at FROM public.jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [successApproval, ownerUid],
    );
    assert.ok(consumed.rows[0]?.consumed_at, 'Exact approval must be consumed with the pledge.');
    const approvalAudit = await pool.query(
      "SELECT count(*)::int AS count FROM public.jerry_security_approval_audit WHERE owner_uid=$1 AND event='approval.consumed' AND details->>'id'=$2",
      [ownerUid, successApproval],
    );
    const pledgeAudit = await pool.query(
      "SELECT count(*)::int AS count FROM public.jerry_security_audit WHERE owner_uid=$1 AND event='sponsorship.submission.pledged' AND details->>'submissionId'=$2",
      [ownerUid, successOffer.submissionId],
    );
    assert.equal(approvalAudit.rows[0].count, 1);
    assert.equal(pledgeAudit.rows[0].count, 1);

    const replay = await pledgeSponsorshipSubmission(
      ownerUid, successOffer.submissionId, successApproval,
      { pool, verifyEvidence: async () => { throw new Error('exact replay must not redownload'); } },
    );
    assert.equal(replay.replayed, true);
    const auditAfterReplay = await pool.query(
      "SELECT count(*)::int AS count FROM public.jerry_security_audit WHERE owner_uid=$1 AND event='sponsorship.submission.pledged' AND details->>'submissionId'=$2",
      [ownerUid, successOffer.submissionId],
    );
    assert.equal(auditAfterReplay.rows[0].count, 1, 'Exact retry must not duplicate the pledge audit.');

    const mismatchOffer = await createOffer(`mismatch-${suffix}`);
    const wrongScope = { ...mismatchOffer.preview.scope, purpose: 'A different approved purpose' };
    const wrongApproval = await createSharedApproval({
      ownerUid, action: 'financial_commitment', summary: 'Wrong scope test',
      amountUsd: mismatchOffer.preview.amountUsd, scope: wrongScope,
    });
    await decideSharedApproval(wrongApproval.id, 'approved', ownerUid);
    await assert.rejects(
      pledgeSponsorshipSubmission(ownerUid, mismatchOffer.submissionId, wrongApproval.id, { pool, verifyEvidence }),
      (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 409,
    );
    const mismatchState = await pool.query(
      'SELECT status FROM public.jerry_sponsorship_submissions WHERE id=$1',
      [mismatchOffer.submissionId],
    );
    const mismatchApproval = await pool.query(
      'SELECT consumed_at FROM public.jerry_security_approvals WHERE id=$1',
      [wrongApproval.id],
    );
    assert.equal(mismatchState.rows[0].status, 'pending');
    assert.equal(mismatchApproval.rows[0].consumed_at, null);

    const rollbackOffer = await createOffer(`rollback-${suffix}`);
    const rollbackApproval = await approve(rollbackOffer.preview);
    await assert.rejects(
      pledgeSponsorshipSubmission(ownerUid, rollbackOffer.submissionId, rollbackApproval, {
        pool, verifyEvidence,
        appendAudit: async (client, auditOwnerUid, actorUid, event, details) => {
          await appendSharedSecurityAuditInTransaction(client, auditOwnerUid, actorUid, event, details);
          throw new Error('injected pledge audit failure');
        },
      }),
      /injected pledge audit failure/,
    );
    const rollbackState = await pool.query(
      'SELECT status FROM public.jerry_sponsorship_submissions WHERE id=$1',
      [rollbackOffer.submissionId],
    );
    const rollbackApprovalState = await pool.query(
      'SELECT consumed_at FROM public.jerry_security_approvals WHERE id=$1',
      [rollbackApproval],
    );
    const rollbackApprovalAudit = await pool.query(
      "SELECT count(*)::int AS count FROM public.jerry_security_approval_audit WHERE owner_uid=$1 AND event='approval.consumed' AND details->>'id'=$2",
      [ownerUid, rollbackApproval],
    );
    const rollbackPledgeAudit = await pool.query(
      "SELECT count(*)::int AS count FROM public.jerry_security_audit WHERE owner_uid=$1 AND event='sponsorship.submission.pledged' AND details->>'submissionId'=$2",
      [ownerUid, rollbackOffer.submissionId],
    );
    assert.equal(rollbackState.rows[0].status, 'pending');
    assert.equal(rollbackApprovalState.rows[0].consumed_at, null);
    assert.equal(rollbackApprovalAudit.rows[0].count, 0);
    assert.equal(rollbackPledgeAudit.rows[0].count, 0);

    const concurrentOffer = await createOffer(`concurrent-${suffix}`);
    const concurrentApproval = await approve(concurrentOffer.preview);
    const stoppedOffer = await createOffer(`stopped-${suffix}`);
    const stoppedApproval = await approve(stoppedOffer.preview);

    let enteredAudit!: () => void;
    const auditEntered = new Promise<void>((resolve) => { enteredAudit = resolve; });
    const auditGate = new Promise<void>((resolve) => { releaseAudit = resolve; });
    inFlight = pledgeSponsorshipSubmission(
      ownerUid, concurrentOffer.submissionId, concurrentApproval,
      {
        pool, verifyEvidence,
        appendAudit: async (client, auditOwnerUid, actorUid, event, details) => {
          await appendSharedSecurityAuditInTransaction(client, auditOwnerUid, actorUid, event, details);
          enteredAudit();
          await auditGate;
        },
      },
    );
    await Promise.race([
      auditEntered,
      new Promise<never>((_, reject) => setTimeout(
        () => reject(new Error('Timed out waiting for the pledge to reach its audit boundary.')),
        5000,
      )),
    ]);

    let stopCommitted = false;
    const stopUpdate = pool.query(
      "UPDATE public.jerry_execution_control SET stopped=true,epoch=epoch+1,reason='concurrent pledge STOP fixture',updated_by='test-fixture',updated_at=now() WHERE id=1",
    ).then((result) => { stopCommitted = true; return result; });
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(stopCommitted, false,
      'STOP must wait while the pledge transaction holds its shared execution lease.');
    releaseAudit();
    const concurrentResult = await inFlight;
    await stopUpdate;
    assert.equal(concurrentResult.submission.status, 'pledged');
    assert.equal(stopCommitted, true);

    await assert.rejects(
      pledgeSponsorshipSubmission(ownerUid, stoppedOffer.submissionId, stoppedApproval, { pool, verifyEvidence }),
      /emergency stop is engaged/i,
      'A pledge started after STOP commits must be rejected.',
    );
    const stoppedState = await pool.query(
      'SELECT status FROM public.jerry_sponsorship_submissions WHERE id=$1',
      [stoppedOffer.submissionId],
    );
    const stoppedApprovalState = await pool.query(
      'SELECT consumed_at FROM public.jerry_security_approvals WHERE id=$1',
      [stoppedApproval],
    );
    assert.equal(stoppedState.rows[0].status, 'pending');
    assert.equal(stoppedApprovalState.rows[0].consumed_at, null);
  } finally {
    releaseAudit();
    if (inFlight) await inFlight.catch(() => undefined);
    await pool.query(
      "UPDATE public.jerry_execution_control SET stopped=$1,epoch=epoch+1,reason='pledge service integration cleanup',updated_by='test-fixture',updated_at=now() WHERE id=1",
      [originalStopped],
    );
    if (ownerId) {
      await pool.query('DELETE FROM public.jerry_sponsorship_submissions WHERE owner_user_id=$1', [ownerId]);
      await pool.query('DELETE FROM public.jerry_security_approvals WHERE owner_uid=$1', [ownerUid]);
      await pool.query('DELETE FROM public.storage_objects WHERE user_id=$1', [ownerId]);
      await pool.query('DELETE FROM public.users WHERE id=$1', [ownerId]);
    }
    await pool.end();
  }
});
