import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { getTaskTenantForOwner } from './taskTenant.ts';
import { PostgresTaskRepository } from './taskRepository.ts';
import { readSharedExecutionControl, updateSharedExecutionControl } from './executionControl.ts';
import { beginTaskExecution, claimNextTaskExecution, cleanupStaleAdmittedTaskExecutions, recoverExpiredTaskExecutions, renewTaskExecutionLease } from './taskExecutionWorker.ts';
import {
  ProviderConfirmedNotAcceptedError,
  runClaimedTaskExecution,
} from './taskExecutionProvider.ts';
import { buildTaskExecutionApprovalScope } from '../lib/taskExecutionApproval.ts';
import { createTaskExecutionApproval, decideSharedApproval } from './approvalStore.ts';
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
    kind: 'research', status: 'waiting_for_approval', priority: 3, assignedEngineId: null,
    assignedAgentId: null, dependencyTaskIds: [], idempotencyKey: `provider-task-${randomUUID()}`,
    attemptCount: 0, maxAttempts: 3, nextAttemptAt: null, startedAt: null, completedAt: null,
    checkpointRef: null, resultSummary: null, acceptanceCriteria: [],
    authorizationId: null, verificationId: null,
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

  async function admitAndClaim(label: string) {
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
    await new PostgresTaskRepository(pool).create(task);
    const pending = await createTaskExecutionApproval({
      action: 'high_impact_change',
      summary: `Fake-provider integration scenario: ${label}`,
      ownerUid,
      tenantId,
      taskId: task.id,
      scope,
    });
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
    const claim = await claimNextTaskExecution(pool,{workerId:`fake-provider-worker-${label}`});
    assert.ok(claim);
    assert.equal(claim.executionId,executionId);
    return { claim, executionId, ownerUid };
  }

  async function admitQueued(label: string) {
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
    await new PostgresTaskRepository(pool).create(task);
    const pending = await createTaskExecutionApproval({
      action: 'high_impact_change',
      summary: `Fake-provider integration scenario: ${label}`,
      ownerUid,
      tenantId,
      taskId: task.id,
      scope,
    });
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
    assert.equal(control.stopped, false, 'The shared emergency stop must be released for test admission.');
    const executionId = randomUUID();
    await pool.query(
      `INSERT INTO jerry_task_executions
       (execution_id,tenant_id,task_id,owner_user_id,owner_uid,idempotency_key,action,
        payload_sha256,payload_json,task_definition_sha256,approval_id,
        approval_reservation_id,approval_scope_sha256,status,max_attempts,stop_epoch)
       VALUES($1,$2,$3,$4,$5,$6,'high_impact_change',$7,$8::jsonb,$9,$10,$11,$12,'admitted',3,$13)`,
      [executionId,tenantId,task.id,owner.rows[0].owner_user_id,ownerUid,
       `provider-exec-${randomUUID()}`,String(scope.payloadSha256),JSON.stringify(payload),
       String(scope.taskDefinitionSha256),approved.id,reservationId,approved.scopeHash,control.epoch],
    );
    return { executionId, ownerUid };
  }


  try {
    // Work admitted before a stop is never claimable while stopped, and its old
    // epoch does not become valid again after the owner resumes execution.
    const queuedAtStop = await admitQueued('queued-during-stop');
    await updateSharedExecutionControl({
      stopped:true,actorUid:queuedAtStop.ownerUid,
      reason:'Integration test stop while work remains queued',
    });
    assert.equal(await claimNextTaskExecution(pool,{workerId:'worker-must-not-claim-during-stop'}),null,
      'A queued task must not be claimed while the shared emergency stop is active.');
    const stoppedQueueRow = await pool.query(
      'SELECT status,stop_epoch,failure_code,finished_at FROM jerry_task_executions WHERE execution_id=$1',
      [queuedAtStop.executionId],
    );
    assert.equal(stoppedQueueRow.rows[0].status,'cancelled',
      'Polling during stop must retire queued work admitted under the prior epoch.');
    assert.equal(stoppedQueueRow.rows[0].failure_code,'stale_stop_epoch_before_claim');
    assert.ok(stoppedQueueRow.rows[0].finished_at);
    const releasedWhileStopped=await pool.query(
      'SELECT reservation_id,reserved_at,consumed_at FROM jerry_security_approvals WHERE id=(SELECT approval_id FROM jerry_task_executions WHERE execution_id=$1)',
      [queuedAtStop.executionId],
    );
    assert.equal(releasedWhileStopped.rows[0].reservation_id,null,
      'Cleanup must release the exact unused approval reservation.');
    assert.equal(releasedWhileStopped.rows[0].reserved_at,null);
    assert.equal(releasedWhileStopped.rows[0].consumed_at,null,
      'Releasing an unused reservation must not consume the approval.');
    await updateSharedExecutionControl({
      stopped:false,actorUid:queuedAtStop.ownerUid,
      reason:'Integration test resume after queued-stop claim rejection',
    });
    assert.equal(await claimNextTaskExecution(pool,{workerId:'worker-must-not-reclaim-old-epoch'}),null,
      'An admitted execution from the prior stop epoch must not become claimable after resume.');
    const resumedQueueRow = await pool.query(
      'SELECT status,stop_epoch FROM jerry_task_executions WHERE execution_id=$1',
      [queuedAtStop.executionId],
    );
    assert.equal(resumedQueueRow.rows[0].status,'cancelled',
      'Resume must not revive a queued execution invalidated by the stop epoch change.');
    assert.ok(Number(resumedQueueRow.rows[0].stop_epoch) < (await readSharedExecutionControl(pool)).epoch,
      'The terminal row must retain its original stop epoch for auditability.');

    // Simulate a process crash after execution terminalization but before the
    // approval reservation CAS. The next cleanup poll must release the exact
    // still-attached reservation and append one audit event; duplicate polls
    // must be idempotent.
    const interruptedCleanup = await admitQueued('interrupted-stale-cleanup');
    await updateSharedExecutionControl({
      stopped:true,actorUid:interruptedCleanup.ownerUid,
      reason:'Integration test stale cleanup interruption',
    });
    const interruptedBefore = await pool.query(
      'SELECT approval_id,approval_reservation_id FROM jerry_task_executions WHERE execution_id=$1',
      [interruptedCleanup.executionId],
    );
    await pool.query(
      `UPDATE jerry_task_executions
       SET status='cancelled',failure_code='stale_stop_epoch_before_claim',
           finished_at=clock_timestamp(),updated_at=clock_timestamp()
       WHERE execution_id=$1 AND status='admitted'`,
      [interruptedCleanup.executionId],
    );
    const recoveredCleanup = await cleanupStaleAdmittedTaskExecutions(pool);
    assert.equal(recoveredCleanup.reservationsReleased,1,
      'A later poll must recover a reservation left attached by an interrupted cleanup.');
    const duplicateCleanup = await cleanupStaleAdmittedTaskExecutions(pool);
    assert.equal(duplicateCleanup.examined,0,
      'Cleanup must not keep rescanning terminal rows whose exact reservation is already released.');
    assert.equal(duplicateCleanup.reservationsReleased,0,
      'Repeated cleanup must not release or audit the same reservation twice.');
    const releasedAudit = await pool.query(
      `SELECT event,details FROM jerry_security_approval_audit
       WHERE owner_uid=$1 AND event='approval.reservation_released'
         AND details->>'id'=$2 AND details->>'reservationId'=$3`,
      [interruptedCleanup.ownerUid,interruptedBefore.rows[0].approval_id,
       interruptedBefore.rows[0].approval_reservation_id],
    );
    assert.equal(releasedAudit.rowCount,1,
      'Exactly one append-only audit event must describe the exact released reservation.');
    await updateSharedExecutionControl({
      stopped:false,actorUid:interruptedCleanup.ownerUid,
      reason:'Integration test resume after interrupted cleanup recovery',
    });

    // A mismatched reservation identifier must never be released, even when
    // the execution row is stale and terminal.
    const mismatchedCleanup = await admitQueued('mismatched-stale-cleanup');
    await updateSharedExecutionControl({
      stopped:true,actorUid:mismatchedCleanup.ownerUid,
      reason:'Integration test mismatched reservation protection',
    });
    const mismatchIds = await pool.query(
      'SELECT approval_id,approval_reservation_id FROM jerry_task_executions WHERE execution_id=$1',
      [mismatchedCleanup.executionId],
    );
    await pool.query(
      `UPDATE jerry_task_executions SET status='cancelled',
       failure_code='stale_stop_epoch_before_claim',finished_at=clock_timestamp()
       WHERE execution_id=$1`,
      [mismatchedCleanup.executionId],
    );
    await pool.query(
      'UPDATE jerry_security_approvals SET reservation_id=$1 WHERE id=$2 AND owner_uid=$3',
      [randomUUID(),mismatchIds.rows[0].approval_id,mismatchedCleanup.ownerUid],
    );
    const mismatchCleanup = await cleanupStaleAdmittedTaskExecutions(pool);
    assert.equal(mismatchCleanup.reservationsReleased,0,
      'Cleanup must not release a reservation whose identifier no longer matches.');
    const mismatchApproval = await pool.query(
      'SELECT reservation_id,consumed_at FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [mismatchIds.rows[0].approval_id,mismatchedCleanup.ownerUid],
    );
    assert.notEqual(mismatchApproval.rows[0].reservation_id,null);
    assert.equal(mismatchApproval.rows[0].consumed_at,null);
    await updateSharedExecutionControl({
      stopped:false,actorUid:mismatchedCleanup.ownerUid,
      reason:'Integration test resume after mismatch protection',
    });

    // A consumed approval must not prevent stale execution terminalization,
    // and cleanup must never clear or rewrite that consumed reservation.
    const consumedCleanup = await admitQueued('consumed-stale-cleanup');
    await updateSharedExecutionControl({
      stopped:true,actorUid:consumedCleanup.ownerUid,
      reason:'Integration test consumed approval remains untouched',
    });
    const consumedIds = await pool.query(
      'SELECT approval_id,approval_reservation_id FROM jerry_task_executions WHERE execution_id=$1',
      [consumedCleanup.executionId],
    );
    await pool.query(
      'UPDATE jerry_security_approvals SET consumed_at=now() WHERE id=$1 AND owner_uid=$2',
      [consumedIds.rows[0].approval_id,consumedCleanup.ownerUid],
    );
    const consumedResult = await cleanupStaleAdmittedTaskExecutions(pool);
    assert.equal(consumedResult.cancelled,1,
      'A stale execution must be terminalized even when its approval has since been consumed.');
    assert.equal(consumedResult.reservationsReleased,0,
      'A consumed approval reservation must never be released.');
    const consumedApproval = await pool.query(
      'SELECT reservation_id,consumed_at FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [consumedIds.rows[0].approval_id,consumedCleanup.ownerUid],
    );
    assert.equal(consumedApproval.rows[0].reservation_id,consumedIds.rows[0].approval_reservation_id);
    assert.ok(consumedApproval.rows[0].consumed_at);
    await updateSharedExecutionControl({
      stopped:false,actorUid:consumedCleanup.ownerUid,
      reason:'Integration test resume after consumed approval protection',
    });

    // A reservation now owned by a different identity is foreign to the
    // execution. Retire the stale execution but do not mutate that approval.
    const foreignCleanup = await admitQueued('foreign-owner-stale-cleanup');
    await updateSharedExecutionControl({
      stopped:true,actorUid:foreignCleanup.ownerUid,
      reason:'Integration test foreign approval owner protection',
    });
    const foreignIds = await pool.query(
      'SELECT approval_id,approval_reservation_id FROM jerry_task_executions WHERE execution_id=$1',
      [foreignCleanup.executionId],
    );
    const foreignOwnerUid = `foreign-owner-${randomUUID()}`;
    await pool.query(
      'UPDATE jerry_security_approvals SET owner_uid=$1 WHERE id=$2 AND owner_uid=$3',
      [foreignOwnerUid,foreignIds.rows[0].approval_id,foreignCleanup.ownerUid],
    );
    const foreignResult = await cleanupStaleAdmittedTaskExecutions(pool);
    assert.equal(foreignResult.cancelled,1);
    assert.equal(foreignResult.reservationsReleased,0);
    const foreignApproval = await pool.query(
      'SELECT owner_uid,reservation_id,consumed_at FROM jerry_security_approvals WHERE id=$1',
      [foreignIds.rows[0].approval_id],
    );
    assert.equal(foreignApproval.rows[0].owner_uid,foreignOwnerUid);
    assert.equal(foreignApproval.rows[0].reservation_id,foreignIds.rows[0].approval_reservation_id);
    assert.equal(foreignApproval.rows[0].consumed_at,null);
    await updateSharedExecutionControl({
      stopped:false,actorUid:foreignCleanup.ownerUid,
      reason:'Integration test resume after foreign approval protection',
    });

    // Two cleanup workers race over separate stale rows. SKIP LOCKED should
    // partition ownership; the aggregate must cancel and release each once.
    const concurrentA = await admitQueued('concurrent-stale-cleanup-a');
    const concurrentB = await admitQueued('concurrent-stale-cleanup-b');
    await updateSharedExecutionControl({
      stopped:true,actorUid:concurrentA.ownerUid,
      reason:'Integration test concurrent cleanup workers',
    });
    const concurrentResults = await Promise.all([
      cleanupStaleAdmittedTaskExecutions(pool,{limit:1}),
      cleanupStaleAdmittedTaskExecutions(pool,{limit:1}),
    ]);
    assert.equal(concurrentResults.reduce((sum,result)=>sum+result.cancelled,0),2,
      'Concurrent cleanup workers must each retire one distinct stale execution.');
    assert.equal(concurrentResults.reduce((sum,result)=>sum+result.reservationsReleased,0),2,
      'Concurrent cleanup workers must release the exact two reservations once each.');
    for (const entry of [concurrentA,concurrentB]) {
      const row = await pool.query(
        'SELECT status,failure_code FROM jerry_task_executions WHERE execution_id=$1',
        [entry.executionId],
      );
      assert.equal(row.rows[0].status,'cancelled');
      assert.equal(row.rows[0].failure_code,'stale_stop_epoch_before_claim');
      const approval = await pool.query(
        'SELECT reservation_id,consumed_at FROM jerry_security_approvals WHERE id=(SELECT approval_id FROM jerry_task_executions WHERE execution_id=$1)',
        [entry.executionId],
      );
      assert.equal(approval.rows[0].reservation_id,null);
      assert.equal(approval.rows[0].consumed_at,null);
      const audit = await pool.query(
        `SELECT count(*)::int AS count FROM jerry_security_approval_audit
         WHERE owner_uid=$1 AND event='approval.reservation_released'
           AND details->>'id'=$2
           AND details->>'reservationId'=(SELECT approval_reservation_id FROM jerry_task_executions WHERE execution_id=$3)`,
        [entry.ownerUid,(await pool.query(
          'SELECT approval_id FROM jerry_task_executions WHERE execution_id=$1',[entry.executionId],
        )).rows[0].approval_id,entry.executionId],
      );
      assert.equal(audit.rows[0].count,1,
        'Each concurrent cleanup must append exactly one audit event for its own reservation.');
    }
    await updateSharedExecutionControl({
      stopped:false,actorUid:concurrentA.ownerUid,
      reason:'Integration test resume after concurrent stale cleanup',
    });

    // A claim obtained before stop/resume cannot renew, begin, or dispatch under
    // the new epoch, even if its original lease has not expired.
    const staleClaim = await admitAndClaim('stale-claim-after-stop-resume');
    const staleWorkerId='fake-provider-worker-stale-claim-after-stop-resume';
    await updateSharedExecutionControl({
      stopped:true,actorUid:staleClaim.ownerUid,
      reason:'Integration test invalidate a previously issued worker claim',
    });
    await updateSharedExecutionControl({
      stopped:false,actorUid:staleClaim.ownerUid,
      reason:'Integration test resume with a newer execution epoch',
    });
    const staleRenewal = await renewTaskExecutionLease(pool,{
      executionId:staleClaim.executionId,
      workerId:staleWorkerId,
      leaseToken:staleClaim.claim.leaseToken,
      fencingToken:staleClaim.claim.fencingToken,
      stopEpoch:staleClaim.claim.stopEpoch,
    });
    assert.equal(staleRenewal,null,'A stale claim must not renew after stop/resume changes the epoch.');
    assert.equal(await beginTaskExecution(pool,staleClaim.claim,{
      workerId:staleWorkerId,
      leaseToken:staleClaim.claim.leaseToken,
      fencingToken:staleClaim.claim.fencingToken,
    }),false,'A stale claim must not consume approval or enter execution after resume.');
    let staleProviderCalls=0;
    const staleOutcome=await runClaimedTaskExecution({
      pool,claim:staleClaim.claim,workerId:staleWorkerId,
      providerName:'deterministic-test-provider',
      provider:{execute:async()=> {
        staleProviderCalls += 1;
        return {externalReference:'must-never-dispatch'};
      }},
    });
    assert.equal(staleProviderCalls,0,'A prior-epoch claim must never reach the provider.');
    assert.equal(staleOutcome.status,'cancelled');
    const staleClaimRow=await pool.query(
      'SELECT status,lease_token_sha256,finished_at FROM jerry_task_executions WHERE execution_id=$1',
      [staleClaim.executionId],
    );
    assert.equal(staleClaimRow.rows[0].status,'cancelled');
    assert.equal(staleClaimRow.rows[0].lease_token_sha256,null);
    assert.ok(staleClaimRow.rows[0].finished_at);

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
    const successRow=await pool.query(
      'SELECT status,external_reference,result_json,failure_code,stop_epoch,fencing_token,lease_expires_at,lease_token_sha256,updated_at FROM jerry_task_executions WHERE execution_id=$1',
      [success.executionId],
    );
    const successFenceCheck=await pool.query(
      `SELECT execution_id=$1 AS execution_matches,tenant_id=$2 AS tenant_matches,
              status='executing' AS status_matches,fencing_token=$3::bigint AS fence_matches,
              stop_epoch=$4::bigint AS epoch_matches,
              lease_token_sha256=$5 AS lease_token_matches,
              lease_expires_at>clock_timestamp() AS lease_live
       FROM jerry_task_executions WHERE execution_id=$1`,
      [success.claim.executionId,success.claim.tenantId,success.claim.fencingToken,
       success.claim.stopEpoch,createHash('sha256').update(success.claim.leaseToken).digest('hex')],
    );
    assert.deepEqual(successOutcome,{
      status:'succeeded',externalReference:`fake-receipt-${success.executionId}`,
    }, `Provider success was not durably committed. Ledger row: ${JSON.stringify(successRow.rows[0])}; fence check: ${JSON.stringify(successFenceCheck.rows[0])}`);
    assert.equal(successCalls,1,'The adapter must be invoked exactly once.');
    assert.equal(successRow.rows[0].status,'succeeded');
    assert.equal(successRow.rows[0].external_reference,`fake-receipt-${success.executionId}`);
    assert.equal(successRow.rows[0].result_json.accepted,true);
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

    // A stop cannot undo a provider action already accepted remotely. Preserve
    // a definitive receipt as factual history while still blocking all new work.
    const receiptAfterStop=await admitAndClaim('confirmed-receipt-after-stop');
    let receiptAfterStopCalls=0;
    const receiptAfterStopOutcome=await runClaimedTaskExecution({
      pool,claim:receiptAfterStop.claim,
      workerId:'fake-provider-worker-confirmed-receipt-after-stop',
      providerName:'deterministic-test-provider',
      provider:{
        execute:async()=>{
          receiptAfterStopCalls += 1;
          await updateSharedExecutionControl({
            stopped:true,actorUid:receiptAfterStop.ownerUid,
            reason:'Integration test stop after provider acceptance but before receipt persistence',
          });
          return {
            externalReference:`fake-receipt-after-stop-${receiptAfterStop.executionId}`,
            result:{accepted:true,completedBeforeStop:true},
          };
        },
      },
    });
    assert.equal(receiptAfterStopCalls,1,'The already-started provider call must not be replayed.');
    assert.deepEqual(receiptAfterStopOutcome,{
      status:'succeeded',
      externalReference:`fake-receipt-after-stop-${receiptAfterStop.executionId}`,
    });
    const receiptAfterStopRow=await pool.query(
      'SELECT status,external_reference,result_json FROM jerry_task_executions WHERE execution_id=$1',
      [receiptAfterStop.executionId],
    );
    assert.equal(receiptAfterStopRow.rows[0].status,'succeeded',
      'A definitive provider receipt must be recorded even if owner stop arrives while the response is returning.');
    assert.equal(receiptAfterStopRow.rows[0].external_reference,
      `fake-receipt-after-stop-${receiptAfterStop.executionId}`);
    assert.equal(receiptAfterStopRow.rows[0].result_json.completedBeforeStop,true);
    const receiptAfterStopEvents=await pool.query(
      'SELECT event_type FROM jerry_task_execution_events WHERE execution_id=$1 ORDER BY created_at,event_id',
      [receiptAfterStop.executionId],
    );
    assert.deepEqual(receiptAfterStopEvents.rows.map(row=>row.event_type),[
      'execution_started','provider_dispatch_started','execution_succeeded',
    ]);
    await updateSharedExecutionControl({
      stopped:false,actorUid:receiptAfterStop.ownerUid,
      reason:'Integration test owner resumed after definitive provider receipt was recorded',
    });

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
    const releasedApproval=await pool.query(
      'SELECT reservation_id FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [expiredClaim.claim.approvalId,expiredClaim.ownerUid],
    );
    assert.equal(releasedApproval.rows[0].reservation_id,null,
      'A claim that never began must release its exact unconsumed owner approval reservation.');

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
  } finally {
    await updateSharedExecutionControl({
      stopped:initialControl.stopped,actorUid:controlActorUid,
      reason:'Restore execution-control state after provider worker integration test',
    }).catch(() => undefined);
    await pool.end();
  }
});
