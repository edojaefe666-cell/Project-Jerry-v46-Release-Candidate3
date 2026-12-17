import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { appendSharedSecurityAuditInTransaction, createSharedApproval, decideSharedApproval } from './approvalStore.ts';
import {
  createPendingSponsorshipSubmission,
  listPendingSponsorshipSubmissions,
  SponsorshipSubmissionError,
} from './sponsorshipSubmissionStore.ts';
import { pledgeSponsorshipSubmission } from './sponsorshipPledgeStore.ts';

test('pending sponsorship service is atomic, owner-scoped and STOP-fenced in disposable PostgreSQL', {
  skip: process.env.JERRY_SPONSORSHIP_SERVICE_TEST_DATABASE !== '1'
    ? 'Set JERRY_SPONSORSHIP_SERVICE_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production',
    'Sponsorship service integration must never run against production.');
  assert.equal(process.env.DATABASE_URL, undefined,
    'DATABASE_URL must be unset to prevent remote database redirection.');
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.SQL_HOST ?? ''),
    'Sponsorship service integration must use a loopback PostgreSQL host.');
  assert.ok(process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Sponsorship service integration requires a disposable test/tenant database.');

  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `sponsorship-service-${suffix}`;
  const otherOwnerUid = `sponsorship-other-${suffix}`;
  const evidenceId = `sponsorship-evidence-${suffix}`;
  const evidenceDigest = 'a'.repeat(64);
  const evidenceKey = `owners/${createHash('sha256').update(ownerUid, 'utf8').digest('hex')}/uploads/${evidenceId}`;
  const original = await pool.query('SELECT stopped FROM jerry_execution_control WHERE id=1');
  assert.equal(typeof original.rows[0]?.stopped, 'boolean', 'Shared STOP control row must exist.');
  const originalStopped = original.rows[0].stopped as boolean;
  let releaseAudit: () => void = () => {};
  let inFlightSubmission: Promise<{ submission: unknown; replayed: boolean }> | undefined;

  try {
    const owner = await pool.query(
      'INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id',
      [ownerUid, `${suffix}@example.invalid`],
    );
    const ownerId = Number(owner.rows[0].id);
    const other = await pool.query(
      'INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id',
      [otherOwnerUid, `other-${suffix}@example.invalid`],
    );
    const otherId = Number(other.rows[0].id);
    await pool.query(
      'INSERT INTO storage_objects(id,user_id,object_key,content_type,file_name,byte_size,content_sha256) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [evidenceId, ownerId, evidenceKey, 'application/pdf', 'sponsor-offer.pdf', 12, evidenceDigest],
    );

    await pool.query(
      "UPDATE jerry_execution_control SET stopped=false,epoch=epoch+1,reason='sponsorship service integration fixture',updated_by='test-fixture',updated_at=now() WHERE id=1",
    );

    const input = {
      ownerUid,
      ownerEmail: `${suffix}@example.invalid`,
      sponsorName: 'Integration Sponsor',
      amount: '1250.50',
      currencyCode: 'USD',
      purpose: 'Research and development support',
      terms: { deliverable: 'Research report', durationMonths: 3 },
      evidenceObjectId: evidenceId,
      idempotencyKey: `offer-${suffix}`,
    };

    const created = await createPendingSponsorshipSubmission(input, { pool });
    assert.equal(created.replayed, false);
    assert.equal(created.submission.status, 'pending');
    assert.equal(created.submission.amount, '1250.5000');

    const auditBeforeReplay = await pool.query(
      "SELECT count(*)::int AS count FROM jerry_security_audit WHERE owner_uid=$1 AND event='sponsorship.submission.pending_created'",
      [ownerUid],
    );
    assert.equal(auditBeforeReplay.rows[0].count, 1);

    const replay = await createPendingSponsorshipSubmission(input, { pool });
    assert.equal(replay.replayed, true);
    assert.equal(replay.submission.id, created.submission.id);
    const auditAfterReplay = await pool.query(
      "SELECT count(*)::int AS count FROM jerry_security_audit WHERE owner_uid=$1 AND event='sponsorship.submission.pending_created'",
      [ownerUid],
    );
    assert.equal(auditAfterReplay.rows[0].count, 1, 'An exact replay must not duplicate the creation audit.');

    await assert.rejects(
      createPendingSponsorshipSubmission({ ...input, amount: '1250.51' }, { pool }),
      (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 409,
      'A changed payload must not reuse an existing idempotency key.',
    );

    const visibleToOwner = await listPendingSponsorshipSubmissions(ownerUid, 50, pool);
    const visibleToOtherOwner = await listPendingSponsorshipSubmissions(otherOwnerUid, 50, pool);
    assert.equal(visibleToOwner.length, 1);
    assert.equal(visibleToOwner[0].id, created.submission.id);
    assert.equal(visibleToOtherOwner.length, 0);

    const rollbackKey = `audit-failure-${suffix}`;
    await assert.rejects(
      createPendingSponsorshipSubmission({ ...input, idempotencyKey: rollbackKey }, {
        pool,
        appendAudit: async () => { throw new Error('injected audit failure'); },
      }),
      /injected audit failure/,
    );
    const rolledBack = await pool.query(
      'SELECT count(*)::int AS count FROM jerry_sponsorship_submissions WHERE owner_user_id=$1 AND idempotency_key=$2',
      [ownerId, rollbackKey],
    );
    assert.equal(rolledBack.rows[0].count, 0,
      'A failed audit append must roll back the pending submission too.');

    // Exercise the real pending -> pledged path against the disposable database.
    // Only the object download is injected; metadata, approval, STOP lease,
    // approval audit, security audit and controlled SQL transition are real.
    const termsHash = createHash('sha256').update(JSON.stringify(input.terms)).digest('hex');
    const approvalScope = {
      operation: 'sponsorship_pledge',
      submissionId: created.submission.id,
      ownerUid,
      counterparty: input.sponsorName,
      sponsorName: input.sponsorName,
      amount: created.submission.amount,
      amountUsd: 1250.5,
      currencyCode: 'USD',
      purpose: input.purpose,
      termsHash,
      terms: input.terms,
      evidenceObjectId: evidenceId,
      evidenceObjectKey: evidenceKey,
      evidenceByteSize: 12,
      evidenceSha256: evidenceDigest,
    };
    const approval = await createSharedApproval({
      action: 'financial_commitment',
      summary: 'Approve exact sponsorship commitment for integration test',
      amountUsd: 1250.5,
      scope: approvalScope,
      ownerUid,
    });
    const decided = await decideSharedApproval(approval.id, 'approved', ownerUid);
    assert.equal(decided?.status, 'approved');

    const pledge = await pledgeSponsorshipSubmission({
      ownerUid,
      submissionId: created.submission.id,
      approvalId: approval.id,
    }, {
      pool,
      verifyEvidence: async (_uid, _bucket, metadata) => ({
        objectId: metadata.id,
        objectKey: metadata.objectKey,
        byteSize: metadata.byteSize,
        contentSha256: evidenceDigest,
      }),
    });
    assert.equal(pledge.replayed, false);
    assert.equal((pledge.submission as { status: string }).status, 'pledged');

    const approvalAudit = await pool.query(
      "SELECT count(*)::int AS count FROM jerry_security_approval_audit WHERE owner_uid=$1 AND event='approval.consumed' AND details->>'id'=$2",
      [ownerUid, approval.id],
    );
    const pledgeAudit = await pool.query(
      "SELECT count(*)::int AS count FROM jerry_security_audit WHERE owner_uid=$1 AND event='sponsorship.submission.pledged' AND details->>'approvalId'=$2",
      [ownerUid, approval.id],
    );
    assert.equal(approvalAudit.rows[0].count, 1);
    assert.equal(pledgeAudit.rows[0].count, 1);

    const pledgeReplay = await pledgeSponsorshipSubmission({
      ownerUid,
      submissionId: created.submission.id,
      approvalId: approval.id,
    }, {
      pool,
      verifyEvidence: async (_uid, _bucket, metadata) => ({
        objectId: metadata.id,
        objectKey: metadata.objectKey,
        byteSize: metadata.byteSize,
        contentSha256: evidenceDigest,
      }),
    });
    assert.equal(pledgeReplay.replayed, true);
    const auditAfterPledgeReplay = await pool.query(
      "SELECT count(*)::int AS count FROM jerry_security_audit WHERE owner_uid=$1 AND event='sponsorship.submission.pledged' AND details->>'approvalId'=$2",
      [ownerUid, approval.id],
    );
    assert.equal(auditAfterPledgeReplay.rows[0].count, 1,
      'An exact pledge replay must not consume approval or append duplicate audit events.');

    // A failure after approval consumption must roll back the approval update,
    // approval audit, pledge audit and submission transition together.
    const rollbackSubmission = await createPendingSponsorshipSubmission({
      ...input,
      idempotencyKey: `pledge-rollback-${suffix}`,
    }, { pool });
    const rollbackScope = {
      ...approvalScope,
      submissionId: rollbackSubmission.submission.id,
    };
    const rollbackApproval = await createSharedApproval({
      action: 'financial_commitment',
      summary: 'Rollback pledge transaction integration fixture',
      amountUsd: 1250.5,
      scope: rollbackScope,
      ownerUid,
    });
    await decideSharedApproval(rollbackApproval.id, 'approved', ownerUid);
    await assert.rejects(
      pledgeSponsorshipSubmission({
        ownerUid,
        submissionId: rollbackSubmission.submission.id,
        approvalId: rollbackApproval.id,
      }, {
        pool,
        verifyEvidence: async (_uid, _bucket, metadata) => ({
          objectId: metadata.id,
          objectKey: metadata.objectKey,
          byteSize: metadata.byteSize,
          contentSha256: evidenceDigest,
        }),
        appendAudit: async () => { throw new Error('injected pledge audit failure'); },
      }),
      /injected pledge audit failure/,
    );
    const rollbackState = await pool.query(
      'SELECT status FROM jerry_sponsorship_submissions WHERE id=$1',
      [rollbackSubmission.submission.id],
    );
    const rollbackApprovalState = await pool.query(
      'SELECT consumed_at FROM jerry_security_approvals WHERE id=$1',
      [rollbackApproval.id],
    );
    const rollbackApprovalAudit = await pool.query(
      "SELECT count(*)::int AS count FROM jerry_security_approval_audit WHERE owner_uid=$1 AND event='approval.consumed' AND details->>'id'=$2",
      [ownerUid, rollbackApproval.id],
    );
    assert.equal(rollbackState.rows[0].status, 'pending');
    assert.equal(rollbackApprovalState.rows[0].consumed_at, null);
    assert.equal(rollbackApprovalAudit.rows[0].count, 0,
      'Approval consumption and its audit must roll back with a failed pledge audit.');

    let enteredAudit!: () => void;
    const auditEntered = new Promise<void>((resolve) => { enteredAudit = resolve; });
    const auditGate = new Promise<void>((resolve) => { releaseAudit = resolve; });
    const concurrentInput = { ...input, idempotencyKey: `concurrent-stop-${suffix}` };
    inFlightSubmission = createPendingSponsorshipSubmission(concurrentInput, {
      pool,
      appendAudit: async (client, auditOwnerUid, actorUid, event, details) => {
        await appendSharedSecurityAuditInTransaction(
          client, auditOwnerUid, actorUid, event, details,
        );
        enteredAudit();
        await auditGate;
      },
    });
    await Promise.race([
      auditEntered,
      new Promise<never>((_, reject) => setTimeout(
        () => reject(new Error('Timed out waiting for the submission to reach its audit boundary.')),
        5000,
      )),
    ]);

    let stopCommitted = false;
    const concurrentStop = pool.query(
      "UPDATE jerry_execution_control SET stopped=true,epoch=epoch+1,reason='concurrent sponsorship STOP fixture',updated_by='test-fixture',updated_at=now() WHERE id=1",
    ).then((result) => {
      stopCommitted = true;
      return result;
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(stopCommitted, false,
      'A STOP update must wait while the sponsorship transaction holds its shared execution lease.');

    releaseAudit();
    const concurrentCreated = await inFlightSubmission;
    await concurrentStop;
    assert.equal(concurrentCreated.replayed, false);
    assert.equal(stopCommitted, true,
      'STOP must commit immediately after the in-flight leased transaction completes.');

    await assert.rejects(
      createPendingSponsorshipSubmission({ ...input, idempotencyKey: `stopped-${suffix}` }, { pool }),
      /emergency stop is engaged/i,
      'After STOP commits, the canonical lease must reject new sponsorship submissions.',
    );

    const afterStop = await pool.query(
      'SELECT count(*)::int AS count FROM jerry_sponsorship_submissions WHERE owner_user_id=$1',
      [ownerId],
    );
    assert.equal(afterStop.rows[0].count, 3,
      'Only the original pledge, rollback fixture and pre-STOP in-flight submission may exist after STOP commits.');
    assert.notEqual(ownerId, otherId);
  } finally {
    // Always unblock the injected audit gate before cleanup. Otherwise an earlier
    // assertion failure could leave the submission holding the shared STOP lease,
    // causing the cleanup UPDATE to hang behind its own abandoned test transaction.
    releaseAudit();
    if (inFlightSubmission) await inFlightSubmission.catch(() => undefined);
    await pool.query(
      "UPDATE jerry_execution_control SET stopped=$1,epoch=epoch+1,reason='sponsorship service integration cleanup',updated_by='test-fixture',updated_at=now() WHERE id=1",
      [originalStopped],
    );
    await pool.query('DELETE FROM jerry_sponsorship_submissions WHERE owner_user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[ownerUid, otherOwnerUid]]);
    await pool.query('DELETE FROM storage_objects WHERE id=$1', [evidenceId]);
    await pool.query('DELETE FROM users WHERE uid = ANY($1::text[])', [[ownerUid, otherOwnerUid]]);
    await pool.end();
  }
});
