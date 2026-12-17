import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import {
  createSelfDevelopmentApproval, decideSharedApproval, listSharedApprovals,
  reserveSharedApproval, finalizeSharedApprovalReservation,
} from './approvalStore.ts';

const enabled = process.env.JERRY_JOURNAL_TEST_DATABASE === '1';
const disposable = /test|tenant/i.test(process.env.SQL_DB_NAME ?? '');

function proposalScope(proposalId: string) {
  return {
    kind: 'jerry_self_development', proposalId, title: 'Jerry secure build upgrade',
    capabilityGap: 'Builds are not yet independently reproducible.',
    proposedChange: 'Add isolated reproducible build capacity.',
    vendor: 'Example Provider', recipient: 'Example Provider Ltd',
    purpose: 'Provide isolated reproducible build capacity for Jerry',
    expectedBenefit: 'Repeatable release builds with auditable artifacts.',
    risks: ['Provider outage', 'Exposure of build secrets'],
    alternatives: ['Use existing local build process', 'Use another provider'],
    successCriteria: ['Two identical clean builds', 'No secret leakage in logs'],
    rollbackPlan: 'Disable provider integration and return to the last verified build path.',
    currency: 'USD', oneTimeCostUsd: 80, recurringCostUsd: 10,
    durationMonths: 6, totalCostUsd: 140,
    fundingSource: 'verified_business_surplus',
  };
}

test('self-development approval is owner-scoped and can only be decided by its owner', {
  skip: !enabled ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Approval integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER);
  const pool = createPool();
  const owner = `self-development-owner-${randomUUID()}`;
  const otherOwner = `self-development-other-${randomUUID()}`;
  let approvalId = '';
  try {
    const approval = await createSelfDevelopmentApproval({
      ownerUid: owner, proposalId: 'upgrade-001',
      summary: 'Jerry self-development proposal: secure build upgrade',
      amountUsd: 140, scope: proposalScope('upgrade-001'),
    });
    approvalId = approval.id;
    assert.equal(approval.status, 'pending');
    assert.equal(approval.ownerUid, owner);
    assert.equal(approval.scope?.capabilityGap, 'Builds are not yet independently reproducible.');
    assert.deepEqual(approval.scope?.risks, ['Provider outage', 'Exposure of build secrets']);
    assert.deepEqual(approval.scope?.alternatives, ['Use existing local build process', 'Use another provider']);
    assert.deepEqual(approval.scope?.successCriteria, ['Two identical clean builds', 'No secret leakage in logs']);
    assert.equal(approval.scope?.rollbackPlan, 'Disable provider integration and return to the last verified build path.');
    assert.equal((await listSharedApprovals(owner)).some((item) => item.id === approval.id), true);
    assert.equal((await listSharedApprovals(otherOwner)).some((item) => item.id === approval.id), false);
    assert.equal(await decideSharedApproval(approval.id, 'approved', otherOwner), null,
      'A different authenticated UID must not approve another owner’s proposal.');
    assert.equal((await decideSharedApproval(approval.id, 'rejected', owner))?.status, 'rejected');
    assert.equal(await decideSharedApproval(approval.id, 'approved', owner), null,
      'A rejected proposal is terminal and cannot later be approved.');
    await assert.rejects(() => createSelfDevelopmentApproval({
      ownerUid: owner, proposalId: 'upgrade-001',
      summary: 'Duplicate proposal', amountUsd: 140, scope: proposalScope('upgrade-001'),
    }), /already exists/);
  } finally {
    await pool.query('DELETE FROM jerry_security_approval_audit WHERE owner_uid = ANY($1::text[])', [[owner, otherOwner]]);
    await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid = ANY($1::text[])', [[owner, otherOwner]]);
    await pool.end();
  }
});

test('approved self-development authority is bound to exact scope and consumed once', {
  skip: !enabled ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Approval integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  const pool = createPool();
  const owner = `self-development-single-use-${randomUUID()}`;
  const proposalId = randomUUID();
  const reservationId = randomUUID();
  let approvalId = '';
  const control = await pool.query('SELECT stopped FROM jerry_execution_control WHERE id=1');
  if (typeof control.rows[0]?.stopped !== 'boolean') throw new Error('Shared execution-control fixture is missing.');
  const originalStopped = control.rows[0].stopped as boolean;
  try {
    await pool.query("UPDATE jerry_execution_control SET stopped=false,epoch=epoch+1,reason='self-development test fixture',updated_by='test-fixture',updated_at=now() WHERE id=1");
    const scope = proposalScope(proposalId);
    const approval = await createSelfDevelopmentApproval({
      ownerUid: owner, proposalId, summary: 'Jerry self-development exact-scope test',
      amountUsd: 140, scope,
    });
    approvalId = approval.id;
    assert.equal((await decideSharedApproval(approval.id, 'approved', owner))?.status, 'approved');
    await pool.query("UPDATE jerry_execution_control SET stopped=true,epoch=epoch+1,reason='self-development emergency-stop test',updated_by='test-fixture',updated_at=now() WHERE id=1");
    await assert.rejects(
      () => reserveSharedApproval(approval.id, 'financial_commitment', owner, reservationId, scope),
      /emergency stop is active or unavailable/,
      'The emergency stop must block reservation of an approved upgrade.',
    );
    await pool.query("UPDATE jerry_execution_control SET stopped=false,epoch=epoch+1,reason='self-development test resumes',updated_by='test-fixture',updated_at=now() WHERE id=1");
    const changedScope = { ...scope, recipient: 'Different Recipient Ltd' };
    assert.equal(await reserveSharedApproval(approval.id, 'financial_commitment', owner, reservationId, changedScope), null,
      'An altered recipient must not match the immutable approval scope.');
    const reserved = await reserveSharedApproval(approval.id, 'financial_commitment', owner, reservationId, scope);
    assert.equal(reserved?.reservationId, reservationId);
    const consumed = await finalizeSharedApprovalReservation(approval.id, owner, reservationId);
    assert.ok(consumed?.consumedAt);
    assert.equal(await reserveSharedApproval(approval.id, 'financial_commitment', owner, reservationId, scope), null,
      'A consumed financial approval must not be reused.');
  } finally {
    if (approvalId) {
      await pool.query('DELETE FROM jerry_security_approval_audit WHERE owner_uid=$1', [owner]);
      await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1', [owner]);
    }
    await pool.query("UPDATE jerry_execution_control SET stopped=$1,epoch=epoch+1,reason='self-development test cleanup',updated_by='test-fixture',updated_at=now() WHERE id=1", [originalStopped]);
    await pool.end();
  }
});
