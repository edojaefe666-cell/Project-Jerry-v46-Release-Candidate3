import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { getTaskTenantForOwner } from './taskTenant.ts';
import { PostgresTaskRepository } from './taskRepository.ts';
import { readSharedExecutionControl, updateSharedExecutionControl } from './executionControl.ts';
import { beginTaskExecution, claimNextTaskExecution, recoverExpiredTaskExecutions } from './taskExecutionWorker.ts';
import {
  ProviderConfirmedNotAcceptedError,
  runClaimedTaskExecution,
} from './taskExecutionProvider.ts';
import { buildTaskExecutionApprovalScope } from '../lib/taskExecutionApproval.ts';
import { createSharedApproval, decideSharedApproval, revokeSharedApproval } from './approvalStore.ts';
import type { ISODateTime, Task, UUID } from '../lib/orchestration/model.ts';

const enabled = process.env.JERRY_TASK_EXECUTION_TEST_DATABASE === '1';
const disposable = /test|tenant/i.test(process.env.SQL_DB_NAME ?? '');

function makeTask(tenantId: UUID): Task {
  const now = new Date().toISOString() as ISODateTime;
  const actor = { kind: 'owner' as const, id: randomUUID() as UUID };
  return {
    id: randomUUID() as UUID, entityType: 'task', schemaVersion: 1,
    createdAt: now, createdBy: actor, updatedAt: now, updatedBy: actor,
    version: 1, tenantId, businessId: null, correlationId: randomUUID() as UUID,
    causationId: null, archivedAt: null, metadata: {},
    goalId: null, milestoneId: null, parentTaskId: null,
    title: 'Provider worker integration test', description: 'Exercise a fake provider only',
    kind: 'research', status: 'queued', priority: 3, assignedEngineId: null,
    assignedAgentId: null, dependencyTaskIds: [], idempotencyKey: `provider-task-${randomUUID()}`,
    attemptCount: 0, maxAttempts: 3, nextAttemptAt: null, startedAt: null, completedAt: null,
    checkpointRef: null, resultSummary: null, acceptanceCriteria: [],
    authorizationId: randomUUID() as UUID, verificationId: null,
    resourceBudget: { maxUsdMinor: null, maxDurationSeconds: 60, maxAttempts: 3, allowedScopes: [] },
    failure: null,
  };
}

test('provider worker persists confirmed, rejected and uncertain fake-provider outcomes safely', {
  skip: !enabled
    ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Provider worker integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  const pool = createPool();
  const initialControl = await readSharedExecutionControl(pool);
  const controlActorUid = `provider-worker-test-control-${randomUUID()}`;
  // The database is intentionally initialized stopped. Tests must explicitly
  // resume as a test owner and restore the original latch state afterward.
  await updateSharedExecutionControl({
    stopped:false,actorUid:controlActorUid,
    reason:'Provider worker integration test setup; fake provider only',
  });

  async function admitExecution(label: string) {
    const ownerUid = `provider-worker-${label}-${randomUUID()}`;
    const tenantId = await getTaskTenantForOwner(ownerUid, `${ownerUid}@example.invalid`);
    const owner = await pool.query(
      'SELECT owner_user_id FROM jerry_owner_tenants WHERE tenant_id=$1',
      [tenantId],
    );
    assert.equal(owner.rowCount, 1);
    const task = makeTask(tenantId as UUID);
    const payload = { testOnly: true, scenario: label, nonce: randomUUID() };
    const scope = buildTaskExecutionApprovalScope({
      task, ownerUid, action: 'high_impact_change', payload,
    });
    const pending = await createSharedApproval({
      action: 'high_impact_change',
      summary: `Fake-provider integration scenario: ${label}`,
      ownerUid,
      scope,
    });
    task.authorizationId = pending.id as UUID;
    await new PostgresTaskRepository(pool).create(task);
    const approved = await decideSharedApproval(pending.id, 'approved', ownerUid);
    assert.ok(approved);
    const reservationId = randomUUID();
    await pool.query(
      `UPDATE jerry_security_approvals
       SET reservation_id=$1,reserved_at=now()
       WHERE id=$2 AND owner_uid=$3 AND status='approved'`,
      [reservationId,approved.id,ownerUid],
    );
    const control = await readSharedExecutionControl(pool);
    assert.equal(control.stopped, false, 'The shared emergency stop must be released for this test.');
    const executionId = randomUUID();
    // Match the canonical payload digest used by the immutable approval scope;
    // PostgreSQL JSONB may reorder object keys when the worker reloads it.
    const payloadSha256 = String(scope.payloadSha256);
    await pool.query(
      `INSERT INTO jerry_task_executions
       (execution_id,tenant_id,task_id,owner_user_id,owner_uid,idempotency_key,action,
        payload_sha256,payload_json,task_definition_sha256,approval_id,
        approval_reservation_id,approval_scope_sha256,status,max_attempts,stop_epoch)
       VALUES($1,$2,$3,$4,$5,$6,'high_impact_change',$7,$8::jsonb,$9,$10,$11,$12,'admitted',3,$13)`,
      [executionId,tenantId,task.id,owner.rows[0].owner_user_id,ownerUid,
       `provider-exec-${randomUUID()}`,payloadSha256,JSON.stringify(payload),
       String(scope.taskDefinitionSha256),approved.id,reservationId,approved.scopeHash,control.epoch],
    );
    return {
      executionId,ownerUid,tenantId,taskId:task.id,
      approvalId:approved.id,reservationId,
    };
  }

  async function admitAndClaim(label: string) {
    const admitted = await admitExecution(label);
    const claim = await claimNextTaskExecution(pool,{workerId:`fake-provider-worker-${label}`});
    assert.ok(claim);
    assert.equal(claim.executionId,admitted.executionId);
    return { ...admitted, claim };
  }

  try {
    const tampered = await admitAndClaim('locked-task-snapshot-tamper');
    await pool.query(
      `UPDATE jerry_tasks
       SET task_json=jsonb_set(task_json,'{title}',to_jsonb('Tampered after admission'::text))
       WHERE task_id=$1 AND tenant_id=$2`,
      [tampered.taskId,tampered.tenantId],
    );
    assert.equal(await beginTaskExecution(pool,tampered.claim,{
      workerId:'fake-provider-worker-locked-task-snapshot-tamper',
      leaseToken:tampered.claim.leaseToken,
      fencingToken:tampered.claim.fencingToken,
    }),false,'A task definition changed without a version increment must not cross execution start.');
    const tamperedExecution=await pool.query(
      'SELECT status FROM jerry_task_executions WHERE execution_id=$1',[tampered.executionId],
    );
    assert.equal(tamperedExecution.rows[0].status,'claimed',
      'A failed locked-snapshot check must roll back the executing transition.');
    const tamperedApproval=await pool.query(
      'SELECT consumed_at,reservation_id FROM jerry_security_approvals WHERE id=$1',[tampered.approvalId],
    );
    assert.equal(tamperedApproval.rows[0].consumed_at,null,
      'A failed locked-snapshot check must not consume owner approval.');
    assert.equal(tamperedApproval.rows[0].reservation_id,tampered.reservationId);
    const tamperedTask=await pool.query(
      'SELECT status FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2',
      [tampered.taskId,tampered.tenantId],
    );
    assert.equal(tamperedTask.rows[0].status,'queued');

    const success = await admitAndClaim('success');
    let successCalls = 0;
    const successOutcome = await runClaimedTaskExecution({
      pool,claim:success.claim,workerId:'fake-provider-worker-success',
      providerName:'deterministic-test-provider',
      provider:{
        execute:async request=>{
          successCalls += 1;
          assert.equal(request.executionId,success.executionId);
          assert.equal(request.action,'high_impact_change');
          assert.equal(request.payload.testOnly,true);
          assert.equal(request.signal.aborted,false);
          return {
            externalReference:`fake-receipt-${success.executionId}`,
            result:{accepted:true,providerMode:'test-only'},
          };
        },
      },
    });
    assert.deepEqual(successOutcome,{
      status:'succeeded',externalReference:`fake-receipt-${success.executionId}`,
    });
    assert.equal(successCalls,1,'The adapter must be invoked exactly once.');
    const successRow=await pool.query(
      'SELECT status,external_reference,result_json FROM jerry_task_executions WHERE execution_id=$1',
      [success.executionId],
    );
    assert.equal(successRow.rows[0].status,'succeeded');
    assert.equal(successRow.rows[0].external_reference,`fake-receipt-${success.executionId}`);
    assert.equal(successRow.rows[0].result_json.accepted,true);
    const startedTask=await pool.query(
      'SELECT status,version,task_json FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2',
      [success.taskId,success.tenantId],
    );
    assert.equal(startedTask.rows[0].status,'verifying',
      'A provider receipt must advance the canonical task to independent verification.');
    assert.equal(startedTask.rows[0].task_json.status,'verifying');
    assert.equal(startedTask.rows[0].task_json.startedAt !== null,true);
    const startTransitionAudit=await pool.query(
      `SELECT from_status,to_status FROM jerry_task_transition_audit
       WHERE task_id=$1 AND task_version=$2 AND action='task.transition'`,
      [success.taskId,startedTask.rows[0].version - 1],
    );
    assert.deepEqual(startTransitionAudit.rows.map(row=>[row.from_status,row.to_status]),[
      ['queued','executing'],
    ]);
    const outcomeTransitionAudit=await pool.query(
      `SELECT from_status,to_status FROM jerry_task_transition_audit
       WHERE task_id=$1 AND task_version=$2 AND action='task.execution_outcome'`,
      [success.taskId,startedTask.rows[0].version],
    );
    assert.deepEqual(outcomeTransitionAudit.rows.map(row=>[row.from_status,row.to_status]),[
      ['executing','verifying'],
    ]);
    const successEvents=await pool.query(
      'SELECT event_type FROM jerry_task_execution_events WHERE execution_id=$1 ORDER BY created_at,event_id',
      [success.executionId],
    );
    assert.deepEqual(successEvents.rows.map(row=>row.event_type),[
      'execution_started','provider_dispatch_started','execution_succeeded',
    ]);

    const rejected=await admitAndClaim('confirmed-not-accepted');
    let rejectedCalls=0;
    const rejectedOutcome=await runClaimedTaskExecution({
      pool,claim:rejected.claim,workerId:'fake-provider-worker-confirmed-not-accepted',
      providerName:'deterministic-test-provider',
      provider:{
        execute:async()=>{
          rejectedCalls += 1;
          throw new ProviderConfirmedNotAcceptedError('Fake provider confirmed no acceptance.');
        },
      },
    });
    assert.equal(rejectedCalls,1);
    assert.equal(rejectedOutcome.status,'failed');
    const rejectedRow=await pool.query(
      'SELECT status,failure_code FROM jerry_task_executions WHERE execution_id=$1',
      [rejected.executionId],
    );
    assert.equal(rejectedRow.rows[0].status,'failed');
    assert.equal(rejectedRow.rows[0].failure_code,'provider_confirmed_not_accepted');
    const rejectedTask=await pool.query('SELECT status FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2',
      [rejected.taskId,rejected.tenantId]);
    assert.equal(rejectedTask.rows[0].status,'failed',
      'Confirmed provider non-acceptance must transition the canonical task to failed.');

    const uncertain=await admitAndClaim('uncertain-timeout');
    let uncertainCalls=0;
    const uncertainOutcome=await runClaimedTaskExecution({
      pool,claim:uncertain.claim,workerId:'fake-provider-worker-uncertain-timeout',
      providerName:'deterministic-test-provider',
      provider:{
        execute:async()=>{
          uncertainCalls += 1;
          throw new Error('Simulated network timeout after request dispatch.');
        },
      },
    });
    assert.equal(uncertainCalls,1);
    assert.equal(uncertainOutcome.status,'reconciliation_required');
    const uncertainRow=await pool.query(
      'SELECT status,failure_code,finished_at FROM jerry_task_executions WHERE execution_id=$1',
      [uncertain.executionId],
    );
    assert.equal(uncertainRow.rows[0].status,'reconciliation_required');
    assert.equal(uncertainRow.rows[0].failure_code,'Error');
    assert.equal(uncertainRow.rows[0].finished_at,null);
    const uncertainTask=await pool.query('SELECT status FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2',
      [uncertain.taskId,uncertain.tenantId]);
    assert.equal(uncertainTask.rows[0].status,'recovery_required',
      'Uncertain provider outcomes must quarantine the canonical task for owner review.');
    const uncertainEvents=await pool.query(
      'SELECT event_type FROM jerry_task_execution_events WHERE execution_id=$1 ORDER BY created_at,event_id',
      [uncertain.executionId],
    );
    assert.deepEqual(uncertainEvents.rows.map(row=>row.event_type),[
      'execution_started','provider_dispatch_started','reconciliation_required',
    ]);

    const beforeStop=await admitAndClaim('owner-stop-before-dispatch');
    await updateSharedExecutionControl({
      stopped:true,actorUid:beforeStop.ownerUid,
      reason:'Integration test owner stop before provider dispatch',
    });
    let beforeStopCalls=0;
    const beforeStopOutcome=await runClaimedTaskExecution({
      pool,claim:beforeStop.claim,workerId:'fake-provider-worker-owner-stop-before-dispatch',
      providerName:'deterministic-test-provider',
      provider:{execute:async()=>{
        beforeStopCalls += 1;
        return {externalReference:'must-not-be-created'};
      }},
    });
    assert.equal(beforeStopCalls,0,'Emergency stop before execution start must prevent provider invocation.');
    assert.equal(beforeStopOutcome.status,'cancelled');
    const beforeStopRow=await pool.query(
      'SELECT status,lease_token_sha256,finished_at FROM jerry_task_executions WHERE execution_id=$1',
      [beforeStop.executionId],
    );
    assert.equal(beforeStopRow.rows[0].status,'cancelled');
    assert.equal(beforeStopRow.rows[0].lease_token_sha256,null);
    assert.ok(beforeStopRow.rows[0].finished_at);
    await updateSharedExecutionControl({
      stopped:false,actorUid:beforeStop.ownerUid,
      reason:'Integration test owner resumed after pre-dispatch stop',
    });

    const duringStop=await admitAndClaim('owner-stop-during-dispatch');
    let duringStopCalls=0;
    const duringStopOutcome=await runClaimedTaskExecution({
      pool,claim:duringStop.claim,workerId:'fake-provider-worker-owner-stop-during-dispatch',
      providerName:'deterministic-test-provider',
      provider:{
        execute:async request=>{
          duringStopCalls += 1;
          await updateSharedExecutionControl({
            stopped:true,actorUid:duringStop.ownerUid,
            reason:'Integration test owner stop during provider request',
          });
          return new Promise<never>((_resolve,reject)=>{
            const abort=()=>reject(request.signal.reason instanceof Error
              ? request.signal.reason : new Error('Provider signal aborted by owner stop.'));
            if(request.signal.aborted) abort();
            else request.signal.addEventListener('abort',abort,{once:true});
          });
        },
      },
    });
    assert.equal(duringStopCalls,1,'Provider is invoked once before the owner stop.');
    assert.equal(duringStopOutcome.status,'reconciliation_required');
    const duringStopRow=await pool.query(
      'SELECT status,finished_at FROM jerry_task_executions WHERE execution_id=$1',
      [duringStop.executionId],
    );
    assert.equal(duringStopRow.rows[0].status,'reconciliation_required');
    assert.equal(duringStopRow.rows[0].finished_at,null);
    const duringStopEvents=await pool.query(
      'SELECT event_type FROM jerry_task_execution_events WHERE execution_id=$1 ORDER BY created_at,event_id',
      [duringStop.executionId],
    );
    assert.deepEqual(duringStopEvents.rows.map(row=>row.event_type),[
      'execution_started','provider_dispatch_started','reconciliation_required',
    ]);
    await updateSharedExecutionControl({
      stopped:false,actorUid:duringStop.ownerUid,
      reason:'Integration test owner resumed after provider reconciliation case',
    });

    // A provider may ignore AbortSignal and still return a success-looking
    // receipt after the owner commits emergency stop. Jerry must not accept
    // that late receipt as a verified success; the remote outcome is uncertain.
    const lateReceipt=await admitAndClaim('owner-stop-late-provider-receipt');
    let lateReceiptCalls=0;
    const lateReceiptOutcome=await runClaimedTaskExecution({
      pool,claim:lateReceipt.claim,
      workerId:'fake-provider-worker-late-receipt-after-stop',
      providerName:'deterministic-test-provider',
      leaseDurationMs:3_000,
      provider:{
        execute:async()=>{
          lateReceiptCalls += 1;
          await updateSharedExecutionControl({
            stopped:true,actorUid:lateReceipt.ownerUid,
            reason:'Integration test owner stop before late fake receipt',
          });
          // Deliberately ignore the signal and return a receipt after the
          // cancellation poll has had time to observe the durable stop.
          await new Promise(resolve=>setTimeout(resolve,700));
          return {externalReference:'late-receipt-must-not-be-accepted'};
        },
      },
    });
    assert.equal(lateReceiptCalls,1);
    assert.equal(lateReceiptOutcome.status,'reconciliation_required',
      'A success-looking receipt arriving after stop must not be recorded as success.');
    const lateReceiptRow=await pool.query(
      'SELECT status,external_reference,finished_at,lease_token_sha256 FROM jerry_task_executions WHERE execution_id=$1',
      [lateReceipt.executionId],
    );
    assert.equal(lateReceiptRow.rows[0].status,'reconciliation_required');
    assert.equal(lateReceiptRow.rows[0].external_reference,null);
    assert.equal(lateReceiptRow.rows[0].finished_at,null);
    assert.equal(lateReceiptRow.rows[0].lease_token_sha256,null);
    const lateReceiptTask=await pool.query(
      'SELECT status FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2',
      [lateReceipt.taskId,lateReceipt.tenantId],
    );
    assert.equal(lateReceiptTask.rows[0].status,'recovery_required');
    const lateReceiptEvents=await pool.query(
      'SELECT event_type,details_json FROM jerry_task_execution_events WHERE execution_id=$1 ORDER BY created_at,event_id',
      [lateReceipt.executionId],
    );
    assert.deepEqual(lateReceiptEvents.rows.map(row=>row.event_type),[
      'execution_started','provider_dispatch_started','reconciliation_required',
    ]);
    assert.equal(lateReceiptEvents.rows.at(-1).details_json.dispatchStarted,true);
    await updateSharedExecutionControl({
      stopped:false,actorUid:lateReceipt.ownerUid,
      reason:'Integration test owner resumed after late-receipt quarantine',
    });

    // A non-cooperative adapter may ignore AbortSignal and never settle. Jerry
    // must stop awaiting it, persist quarantine, and never retry the execution.
    const ignoresStop=await admitAndClaim('owner-stop-noncooperative-provider');
    let ignoresStopCalls=0;
    const ignoresStopOutcome=await runClaimedTaskExecution({
      pool,claim:ignoresStop.claim,workerId:'fake-provider-worker-noncooperative-stop',
      providerName:'deterministic-test-provider',
      provider:{
        execute:async()=>{
          ignoresStopCalls += 1;
          await updateSharedExecutionControl({
            stopped:true,actorUid:ignoresStop.ownerUid,
            reason:'Integration test owner stop with non-cooperative provider',
          });
          return new Promise<never>(()=>{});
        },
      },
    });
    assert.equal(ignoresStopCalls,1);
    assert.equal(ignoresStopOutcome.status,'reconciliation_required');
    const ignoresStopRow=await pool.query(
      'SELECT status,finished_at,lease_token_sha256 FROM jerry_task_executions WHERE execution_id=$1',
      [ignoresStop.executionId],
    );
    assert.equal(ignoresStopRow.rows[0].status,'reconciliation_required');
    assert.equal(ignoresStopRow.rows[0].finished_at,null);
    assert.equal(ignoresStopRow.rows[0].lease_token_sha256,null);
    const ignoresStopEvents=await pool.query(
      'SELECT event_type FROM jerry_task_execution_events WHERE execution_id=$1 ORDER BY created_at,event_id',
      [ignoresStop.executionId],
    );
    assert.deepEqual(ignoresStopEvents.rows.map(row=>row.event_type),[
      'execution_started','provider_dispatch_started','reconciliation_required',
    ]);
    await updateSharedExecutionControl({
      stopped:false,actorUid:ignoresStop.ownerUid,
      reason:'Integration test owner resumed after non-cooperative provider quarantine',
    });

    // Owner revocation after claim but before execution start must win the
    // approval-row race: no provider adapter may be invoked, and the claim is
    // cancelled with its exact reservation released.
    const revoked=await admitAndClaim('owner-revokes-claimed-approval');
    const revokedApproval=await revokeSharedApproval(revoked.claim.approvalId,revoked.ownerUid);
    assert.ok(revokedApproval);
    assert.equal(revokedApproval.status,'rejected');
    assert.equal(revokedApproval.consumedAt,undefined);
    const revokedTask=await new PostgresTaskRepository(pool).get(
      revoked.claim.taskId as UUID,revoked.claim.tenantId as UUID,
    );
    assert.equal(revokedTask?.status,'rejected',
      'Revoking an unconsumed approval must reject its linked queued task atomically.');
    let revokedProviderCalls=0;
    const revokedOutcome=await runClaimedTaskExecution({
      pool,claim:revoked.claim,workerId:'fake-provider-worker-revoked-approval',
      providerName:'deterministic-test-provider',
      provider:{execute:async()=>{
        revokedProviderCalls += 1;
        return {externalReference:'must-not-be-created-after-revocation'};
      }},
    });
    assert.equal(revokedProviderCalls,0,
      'A revoked approval must never authorize provider dispatch.');
    assert.equal(revokedOutcome.status,'cancelled');
    const revokedExecution=await pool.query(
      'SELECT status,lease_token_sha256,finished_at FROM jerry_task_executions WHERE execution_id=$1',
      [revoked.executionId],
    );
    assert.equal(revokedExecution.rows[0].status,'cancelled');
    assert.equal(revokedExecution.rows[0].lease_token_sha256,null);
    assert.ok(revokedExecution.rows[0].finished_at);
    const revokedReservation=await pool.query(
      'SELECT status,consumed_at,reservation_id FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [revoked.claim.approvalId,revoked.ownerUid],
    );
    assert.equal(revokedReservation.rows[0].status,'rejected');
    assert.equal(revokedReservation.rows[0].consumed_at,null);
    assert.equal(revokedReservation.rows[0].reservation_id,null,
      'The pre-start cancellation must release the revoked approval reservation.');
    const revokeAudit=await pool.query(
      `SELECT 1 FROM jerry_security_approval_audit
       WHERE owner_uid=$1 AND event='approval.revoked' AND details->>'id'=$2`,
      [revoked.ownerUid,revoked.claim.approvalId],
    );
    assert.equal(revokeAudit.rowCount,1);

    const expiredApproval=await admitAndClaim('expired-owner-approval');
    await pool.query(
      "UPDATE jerry_security_approvals SET created_at=clock_timestamp()-interval '16 minutes' WHERE id=$1 AND owner_uid=$2",
      [expiredApproval.claim.approvalId,expiredApproval.ownerUid],
    );
    let expiredApprovalProviderCalls=0;
    const expiredApprovalOutcome=await runClaimedTaskExecution({
      pool,claim:expiredApproval.claim,workerId:'fake-provider-worker-expired-approval',
      providerName:'deterministic-test-provider',
      provider:{execute:async()=>{
        expiredApprovalProviderCalls += 1;
        return {externalReference:'must-not-run-for-expired-approval'};
      }},
    });
    assert.equal(expiredApprovalProviderCalls,0,
      'An approval outside the 15-minute authorization window must not authorize dispatch.');
    assert.equal(expiredApprovalOutcome.status,'cancelled');
    const expiredApprovalState=await pool.query(
      'SELECT status,consumed_at,reservation_id FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [expiredApproval.claim.approvalId,expiredApproval.ownerUid],
    );
    assert.equal(expiredApprovalState.rows[0].status,'approved');
    assert.equal(expiredApprovalState.rows[0].consumed_at,null);
    assert.equal(expiredApprovalState.rows[0].reservation_id,null);

    // An admitted execution can remain unclaimed for longer than the
    // approval TTL. Recovery must cancel its ledger row, return the task to
    // waiting_for_approval, clear the stale authorization, and release only
    // the exact unconsumed reservation.
    const expiredAdmitted=await admitExecution('expired-owner-approval-before-claim');
    await pool.query(
      "UPDATE jerry_security_approvals SET created_at=clock_timestamp()-interval '16 minutes' WHERE id=$1 AND owner_uid=$2",
      [expiredAdmitted.approvalId,expiredAdmitted.ownerUid],
    );
    const expiredAdmittedRecovery=await recoverExpiredTaskExecutions(pool);
    assert.equal(expiredAdmittedRecovery.invalidAdmittedCancelled,1);
    const expiredAdmittedExecution=await pool.query(
      'SELECT status,failure_code,finished_at FROM jerry_task_executions WHERE execution_id=$1',
      [expiredAdmitted.executionId],
    );
    assert.equal(expiredAdmittedExecution.rows[0].status,'cancelled');
    assert.equal(expiredAdmittedExecution.rows[0].failure_code,'owner_approval_invalid_before_claim');
    assert.ok(expiredAdmittedExecution.rows[0].finished_at);
    const preClaimCancelEvent=await pool.query(
      `SELECT attempt_number,fencing_token::text AS fencing_token,event_type
       FROM jerry_task_execution_events WHERE execution_id=$1 AND event_type='execution_cancelled'`,
      [expiredAdmitted.executionId],
    );
    assert.deepEqual(preClaimCancelEvent.rows,[{
      attempt_number:0,fencing_token:'0',event_type:'execution_cancelled',
    }],'A pre-claim cancellation must be recorded without fabricating an attempt or fencing token.');
    const expiredAdmittedTask=await new PostgresTaskRepository(pool).get(
      expiredAdmitted.taskId as UUID,expiredAdmitted.tenantId as UUID,
    );
    assert.equal(expiredAdmittedTask?.status,'waiting_for_approval');
    assert.equal(expiredAdmittedTask?.authorizationId,null);
    const expiredAdmittedApproval=await pool.query(
      'SELECT consumed_at,reservation_id FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [expiredAdmitted.approvalId,expiredAdmitted.ownerUid],
    );
    assert.equal(expiredAdmittedApproval.rows[0].consumed_at,null);
    assert.equal(expiredAdmittedApproval.rows[0].reservation_id,null);
    const expiredTaskAudit=await pool.query(
      `SELECT 1 FROM jerry_task_transition_audit
       WHERE tenant_id=$1 AND task_id=$2 AND action='task.execution_authorization_invalidated'
         AND from_status='queued' AND to_status='waiting_for_approval'`,
      [expiredAdmitted.tenantId,expiredAdmitted.taskId],
    );
    assert.equal(expiredTaskAudit.rowCount,1);
    const repeatedExpiredRecovery=await recoverExpiredTaskExecutions(pool);
    assert.equal(repeatedExpiredRecovery.invalidAdmittedCancelled,0,
      'A second recovery pass must not duplicate task transitions or cancellation.');

    // Race owner revocation against the admitted-row sweeper. Whichever
    // transaction wins, a follow-up pass must converge to a cancelled
    // execution, rejected task, and released unconsumed reservation.
    const concurrentRevoke=await admitExecution('concurrent-revoke-admitted-execution');
    await Promise.all([
      revokeSharedApproval(concurrentRevoke.approvalId,concurrentRevoke.ownerUid),
      recoverExpiredTaskExecutions(pool),
    ]);
    const converge=await recoverExpiredTaskExecutions(pool);
    assert.ok(converge.invalidAdmittedCancelled <= 1);
    const concurrentExecution=await pool.query(
      'SELECT status FROM jerry_task_executions WHERE execution_id=$1',
      [concurrentRevoke.executionId],
    );
    assert.equal(concurrentExecution.rows[0].status,'cancelled');
    const concurrentTask=await new PostgresTaskRepository(pool).get(
      concurrentRevoke.taskId as UUID,concurrentRevoke.tenantId as UUID,
    );
    assert.equal(concurrentTask?.status,'rejected');
    const concurrentApproval=await pool.query(
      'SELECT status,consumed_at,reservation_id FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [concurrentRevoke.approvalId,concurrentRevoke.ownerUid],
    );
    assert.equal(concurrentApproval.rows[0].status,'rejected');
    assert.equal(concurrentApproval.rows[0].consumed_at,null);
    assert.equal(concurrentApproval.rows[0].reservation_id,null);

    const superseded=await admitAndClaim('superseded-owner-approval-scope');
    await pool.query(
      "UPDATE jerry_security_approvals SET scope_hash=$1 WHERE id=$2 AND owner_uid=$3",
      [ '0'.repeat(64),superseded.claim.approvalId,superseded.ownerUid ],
    );
    let supersededProviderCalls=0;
    const supersededOutcome=await runClaimedTaskExecution({
      pool,claim:superseded.claim,workerId:'fake-provider-worker-superseded-approval',
      providerName:'deterministic-test-provider',
      provider:{execute:async()=>{
        supersededProviderCalls += 1;
        return {externalReference:'must-not-run-for-superseded-approval'};
      }},
    });
    assert.equal(supersededProviderCalls,0,
      'A superseded approval scope hash must not authorize dispatch.');
    assert.equal(supersededOutcome.status,'cancelled');
    const supersededState=await pool.query(
      'SELECT consumed_at,reservation_id FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [superseded.claim.approvalId,superseded.ownerUid],
    );
    assert.equal(supersededState.rows[0].consumed_at,null);
    assert.equal(supersededState.rows[0].reservation_id,null);

    const changedScopeJson=await admitAndClaim('superseded-owner-approval-scope-json');
    await pool.query(
      "UPDATE jerry_security_approvals SET scope_json=scope_json || '{\"superseded\":true}'::jsonb WHERE id=$1 AND owner_uid=$2",
      [changedScopeJson.claim.approvalId,changedScopeJson.ownerUid],
    );
    let changedScopeProviderCalls=0;
    const changedScopeOutcome=await runClaimedTaskExecution({
      pool,claim:changedScopeJson.claim,workerId:'fake-provider-worker-superseded-scope-json',
      providerName:'deterministic-test-provider',
      provider:{execute:async()=>{
        changedScopeProviderCalls += 1;
        return {externalReference:'must-not-run-for-changed-scope-json'};
      }},
    });
    assert.equal(changedScopeProviderCalls,0,
      'A changed approval scope JSON must not authorize dispatch even if its stored digest is stale.');
    assert.equal(changedScopeOutcome.status,'cancelled');
    const changedScopeState=await pool.query(
      'SELECT consumed_at,reservation_id FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [changedScopeJson.claim.approvalId,changedScopeJson.ownerUid],
    );
    assert.equal(changedScopeState.rows[0].consumed_at,null);
    assert.equal(changedScopeState.rows[0].reservation_id,null);

    const expiredClaim=await admitAndClaim('recovery-expired-claim');
    await pool.query(
      "UPDATE jerry_task_executions SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE execution_id=$1",
      [expiredClaim.executionId],
    );
    const claimedRecovery=await recoverExpiredTaskExecutions(pool);
    assert.equal(claimedRecovery.cancelledBeforeDispatch,1);
    const expiredClaimRow=await pool.query(
      'SELECT status,lease_token_sha256,finished_at FROM jerry_task_executions WHERE execution_id=$1',
      [expiredClaim.executionId],
    );
    assert.equal(expiredClaimRow.rows[0].status,'cancelled');
    assert.equal(expiredClaimRow.rows[0].lease_token_sha256,null);
    assert.ok(expiredClaimRow.rows[0].finished_at);
    const expiredClaimTask=await pool.query('SELECT status,task_json FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2',
      [expiredClaim.taskId,expiredClaim.tenantId]);
    assert.equal(expiredClaimTask.rows[0].status,'waiting_for_approval');
    assert.equal(expiredClaimTask.rows[0].task_json.authorizationId,null,
      'An expired pre-start claim must return the task to approval without retaining stale authorization.');
    const releasedApproval=await pool.query(
      'SELECT reservation_id,consumed_at FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [expiredClaim.claim.approvalId,expiredClaim.ownerUid],
    );
    assert.equal(releasedApproval.rows[0].reservation_id,null,
      'A claim that never began must release its exact unconsumed owner approval reservation.');
    assert.equal(releasedApproval.rows[0].consumed_at,null,
      'A pre-start cancellation must not consume the owner approval.');
    const releaseAudit=await pool.query(
      `SELECT 1 FROM jerry_security_audit
       WHERE owner_uid=$1 AND event='approval.reservation_released'
         AND details->>'id'=$2 AND details->>'reservationId'=$3`,
      [expiredClaim.ownerUid,expiredClaim.claim.approvalId,expiredClaim.claim.approvalReservationId],
    );
    assert.equal(releaseAudit.rowCount,1,
      'The approval release audit event must commit with expired-claim cancellation.');

    const expiredBeforeDispatch=await admitAndClaim('recovery-executing-before-dispatch');
    assert.equal(await beginTaskExecution(pool,expiredBeforeDispatch.claim,{
      workerId:'fake-provider-worker-recovery-executing-before-dispatch',
      leaseToken:expiredBeforeDispatch.claim.leaseToken,
      fencingToken:expiredBeforeDispatch.claim.fencingToken,
    }),true);
    await pool.query(
      "UPDATE jerry_task_executions SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE execution_id=$1",
      [expiredBeforeDispatch.executionId],
    );
    assert.equal(await claimNextTaskExecution(pool,{workerId:'lease-recovery-trigger-before-dispatch'}),null,
      'The next worker poll must recover an expired pre-dispatch execution instead of replaying it.');
    const beforeDispatchRow=await pool.query(
      'SELECT status,finished_at FROM jerry_task_executions WHERE execution_id=$1',
      [expiredBeforeDispatch.executionId],
    );
    assert.equal(beforeDispatchRow.rows[0].status,'cancelled');
    assert.ok(beforeDispatchRow.rows[0].finished_at);
    const beforeDispatchTask=await pool.query('SELECT status FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2',
      [expiredBeforeDispatch.taskId,expiredBeforeDispatch.tenantId]);
    assert.equal(beforeDispatchTask.rows[0].status,'interrupted',
      'An executing task recovered before provider dispatch must be interrupted, not retried automatically.');
    const consumedApproval=await pool.query(
      'SELECT reservation_id,consumed_at FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [expiredBeforeDispatch.claim.approvalId,expiredBeforeDispatch.ownerUid],
    );
    assert.equal(consumedApproval.rows[0].reservation_id,null);
    assert.ok(consumedApproval.rows[0].consumed_at,
      'An approval consumed at execution start must remain consumed after pre-dispatch recovery.');
    const consumedReleaseAudit=await pool.query(
      `SELECT 1 FROM jerry_security_audit
       WHERE owner_uid=$1 AND event='approval.reservation_released'
         AND details->>'id'=$2`,
      [expiredBeforeDispatch.ownerUid,expiredBeforeDispatch.claim.approvalId],
    );
    assert.equal(consumedReleaseAudit.rowCount,0,
      'Recovery must never release an approval already consumed at execution start.');

    const expiredAfterDispatch=await admitAndClaim('recovery-executing-after-dispatch');
    assert.equal(await beginTaskExecution(pool,expiredAfterDispatch.claim,{
      workerId:'fake-provider-worker-recovery-executing-after-dispatch',
      leaseToken:expiredAfterDispatch.claim.leaseToken,
      fencingToken:expiredAfterDispatch.claim.fencingToken,
    }),true);
    await pool.query(
      `INSERT INTO jerry_task_execution_events
       (event_id,execution_id,tenant_id,attempt_number,fencing_token,event_type,
        worker_id,stop_epoch,details_json)
       VALUES($1,$2,$3,$4,$5,'provider_dispatch_started',$6,$7,'{"provider":"fake-crash-test"}'::jsonb)`,
      [
        randomUUID(),expiredAfterDispatch.executionId,expiredAfterDispatch.claim.tenantId,
        expiredAfterDispatch.claim.attemptNumber,expiredAfterDispatch.claim.fencingToken,
        'fake-provider-worker-recovery-after-dispatch',expiredAfterDispatch.claim.stopEpoch,
      ],
    );
    await pool.query(
      "UPDATE jerry_task_executions SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE execution_id=$1",
      [expiredAfterDispatch.executionId],
    );
    assert.equal(await claimNextTaskExecution(pool,{workerId:'lease-recovery-trigger-after-dispatch'}),null,
      'The next worker poll must quarantine an expired dispatched execution, never reclaim it.');
    const afterDispatchRow=await pool.query(
      'SELECT status,finished_at,lease_token_sha256 FROM jerry_task_executions WHERE execution_id=$1',
      [expiredAfterDispatch.executionId],
    );
    assert.equal(afterDispatchRow.rows[0].status,'reconciliation_required');
    assert.equal(afterDispatchRow.rows[0].finished_at,null);
    assert.equal(afterDispatchRow.rows[0].lease_token_sha256,null);
    const afterDispatchTask=await pool.query('SELECT status FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2',
      [expiredAfterDispatch.taskId,expiredAfterDispatch.tenantId]);
    assert.equal(afterDispatchTask.rows[0].status,'recovery_required',
      'An expired dispatched execution must quarantine the canonical task.');
    const recoveryEvents=await pool.query(
      'SELECT event_type,details_json FROM jerry_task_execution_events WHERE execution_id=$1 ORDER BY created_at,event_id',
      [expiredAfterDispatch.executionId],
    );
    assert.equal(recoveryEvents.rows.at(-1).event_type,'reconciliation_required');
    assert.equal(recoveryEvents.rows.at(-1).details_json.automaticRetry,false,
      'A worker crash after the provider boundary must never trigger an automatic retry.');

    const heartbeatLoss=await admitAndClaim('heartbeat-lease-loss');
    let heartbeatProviderCalls=0;
    const heartbeatOutcome=await runClaimedTaskExecution({
      pool,claim:heartbeatLoss.claim,
      workerId:'fake-provider-worker-heartbeat-lease-loss',
      providerName:'deterministic-test-provider',
      leaseDurationMs:1_000,
      provider:{
        execute:async request=>{
          heartbeatProviderCalls += 1;
          await pool.query(
            "UPDATE jerry_task_executions SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE execution_id=$1",
            [heartbeatLoss.executionId],
          );
          return new Promise<never>((_resolve,reject)=>{
            const abort=()=>reject(request.signal.reason instanceof Error
              ? request.signal.reason : new Error('Lease-loss cancellation reached provider adapter.'));
            if(request.signal.aborted) abort();
            else request.signal.addEventListener('abort',abort,{once:true});
          });
        },
      },
    });
    assert.equal(heartbeatProviderCalls,1);
    assert.equal(heartbeatOutcome.status,'reconciliation_required');
    const heartbeatRecovery=await recoverExpiredTaskExecutions(pool);
    assert.equal(heartbeatRecovery.reconciliationRequired,1);
    const heartbeatRow=await pool.query(
      'SELECT status,finished_at,lease_token_sha256 FROM jerry_task_executions WHERE execution_id=$1',
      [heartbeatLoss.executionId],
    );
    assert.equal(heartbeatRow.rows[0].status,'reconciliation_required');
    assert.equal(heartbeatRow.rows[0].finished_at,null);
    assert.equal(heartbeatRow.rows[0].lease_token_sha256,null);

    // A provider that ignores lease-loss cancellation must not pin the worker.
    // The expired lease is recovered by a later poll and the old worker cannot
    // write a terminal result using its stale lease/fencing credentials.
    const staleWorker=await admitAndClaim('noncooperative-provider-lease-loss');
    let staleProviderCalls=0;
    const staleWorkerOutcome=await runClaimedTaskExecution({
      pool,claim:staleWorker.claim,
      workerId:'fake-provider-worker-noncooperative-lease-loss',
      providerName:'deterministic-test-provider',
      leaseDurationMs:1_000,
      provider:{
        execute:async()=>{
          staleProviderCalls += 1;
          await pool.query(
            "UPDATE jerry_task_executions SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE execution_id=$1",
            [staleWorker.executionId],
          );
          return new Promise<never>(()=>{});
        },
      },
    });
    assert.equal(staleProviderCalls,1);
    assert.equal(staleWorkerOutcome.status,'reconciliation_required');
    const beforeRecovery=await pool.query(
      'SELECT status,lease_token_sha256 FROM jerry_task_executions WHERE execution_id=$1',
      [staleWorker.executionId],
    );
    assert.equal(beforeRecovery.rows[0].status,'executing',
      'A worker without a valid lease must not write an outcome.');
    assert.equal(beforeRecovery.rows[0].lease_token_sha256,staleWorker.claim.leaseToken
      ? createHash('sha256').update(staleWorker.claim.leaseToken).digest('hex') : null);
    const staleRecovery=await recoverExpiredTaskExecutions(pool);
    assert.equal(staleRecovery.reconciliationRequired,1);
    const afterRecovery=await pool.query(
      'SELECT status,finished_at,lease_token_sha256 FROM jerry_task_executions WHERE execution_id=$1',
      [staleWorker.executionId],
    );
    assert.equal(afterRecovery.rows[0].status,'reconciliation_required');
    assert.equal(afterRecovery.rows[0].finished_at,null);
    assert.equal(afterRecovery.rows[0].lease_token_sha256,null);
  } finally {
    await updateSharedExecutionControl({
      stopped:initialControl.stopped,actorUid:controlActorUid,
      reason:'Restore execution-control state after provider worker integration test',
    }).catch(() => undefined);
    await pool.end();
  }
});
