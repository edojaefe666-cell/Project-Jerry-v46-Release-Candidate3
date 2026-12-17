import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomUUID, sign as signEd25519 } from 'node:crypto';
import { createPool } from './index.ts';
import { getTaskTenantForOwner } from './taskTenant.ts';
import { PostgresTaskRepository } from './taskRepository.ts';
import { createTaskExecutionApproval, decideSharedApproval } from './approvalStore.ts';
import { admitTaskExecution } from './taskExecutionAdmission.ts';
import { createTaskExecutionProviderRegistry } from './taskExecutionProviderRegistry.ts';
import { dispatchNextRegisteredTaskExecution } from './taskExecutionDispatcher.ts';
import { readSharedExecutionControl } from './executionControl.ts';
import { addOwnerTaskExecutionReviewNote, listOwnerTaskExecutionHistory } from './taskExecutionHistory.ts';
import { addOwnerTaskExecutionReconciliation } from './taskExecutionReconciliation.ts';
import { verifyOwnerEvidenceContent, listOwnerEvidenceIntegrityChecks } from './taskExecutionEvidenceIntegrity.ts';
import { verifyAndRecordTrustedProviderReceipt, listOwnerTrustedProviderReceipts } from './taskExecutionTrustedReceiptStore.ts';
import { createTrustedProviderReceiptKeyRegistry, serializeTrustedProviderReceipt, type SignedProviderReceipt } from './taskExecutionTrustedReceipt.ts';
import { registerTrustedProviderKey, revokeTrustedProviderKey, loadTrustedProviderReceiptKeyRegistry, listTrustedProviderKeyRegistry, listTrustedProviderKeyAudit, resolveTrustedProviderForAction } from './taskExecutionTrustedKeyStore.ts';
import { buildTaskExecutionApprovalScope } from '../lib/taskExecutionApproval.ts';
import type { ISODateTime, Task, UUID } from '../lib/orchestration/model.ts';

const enabled = process.env.JERRY_TASK_EXECUTION_TEST_DATABASE === '1';
const disposable = /test|tenant/i.test(process.env.SQL_DB_NAME ?? '');

function makePurchaseTask(tenantId: UUID): Task {
  const now = new Date().toISOString() as ISODateTime;
  const actor = { kind: 'owner' as const, id: randomUUID() as UUID };
  return {
    id: randomUUID() as UUID, entityType: 'task', schemaVersion: 1,
    createdAt: now, createdBy: actor, updatedAt: now, updatedBy: actor,
    version: 1, tenantId, businessId: null, correlationId: randomUUID() as UUID,
    causationId: null, archivedAt: null, metadata: {}, goalId: null, milestoneId: null,
    parentTaskId: null, title: 'Approved purchase test', description: 'Test-only exact purchase approval',
    kind: 'purchase', status: 'waiting_for_approval', priority: 3, assignedEngineId: null,
    assignedAgentId: null, dependencyTaskIds: [], idempotencyKey: 'admission-task-' + randomUUID(),
    attemptCount: 0, maxAttempts: 2, nextAttemptAt: null, startedAt: null,
    completedAt: null, checkpointRef: null, resultSummary: null, acceptanceCriteria: [],
    authorizationId: null, verificationId: null,
    resourceBudget: { maxUsdMinor: 5000 as Task['resourceBudget']['maxUsdMinor'], maxDurationSeconds: 60, maxAttempts: 2, allowedScopes: ['purchase.submit'] },
    failure: null,
  };
}

test('concurrent admission attempts cannot release the winning attempt approval reservation', {
  skip: !enabled
    ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Execution admission integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  const pool = createPool();
  const ownerUid = 'task-admission-race-' + randomUUID();
  try {
    const tenantId = await getTaskTenantForOwner(ownerUid, ownerUid + '@example.invalid') as UUID;
    const task = makePurchaseTask(tenantId);
    const payload = {
      amountUsd: 25,
      recipient: 'race-test-vendor@example.invalid',
      purpose: 'Verify concurrent admission reservation ownership',
      item: 'race test materials',
    };
    await new PostgresTaskRepository(pool).create(task);
    const scope = buildTaskExecutionApprovalScope({ task, ownerUid, action: 'purchase', payload });
    const pending = await createTaskExecutionApproval({
      action: 'purchase', summary: 'Concurrent admission reservation ownership test',
      amountUsd: 25, scope, ownerUid, taskId: task.id, tenantId,
    });
    const approved = await decideSharedApproval(pending.id, 'approved', ownerUid);
    assert.ok(approved);
    const idempotencyKey = 'concurrent-admission-' + randomUUID();
    const input = {
      taskId: task.id, tenantId, ownerUid, action: 'purchase' as const,
      payload, approvalId: pending.id, idempotencyKey, database: pool,
    };

    const attempts = await Promise.allSettled([
      admitTaskExecution(input),
      admitTaskExecution(input),
    ]);
    const fulfilled = attempts.filter(
      (item): item is PromiseFulfilledResult<Awaited<ReturnType<typeof admitTaskExecution>>> =>
        item.status === 'fulfilled',
    );
    assert.ok(fulfilled.length >= 1, 'At least one concurrent admission attempt must succeed.');
    const winner = fulfilled.find(item => !item.value.reused)?.value ?? fulfilled[0].value;
    const rows = await pool.query(
      `SELECT execution_id,approval_reservation_id,status
       FROM jerry_task_executions
       WHERE tenant_id=$1 AND idempotency_key=$2`,
      [tenantId,idempotencyKey],
    );
    assert.equal(rows.rowCount,1,'One logical idempotency key must create exactly one durable execution.');
    assert.equal(rows.rows[0].execution_id,winner.executionId);
    assert.equal(rows.rows[0].status,'admitted');

    const approvalRow = await pool.query(
      `SELECT reservation_id,consumed_at,status
       FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2`,
      [pending.id,ownerUid],
    );
    assert.equal(approvalRow.rows[0].status,'approved');
    assert.equal(approvalRow.rows[0].consumed_at,null);
    assert.equal(approvalRow.rows[0].reservation_id,rows.rows[0].approval_reservation_id,
      'The losing concurrent request must not release the winner reservation.');

    const replay = await admitTaskExecution(input);
    assert.equal(replay.executionId,winner.executionId);
    assert.equal(replay.reused,true);
    const reservationAfterReplay = await pool.query(
      'SELECT reservation_id FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [pending.id,ownerUid],
    );
    assert.equal(reservationAfterReplay.rows[0].reservation_id,rows.rows[0].approval_reservation_id);
  } finally {
    await pool.end();
  }
});

test('task execution admission requires exact approval, persists once and supports safe idempotent replay', {
  skip: !enabled
    ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Execution admission integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_DB_NAME);
  const pool = createPool();
  const ownerUid = 'task-admission-' + randomUUID();
  try {
    const tenantId = await getTaskTenantForOwner(ownerUid, ownerUid + '@example.invalid') as UUID;
    const task = makePurchaseTask(tenantId);
    const payload = {
      amountUsd: 25,
      recipient: 'approved-vendor@example.invalid',
      purpose: 'Purchase test materials for Jerry development',
      item: 'test materials',
    };
    await new PostgresTaskRepository(pool).create(task);
    const scope = buildTaskExecutionApprovalScope({
      task, ownerUid, action: 'purchase', payload,
    });
    const pending = await createTaskExecutionApproval({
      action: 'purchase', summary: 'Integration-only exact task purchase approval',
      amountUsd: 25, scope, ownerUid, taskId: task.id, tenantId,
    });
    task.authorizationId = pending.id as UUID;
    const linked = await new PostgresTaskRepository(pool).get(task.id, tenantId);
    assert.equal(linked?.authorizationId, pending.id, 'Approval and task linkage must commit atomically.');
    assert.equal(linked?.status, 'waiting_for_approval', 'A pending approval must not queue the task.');
    const approved = await decideSharedApproval(pending.id, 'approved', ownerUid);
    assert.ok(approved, 'Owner approval must be explicitly recorded before admission.');
    const ownerApprovedTask = await new PostgresTaskRepository(pool).get(task.id, tenantId);
    assert.equal(ownerApprovedTask?.status, 'queued', 'The owner decision must queue the linked task atomically.');
    task.status = 'queued';

    // A task changed out from under a pending approval must cause the
    // approval decision transaction to roll back rather than authorize stale work.
    const staleTask = makePurchaseTask(tenantId);
    await new PostgresTaskRepository(pool).create(staleTask);
    const staleScope = buildTaskExecutionApprovalScope({
      task: staleTask, ownerUid, action: 'purchase', payload,
    });
    const staleApproval = await createTaskExecutionApproval({
      action: 'purchase', summary: 'Stale task approval rollback test',
      amountUsd: 25, scope: staleScope, ownerUid,
      taskId: staleTask.id, tenantId,
    });
    await pool.query(
      `UPDATE jerry_tasks
       SET status='cancelled',version=version+1,
           task_json=jsonb_set(jsonb_set(task_json,'{status}','"cancelled"'::jsonb),
                               '{version}',to_jsonb(version+1))
       WHERE task_id=$1 AND tenant_id=$2`,
      [staleTask.id,tenantId],
    );
    await assert.rejects(
      decideSharedApproval(staleApproval.id, 'approved', ownerUid),
      /linked task no longer matches|changed during owner decision/i,
    );
    const staleDecision = await pool.query(
      'SELECT status FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [staleApproval.id,ownerUid],
    );
    assert.equal(staleDecision.rows[0]?.status, 'pending',
      'A stale-task approval decision must roll back with the task transition.');

    // Exact approval scope must reject a different authenticated owner even
    // when the caller knows the task ID, tenant ID and approval ID.
    await assert.rejects(admitTaskExecution({
      taskId: task.id, tenantId, ownerUid: ownerUid + '-attacker', action: 'purchase',
      payload, approvalId: pending.id, idempotencyKey: 'wrong-owner-' + randomUUID(), database: pool,
    }), /approval|owner|scope/i);

    // A changed action payload cannot reuse the approval under a fresh key.
    await assert.rejects(admitTaskExecution({
      taskId: task.id, tenantId, ownerUid, action: 'purchase',
      payload: { ...payload, amountUsd: 26 },
      approvalId: pending.id, idempotencyKey: 'wrong-payload-' + randomUUID(), database: pool,
    }), /approval|scope|budget/i);

    const first = await admitTaskExecution({
      taskId: task.id, tenantId, ownerUid, action: 'purchase', payload,
      approvalId: pending.id, idempotencyKey: 'admission-' + randomUUID(), database: pool,
    });
    assert.equal(first.status, 'admitted');
    assert.equal(first.reused, false);

    const replay = await admitTaskExecution({
      taskId: task.id, tenantId, ownerUid, action: 'purchase', payload,
      approvalId: pending.id, idempotencyKey: first.idempotencyKey, database: pool,
    });
    assert.equal(replay.executionId, first.executionId);
    assert.equal(replay.reused, true);

    await assert.rejects(admitTaskExecution({
      taskId: task.id, tenantId, ownerUid, action: 'purchase',
      payload: { ...payload, amountUsd: 26 },
      approvalId: pending.id, idempotencyKey: first.idempotencyKey, database: pool,
    }), /idempotency key was reused/i);

    const persisted = await pool.query(
      `SELECT status,attempt_count,payload_sha256,approval_id,approval_reservation_id,stop_epoch
       FROM jerry_task_executions WHERE execution_id=$1 AND tenant_id=$2`,
      [first.executionId,tenantId],
    );
    assert.equal(persisted.rowCount, 1);
    assert.equal(persisted.rows[0].status, 'admitted');
    assert.equal(persisted.rows[0].attempt_count, 0);
    assert.equal(persisted.rows[0].approval_id, pending.id);
    assert.equal(typeof persisted.rows[0].approval_reservation_id, 'string');
    assert.ok(Number(persisted.rows[0].stop_epoch) >= 1);
    const audit = await pool.query(
      `SELECT event,details FROM jerry_security_audit
       WHERE owner_uid=$1 AND event='task.execution_admitted'
         AND details->>'executionId'=$2`,
      [ownerUid,first.executionId],
    );
    assert.equal(audit.rowCount, 1, 'Ledger admission and its audit evidence must commit together.');
    assert.equal(audit.rows[0].details.dispatchPerformed, false);
    assert.equal(audit.rows[0].details.externalActionsPerformed, false);
  } finally {
    await pool.end();
  }
});


test('task approval rejection and expiry never queue the linked task', {
  skip: !enabled
    ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Execution admission integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  const pool = createPool();
  const ownerUid = 'task-approval-negative-' + randomUUID();
  const tenantId = await getTaskTenantForOwner(ownerUid, ownerUid + '@example.invalid') as UUID;
  const repository = new PostgresTaskRepository(pool);
  const rejectedTask = makePurchaseTask(tenantId);
  const expiredTask = makePurchaseTask(tenantId);
  const payload = {
    amountUsd: 25,
    recipient: 'approved-vendor@example.invalid',
    purpose: 'Purchase test materials for Jerry development',
    item: 'test materials',
  };
  const createdApprovalIds: string[] = [];
  try {
    await repository.create(rejectedTask);
    const rejectedScope = buildTaskExecutionApprovalScope({
      task: rejectedTask, ownerUid, action: 'purchase', payload,
    });
    const rejectedApproval = await createTaskExecutionApproval({
      action: 'purchase', summary: 'Integration-only rejection test',
      amountUsd: 25, scope: rejectedScope, ownerUid, taskId: rejectedTask.id, tenantId,
    });
    createdApprovalIds.push(rejectedApproval.id);
    assert.equal((await decideSharedApproval(rejectedApproval.id, 'rejected', ownerUid))?.status, 'rejected');
    assert.equal((await repository.get(rejectedTask.id, tenantId))?.status, 'rejected',
      'A rejected owner decision must atomically leave the task non-queued.');

    await repository.create(expiredTask);
    const expiredScope = buildTaskExecutionApprovalScope({
      task: expiredTask, ownerUid, action: 'purchase', payload,
    });
    const expiredApproval = await createTaskExecutionApproval({
      action: 'purchase', summary: 'Integration-only expiry test',
      amountUsd: 25, scope: expiredScope, ownerUid, taskId: expiredTask.id, tenantId,
    });
    createdApprovalIds.push(expiredApproval.id);
    await pool.query(
      "UPDATE jerry_security_approvals SET created_at=now()-interval '16 minutes' WHERE id=$1 AND owner_uid=$2",
      [expiredApproval.id, ownerUid],
    );
    assert.equal(await decideSharedApproval(expiredApproval.id, 'approved', ownerUid), null,
      'An expired approval request must not accept an owner decision.');
    assert.equal((await repository.get(expiredTask.id, tenantId))?.status, 'waiting_for_approval',
      'An expired approval must not queue its task.');
  } finally {
    await pool.query('DELETE FROM jerry_security_audit WHERE owner_uid=$1', [ownerUid]);
    await pool.query('DELETE FROM jerry_security_approval_audit WHERE owner_uid=$1', [ownerUid]);
    await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1', [ownerUid]);
    await pool.query('DELETE FROM jerry_task_transition_audit WHERE tenant_id=$1', [tenantId]);
    await pool.query('DELETE FROM jerry_tasks WHERE tenant_id=$1', [tenantId]);
    await pool.end();
  }
});


test('owner-approved admission flows through the dispatcher to a fake provider exactly once', {
  skip: !enabled
    ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Execution admission integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  const pool = createPool();
  const ownerUid = 'task-admission-dispatch-' + randomUUID();
  try {
    const tenantId = await getTaskTenantForOwner(ownerUid, ownerUid + '@example.invalid') as UUID;
    const control = await readSharedExecutionControl(pool);
    assert.equal(control.stopped, false, 'The disposable integration database must be resumed for this fake-provider test.');

    const task = makePurchaseTask(tenantId);
    task.kind = 'contract';
    task.title = 'Fake-provider contract admission test';
    const payload = {
      amountUsd: 25,
      recipient: 'fake-provider@example.invalid',
      purpose: 'End-to-end admission/dispatcher integration test',
      item: 'nonexistent test item',
    };
    await new PostgresTaskRepository(pool).create(task);
    const scope = buildTaskExecutionApprovalScope({ task, ownerUid, action: 'contract', payload });
    const pending = await createTaskExecutionApproval({
      action: 'contract',
      summary: 'Fake-provider end-to-end integration authorization',
      amountUsd: 25,
      scope,
      ownerUid,
      taskId: task.id,
      tenantId,
    });
    const approved = await decideSharedApproval(pending.id, 'approved', ownerUid);
    assert.ok(approved);

    const admitted = await admitTaskExecution({
      taskId: task.id,
      tenantId,
      ownerUid,
      action: 'contract',
      payload,
      approvalId: approved.id,
      idempotencyKey: 'end-to-end-' + randomUUID(),
      database: pool,
    });
    assert.equal(admitted.status, 'admitted');
    assert.equal(admitted.reused, false);

    const registry = createTaskExecutionProviderRegistry();
    let providerCalls = 0;
    registry.register({
      name: 'fake-integration-provider',
      actions: ['contract'],
      idempotency: {
        mode: 'native',
        keyScope: 'provider_account',
        retentionSeconds: 604800,
        sameKeySamePayloadReturnsOriginalResult: true,
        sameKeyDifferentPayloadRejected: true,
      },
      verification: {
        status: 'verified',
        evidenceRef: 'disposable-fake-provider-contract-test',
        contractTestSha256: 'a'.repeat(64),
        verifiedAt: new Date().toISOString(),
        verifiedBy: 'disposable-integration-test',
      },
      provider: {
        execute: async request => {
          providerCalls += 1;
          assert.equal(request.executionId, admitted.executionId);
          assert.equal(request.idempotencyKey, admitted.idempotencyKey);
          assert.equal(request.action, 'contract');
          assert.equal(request.payload.recipient, payload.recipient);
          assert.equal(request.signal.aborted, false);
          return { externalReference: 'fake-receipt-' + admitted.executionId };
        },
      },
    });

    const dispatched = await dispatchNextRegisteredTaskExecution({
      pool,
      registry,
      workerId: 'fake-admission-dispatch-integration',
      leaseDurationMs: 30_000,
    });
    assert.deepEqual(dispatched, {
      status: 'dispatched',
      providerName: 'fake-integration-provider',
      outcome: {
        status: 'succeeded',
        externalReference: 'fake-receipt-' + admitted.executionId,
      },
    });
    assert.equal(providerCalls, 1, 'The admitted execution must reach the fake provider exactly once.');

    const final = await pool.query(
      'SELECT status,external_reference,attempt_count FROM jerry_task_executions WHERE execution_id=$1 AND tenant_id=$2',
      [admitted.executionId, tenantId],
    );
    assert.deepEqual(final.rows[0], {
      status: 'succeeded',
      external_reference: 'fake-receipt-' + admitted.executionId,
      attempt_count: 1,
    });
    const events = await pool.query(
      'SELECT event_type FROM jerry_task_execution_events WHERE execution_id=$1 AND tenant_id=$2 ORDER BY created_at,event_id',
      [admitted.executionId, tenantId],
    );
    assert.deepEqual(events.rows.map(row => row.event_type), [
      'execution_started',
      'provider_dispatch_started',
      'execution_succeeded',
    ]);
    const audit = await pool.query(
      `SELECT event,details FROM jerry_security_audit
       WHERE owner_uid=$1 AND event='task.execution_admitted'
         AND details->>'executionId'=$2`,
      [ownerUid, admitted.executionId],
    );
    assert.equal(audit.rowCount, 1);
    assert.equal(audit.rows[0].details.dispatchPerformed, false,
      'Admission audit must truthfully record that admission itself did not dispatch.');

    const history = await listOwnerTaskExecutionHistory(ownerUid,50,pool);
    const historyItem = history.find(item => item.executionId === admitted.executionId);
    assert.ok(historyItem, 'The authenticated owner must be able to inspect the completed execution.');
    assert.equal(historyItem.status, 'succeeded');
    assert.equal(historyItem.attempts.length, 1);
    assert.deepEqual(historyItem.events.map(event => event.eventType), [
      'execution_started',
      'provider_dispatch_started',
      'execution_succeeded',
    ]);
    assert.equal(historyItem.reviewNotes.length, 0);
    assert.equal((await listOwnerTaskExecutionHistory(ownerUid + '-other',50,pool)).length, 0,
      'Execution history must never cross owner boundaries.');

    const review = await addOwnerTaskExecutionReviewNote({
      ownerUid,
      executionId:admitted.executionId,
      disposition:'reviewed',
      note:'Fake-provider receipt verified in the disposable integration environment.',
      database:pool,
    });
    assert.equal(review.executionId,admitted.executionId);
    assert.equal(review.disposition,'reviewed');
    const reviewed = await listOwnerTaskExecutionHistory(ownerUid,50,pool);
    assert.equal(reviewed.find(item => item.executionId === admitted.executionId)?.reviewNotes.length,1);
    await assert.rejects(addOwnerTaskExecutionReviewNote({
      ownerUid:ownerUid + '-other',
      executionId:admitted.executionId,
      disposition:'reviewed',
      note:'Unauthorized owner must not annotate this execution.',
      database:pool,
    }),/not found for this owner/i);
    const reviewAudit = await pool.query(
      `SELECT details FROM jerry_security_audit
       WHERE owner_uid=$1 AND event='task.execution_owner_reviewed'
         AND details->>'executionId'=$2`,
      [ownerUid,admitted.executionId],
    );
    assert.equal(reviewAudit.rowCount,1);
    assert.equal(reviewAudit.rows[0].details.ledgerStatusChanged,false);
    assert.equal(reviewAudit.rows[0].details.retryAuthorized,false);

    // Move the test-only successful fake-provider execution into quarantine so
    // evidence integrity can be exercised without a real provider or side effect.
    await pool.query(
      "UPDATE jerry_task_executions SET status='reconciliation_required' WHERE execution_id=$1 AND owner_uid=$2",
      [admitted.executionId,ownerUid],
    );
    const evidenceContent='Fake provider receipt reference: fake-receipt-'+admitted.executionId;
    const evidenceSha256=createHash('sha256').update(evidenceContent,'utf8').digest('hex');
    const reconciliation=await addOwnerTaskExecutionReconciliation({
      ownerUid,executionId:admitted.executionId,decision:'unresolved',
      evidenceSource:'service_record',evidenceReference:'test://fake-provider-receipt',
      evidenceSha256,observedAt:new Date().toISOString(),
      ownerStatement:'Disposable integration evidence for digest verification.',
      database:pool,
    });
    const matchingCheck=await verifyOwnerEvidenceContent({
      ownerUid,executionId:admitted.executionId,
      reconciliationId:reconciliation.reconciliationId,evidenceContent,database:pool,
    });
    assert.equal(matchingCheck.integrityMatches,true);
    assert.equal(matchingCheck.claimedSha256,evidenceSha256);
    const mismatchingCheck=await verifyOwnerEvidenceContent({
      ownerUid,executionId:admitted.executionId,
      reconciliationId:reconciliation.reconciliationId,
      evidenceContent:evidenceContent+' altered',database:pool,
    });
    assert.equal(mismatchingCheck.integrityMatches,false);
    const integrityHistory=await listOwnerEvidenceIntegrityChecks(
      ownerUid,admitted.executionId,reconciliation.reconciliationId,pool,
    );
    assert.deepEqual(integrityHistory.map(item=>item.integrityMatches).sort(),[false,true]);
    assert.equal((await listOwnerEvidenceIntegrityChecks(
      ownerUid+'-other',admitted.executionId,reconciliation.reconciliationId,pool,
    )).length,0,'Evidence integrity history must be owner-isolated.');
    const quarantine=await pool.query(
      'SELECT status FROM jerry_task_executions WHERE execution_id=$1 AND owner_uid=$2',
      [admitted.executionId,ownerUid],
    );
    assert.equal(quarantine.rows[0].status,'reconciliation_required',
      'Digest matches and mismatches must never clear execution quarantine.');
    const integrityAudit=await pool.query(
      `SELECT details FROM jerry_security_audit
       WHERE owner_uid=$1 AND event='task.execution_evidence_integrity_checked'
         AND details->>'executionId'=$2 ORDER BY created_at`,
      [ownerUid,admitted.executionId],
    );
    assert.equal(integrityAudit.rowCount,2);
    assert.equal(integrityAudit.rows[0].details.sourceAuthenticityVerified,false);
    assert.equal(integrityAudit.rows[0].details.executionOutcomeVerified,false);
    assert.equal(integrityAudit.rows[0].details.retryAuthorized,false);
    assert.equal(integrityAudit.rows[1].details.integrityMatches,false);

    // Verify and persist a provider receipt signed by a test-only Ed25519 key.
    // No live provider is contacted; the trust root exists only in this test.
    const executionBinding=await pool.query(
      'SELECT action,idempotency_key FROM jerry_task_executions WHERE execution_id=$1 AND owner_uid=$2',
      [admitted.executionId,ownerUid],
    );
    const {publicKey,privateKey}=generateKeyPairSync('ed25519');
    const now=new Date();
    const issuedAt=new Date(now.getTime()-30_000).toISOString();
    const expiresAt=new Date(now.getTime()+5*60_000).toISOString();
    const trustedReceiptKeyRegistry=createTrustedProviderReceiptKeyRegistry();
    trustedReceiptKeyRegistry.register({
      providerName:'fake-provider',keyId:'fake-ed25519-1',
      publicKeyPem:publicKey.export({type:'spki',format:'pem'}).toString(),
      actions:[String(executionBinding.rows[0].action)],
      notBefore:new Date(now.getTime()-24*60*60_000).toISOString(),
      notAfter:new Date(now.getTime()+24*60*60_000).toISOString(),
    });
    const signedReceipt:SignedProviderReceipt={
      schemaVersion:1,providerName:'fake-provider',keyId:'fake-ed25519-1',
      receiptId:'fake-receipt-'+randomUUID(),executionId:admitted.executionId,
      idempotencyKey:String(executionBinding.rows[0].idempotency_key),
      action:String(executionBinding.rows[0].action),outcome:'settled',
      externalReference:'fake-provider-settlement-'+randomUUID(),issuedAt,expiresAt,
    };
    const signatureHex=signEd25519(null,Buffer.from(serializeTrustedProviderReceipt(signedReceipt),'utf8'),privateKey).toString('hex');
    const trustedReceipt=await verifyAndRecordTrustedProviderReceipt({
      ownerUid,executionId:admitted.executionId,receipt:signedReceipt,
      expectedProviderName:'fake-provider',signatureHex,registry:trustedReceiptKeyRegistry,database:pool,now,
    });
    assert.equal(trustedReceipt.verification.verified,true);
    assert.equal(trustedReceipt.record.outcome,'settled');

    // Persist a separate test-only trust root, reload it from PostgreSQL, then revoke it.
    const persistedKey=await registerTrustedProviderKey({
      key:{
        providerName:'fake-persisted-provider',keyId:'persisted-ed25519-'+randomUUID(),
        publicKeyPem:publicKey.export({type:'spki',format:'pem'}).toString(),
        actions:[String(executionBinding.rows[0].action)],
        notBefore:new Date(now.getTime()-60_000).toISOString(),
        notAfter:new Date(now.getTime()+60*60_000).toISOString(),
      },
      registeredBy:'disposable-integration-test',database:pool,
    });
    assert.equal(await resolveTrustedProviderForAction(String(executionBinding.rows[0].action),pool,now),persistedKey.providerName,
      'The backend must resolve the provider from trusted keys, not from the submitted receipt.');
    const persistedRegistry=await loadTrustedProviderReceiptKeyRegistry(pool);
    const persistedReceipt:SignedProviderReceipt={
      ...signedReceipt,providerName:persistedKey.providerName,keyId:persistedKey.keyId,
      receiptId:'persisted-receipt-'+randomUUID(),
    };
    const persistedSignature=signEd25519(null,Buffer.from(serializeTrustedProviderReceipt(persistedReceipt),'utf8'),privateKey).toString('hex');
    assert.equal(persistedRegistry.verify(persistedReceipt,persistedSignature,{
      providerName:persistedKey.providerName,executionId:admitted.executionId,
      idempotencyKey:String(executionBinding.rows[0].idempotency_key),
      action:String(executionBinding.rows[0].action),now,
    }).verified,true,'A durable public key should be available after trustedReceiptKeyRegistry reload.');
    await revokeTrustedProviderKey({
      providerName:persistedKey.providerName,keyId:persistedKey.keyId,
      revokedAt:now.toISOString(),revokedBy:'disposable-integration-test',
      reason:'Exercise durable key revocation',database:pool,
    });
    const revokedRegistry=await loadTrustedProviderReceiptKeyRegistry(pool);
    assert.deepEqual(revokedRegistry.verify(persistedReceipt,persistedSignature,{
      providerName:persistedKey.providerName,executionId:admitted.executionId,
      idempotencyKey:String(executionBinding.rows[0].idempotency_key),
      action:String(executionBinding.rows[0].action),now,
    }),{verified:false,reason:'revoked_key'});
    await registerTrustedProviderKey({
      key:{
        providerName:'second-fake-persisted-provider',keyId:'second-ed25519-'+randomUUID(),
        publicKeyPem:publicKey.export({type:'spki',format:'pem'}).toString(),
        actions:[String(executionBinding.rows[0].action)],
        notBefore:new Date(now.getTime()-60_000).toISOString(),
        notAfter:new Date(now.getTime()+60*60_000).toISOString(),
      },
      registeredBy:'disposable-integration-test',database:pool,
    });
    await assert.rejects(
      resolveTrustedProviderForAction(String(executionBinding.rows[0].action),pool,now),
      /Multiple trusted providers claim this action/,
      'Ambiguous provider ownership must block receipt intake.',
    );
    const registryHistory=await listTrustedProviderKeyRegistry(pool);
    assert.ok(registryHistory.keys.some(item=>item.providerName===persistedKey.providerName&&item.keyId===persistedKey.keyId));
    assert.ok(registryHistory.revocations.some(item=>item.providerName===persistedKey.providerName&&item.keyId===persistedKey.keyId));
    const trustAudit=await listTrustedProviderKeyAudit(pool);
    assert.ok(trustAudit.some(item=>item.providerName===persistedKey.providerName&&item.keyId===persistedKey.keyId&&item.eventType==='key_registered'&&item.actor==='disposable-integration-test'));
    assert.ok(trustAudit.some(item=>item.providerName===persistedKey.providerName&&item.keyId===persistedKey.keyId&&item.eventType==='key_revoked'&&item.reason==='Exercise durable key revocation'));
    await assert.rejects(
      pool.query(`UPDATE jerry_trusted_provider_key_audit SET reason='tampered' WHERE provider_name=$1 AND key_id=$2`,[persistedKey.providerName,persistedKey.keyId]),
      /append-only/,
    );
    await assert.rejects(
      pool.query(`DELETE FROM jerry_trusted_provider_key_audit WHERE provider_name=$1 AND key_id=$2`,[persistedKey.providerName,persistedKey.keyId]),
      /append-only/,
    );


    await assert.rejects(
      verifyAndRecordTrustedProviderReceipt({
        ownerUid,executionId:admitted.executionId,receipt:signedReceipt,
        expectedProviderName:'fake-provider',signatureHex,registry:trustedReceiptKeyRegistry,database:pool,now,
      }),
      /duplicate key|unique constraint/i,
      'A previously recorded provider/key/receipt identity must not be replayed.',
    );
    const trustedHistory=await listOwnerTrustedProviderReceipts(ownerUid,admitted.executionId,pool);
    assert.equal(trustedHistory.length,1);
    assert.equal((await listOwnerTrustedProviderReceipts(ownerUid+'-other',admitted.executionId,pool)).length,0);
    const trustedAudit=await pool.query(
      `SELECT details FROM jerry_security_audit
       WHERE owner_uid=$1 AND event='task.execution_trusted_provider_receipt_verified'
         AND details->>'executionId'=$2`,
      [ownerUid,admitted.executionId],
    );
    assert.equal(trustedAudit.rowCount,1);
    const replayAudit=await pool.query(
      `SELECT count(*)::int AS count FROM jerry_security_audit
       WHERE owner_uid=$1 AND event='task.execution_trusted_provider_receipt_verified'
         AND details->>'executionId'=$2`,
      [ownerUid,admitted.executionId],
    );
    assert.equal(replayAudit.rows[0].count,1,'Rejected receipt replay must not append a success audit event.');
    assert.equal(trustedAudit.rows[0].details.trustedKeySignatureVerified,true);
    assert.equal(trustedAudit.rows[0].details.providerSourceAuthenticityVerified,false);
    assert.equal(trustedAudit.rows[0].details.realWorldOutcomeIndependentlyConfirmed,false);
    assert.equal(trustedAudit.rows[0].details.retryAuthorized,false);
    const stillQuarantined=await pool.query(
      'SELECT status FROM jerry_task_executions WHERE execution_id=$1 AND owner_uid=$2',
      [admitted.executionId,ownerUid],
    );
    assert.equal(stillQuarantined.rows[0].status,'reconciliation_required',
      'A valid signed receipt must not transition or unquarantine the execution.');
  } finally {
    await pool.end();
  }
});


test('shared emergency stop blocks task admission without consuming or reserving owner approval', {
  skip: !enabled
    ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Execution admission integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_DB_NAME);
  const pool = createPool();
  const ownerUid = 'task-admission-emergency-stop-' + randomUUID();
  const tenantId = await getTaskTenantForOwner(ownerUid, ownerUid + '@example.invalid') as UUID;
  const repository = new PostgresTaskRepository(pool);
  const controlBefore = await readSharedExecutionControl(pool);
  let approvalId = '';
  try {
    const task = makePurchaseTask(tenantId);
    const payload = {
      amountUsd: 25,
      recipient: 'emergency-stop-test-vendor@example.invalid',
      purpose: 'Verify emergency stop blocks task execution admission',
      item: 'test-only item',
    };
    await repository.create(task);
    const scope = buildTaskExecutionApprovalScope({ task, ownerUid, action: 'purchase', payload });
    const pending = await createTaskExecutionApproval({
      action: 'purchase',
      summary: 'Emergency-stop admission gate integration test',
      amountUsd: 25,
      scope,
      ownerUid,
      taskId: task.id,
      tenantId,
    });
    approvalId = pending.id;
    const approved = await decideSharedApproval(pending.id, 'approved', ownerUid);
    assert.ok(approved);
    assert.equal((await repository.get(task.id, tenantId))?.status, 'queued',
      'Owner approval queues the task but does not itself dispatch it.');

    const { updateSharedExecutionControl } = await import('./executionControl.ts');
    await updateSharedExecutionControl({
      stopped: true,
      actorUid: ownerUid,
      reason: 'Integration test: verify emergency stop blocks admission',
    });

    const idempotencyKey = 'emergency-stop-admission-' + randomUUID();
    await assert.rejects(admitTaskExecution({
      taskId: task.id,
      tenantId,
      ownerUid,
      action: 'purchase',
      payload,
      approvalId: pending.id,
      idempotencyKey,
      database: pool,
    }), /emergency stop|execution stopped|stop latch/i);

    const executions = await pool.query(
      'SELECT execution_id FROM jerry_task_executions WHERE tenant_id=$1 AND task_id=$2',
      [tenantId, task.id],
    );
    assert.equal(executions.rowCount, 0,
      'A stopped system must not create an execution admission record.');

    const approval = await pool.query(
      'SELECT status,consumed_at,reservation_id FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [pending.id, ownerUid],
    );
    assert.equal(approval.rows[0]?.status, 'approved');
    assert.equal(approval.rows[0]?.consumed_at, null,
      'Emergency stop must not consume the owner authorization.');
    assert.equal(approval.rows[0]?.reservation_id, null,
      'Emergency stop must not reserve the owner authorization.');

    const stillQueued = await repository.get(task.id, tenantId);
    assert.equal(stillQueued?.status, 'queued',
      'The task remains queued and inert while emergency stop is active.');
  } finally {
    const { updateSharedExecutionControl } = await import('./executionControl.ts');
    await updateSharedExecutionControl({
      stopped: controlBefore.stopped,
      actorUid: controlBefore.updatedBy,
      reason: controlBefore.reason,
    });
    await pool.query('DELETE FROM jerry_security_audit WHERE owner_uid=$1', [ownerUid]);
    await pool.query('DELETE FROM jerry_security_approval_audit WHERE owner_uid=$1', [ownerUid]);
    if (approvalId) {
      await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1', [ownerUid]);
    }
    await pool.query('DELETE FROM jerry_task_transition_audit WHERE tenant_id=$1', [tenantId]);
    await pool.query('DELETE FROM jerry_tasks WHERE tenant_id=$1', [tenantId]);
    await pool.end();
  }
});
