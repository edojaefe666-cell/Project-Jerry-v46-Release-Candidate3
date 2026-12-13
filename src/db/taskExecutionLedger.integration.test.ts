import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { getTaskTenantForOwner } from './taskTenant.ts';
import { PostgresTaskRepository } from './taskRepository.ts';
import { readSharedExecutionControl } from './executionControl.ts';
import { beginTaskExecution, claimNextTaskExecution, renewTaskExecutionLease } from './taskExecutionWorker.ts';
import { buildTaskExecutionApprovalScope } from '../lib/taskExecutionApproval.ts';
import { createSharedApproval, decideSharedApproval } from './approvalStore.ts';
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
    title: 'Execution ledger schema test', description: 'Validate durable owner-bound execution records',
    kind: 'research', status: 'queued', priority: 3, assignedEngineId: null,
    assignedAgentId: null, dependencyTaskIds: [], idempotencyKey: `exec-task-${randomUUID()}`,
    attemptCount: 0, maxAttempts: 3, nextAttemptAt: null, startedAt: null, completedAt: null,
    checkpointRef: null, resultSummary: null, acceptanceCriteria: [],
    authorizationId: randomUUID() as UUID, verificationId: null,
    resourceBudget: { maxUsdMinor: null, maxDurationSeconds: 60, maxAttempts: 3, allowedScopes: [] },
    failure: null,
  };
}

test('PostgreSQL task execution ledger binds immutable owner/task/action scope and append-only attempts', {
  skip: !enabled
    ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Execution ledger integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_DB_NAME);
  const pool = createPool();
  try {
    const ownerUid = `task-execution-ledger-${randomUUID()}`;
    const tenantId = await getTaskTenantForOwner(ownerUid, `${ownerUid}@example.invalid`);
    const owner = await pool.query('SELECT owner_user_id FROM jerry_owner_tenants WHERE tenant_id=$1', [tenantId]);
    assert.equal(owner.rowCount, 1);
    const task = makeTask(tenantId as UUID);
    const control = await readSharedExecutionControl();
    const payload = { kind: 'integration_test', target: task.id };
    const approvalScope = buildTaskExecutionApprovalScope({
      task, ownerUid, action: 'high_impact_change', payload,
    });
    const pendingApproval = await createSharedApproval({
      action: 'high_impact_change',
      summary: 'Integration-only task execution scope test',
      ownerUid,
      scope: approvalScope,
    });
    task.authorizationId = pendingApproval.id as UUID;
    task.status = 'waiting_for_approval';
    await new PostgresTaskRepository(pool).create(task);
    const approvedApproval = await decideSharedApproval(pendingApproval.id, 'approved', ownerUid);
    assert.ok(approvedApproval, 'The test approval must be explicitly owner-approved.');
    const executionId = randomUUID();
    const reservationId = randomUUID();
    const payloadSha256 = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    await pool.query(
      'UPDATE jerry_security_approvals SET reservation_id=$1,reserved_at=now() WHERE id=$2 AND owner_uid=$3 AND status=$4',
      [reservationId, approvedApproval.id, ownerUid, 'approved'],
    );
    const insert = await pool.query(
      `INSERT INTO jerry_task_executions
       (execution_id,tenant_id,task_id,owner_user_id,owner_uid,idempotency_key,action,payload_sha256,payload_json,
        task_definition_sha256,approval_id,approval_reservation_id,approval_scope_sha256,status,max_attempts,stop_epoch)
       VALUES($1,$2,$3,$4,$5,$6,'high_impact_change',$7,$8::jsonb,$9,$10,$11,$12,'admitted',3,$13)
       RETURNING status,fencing_token,attempt_count`,
      [executionId, tenantId, task.id, owner.rows[0].owner_user_id, ownerUid,
        `exec-${randomUUID()}`, payloadSha256, JSON.stringify(payload), String(approvalScope.taskDefinitionSha256),
        approvedApproval.id, reservationId, approvedApproval.scopeHash, control.epoch],
    );
    assert.deepEqual(insert.rows[0], { status: 'admitted', fencing_token: '0', attempt_count: 0 });

    await assert.rejects(
      pool.query('UPDATE jerry_task_executions SET payload_sha256=$1 WHERE execution_id=$2', ['c'.repeat(64), executionId]),
      /authorization scope is immutable/i,
    );
    await assert.rejects(
      pool.query('UPDATE jerry_task_executions SET approval_reservation_id=$1 WHERE execution_id=$2', [randomUUID(), executionId]),
      /authorization scope is immutable/i,
    );
    await assert.rejects(
      pool.query('UPDATE jerry_task_executions SET payload_json=$1::jsonb WHERE execution_id=$2', [JSON.stringify({ kind: 'tampered' }), executionId]),
      /payload is immutable/i,
    );

    let attemptId: string;
    if (!control.stopped) {
      assert.equal(await claimNextTaskExecution(pool, {
        workerId: 'integration-worker', allowedActions: [],
      }), null, 'An empty provider action allowlist must not claim admitted work.');
      assert.equal(await claimNextTaskExecution(pool, {
        workerId: 'integration-worker', allowedActions: ['unregistered_test_action'],
      }), null, 'A task without a registered provider action must remain admitted and unclaimed.');
      const stillAdmitted = await pool.query(
        'SELECT status,attempt_count FROM jerry_task_executions WHERE execution_id=$1',
        [executionId],
      );
      assert.equal(stillAdmitted.rows[0].status, 'admitted');
      assert.equal(stillAdmitted.rows[0].attempt_count, 0);
      const claimed = await claimNextTaskExecution(pool, { workerId: 'integration-worker' });
      assert.ok(claimed, 'A running execution latch should permit an admitted execution claim.');
      assert.equal(claimed.executionId, executionId);
      assert.equal(claimed.attemptNumber, 1);
      assert.equal(claimed.stopEpoch, control.epoch);
      const persistedLease = await pool.query(
        'SELECT lease_token_sha256,status,fencing_token FROM jerry_task_executions WHERE execution_id=$1',
        [executionId],
      );
      assert.equal(persistedLease.rows[0].lease_token_sha256,
        createHash('sha256').update(claimed.leaseToken).digest('hex'));
      assert.equal(persistedLease.rows[0].status, 'claimed');
      assert.equal(String(persistedLease.rows[0].fencing_token), claimed.fencingToken);
      const attempt = await pool.query(
        'SELECT attempt_id FROM jerry_task_execution_attempts WHERE execution_id=$1 AND attempt_number=1',
        [executionId],
      );
      attemptId = attempt.rows[0].attempt_id;

      const renewedExpiry = await renewTaskExecutionLease(pool, {
        executionId, workerId: 'integration-worker', leaseToken: claimed.leaseToken,
        fencingToken: claimed.fencingToken, stopEpoch: claimed.stopEpoch,
        leaseDurationMs: 15_000,
      });
      assert.ok(renewedExpiry, 'The current worker must renew its live lease.');
      assert.ok(Date.parse(renewedExpiry) > Date.now());

      assert.equal(await beginTaskExecution(pool, claimed, {
        workerId: 'integration-worker', leaseToken: claimed.leaseToken,
        fencingToken: claimed.fencingToken,
      }), true, 'A valid, exactly approved claim must atomically enter executing.');
      const startedState = await pool.query(
        `SELECT execution.status,approval.consumed_at,approval.reservation_id
         FROM jerry_task_executions execution
         JOIN jerry_security_approvals approval ON approval.id=execution.approval_id
         WHERE execution.execution_id=$1`,
        [executionId],
      );
      assert.equal(startedState.rows[0].status, 'executing');
      assert.ok(startedState.rows[0].consumed_at, 'Starting execution consumes the single-use owner approval.');
      assert.equal(startedState.rows[0].reservation_id, null);
      const startEvent = await pool.query(
        `SELECT event_type FROM jerry_task_execution_events
         WHERE execution_id=$1 AND event_type='execution_started'`,
        [executionId],
      );
      assert.equal(startEvent.rowCount, 1);
      await assert.rejects(
        pool.query('UPDATE jerry_task_execution_events SET event_type=$1 WHERE execution_id=$2', ['execution_failed', executionId]),
        /append-only/i,
      );

      assert.equal(await renewTaskExecutionLease(pool, {
        executionId, workerId: 'integration-worker', leaseToken: 'incorrect-token',
        fencingToken: claimed.fencingToken, stopEpoch: claimed.stopEpoch,
      }), null, 'A wrong lease token must not renew the claim.');

      assert.equal(await renewTaskExecutionLease(pool, {
        executionId, workerId: 'different-worker', leaseToken: claimed.leaseToken,
        fencingToken: claimed.fencingToken, stopEpoch: claimed.stopEpoch,
      }), null, 'A different worker identity must not renew the claim.');
      assert.equal(await renewTaskExecutionLease(pool, {
        executionId, workerId: 'integration-worker', leaseToken: claimed.leaseToken,
        fencingToken: String(BigInt(claimed.fencingToken) + 1n), stopEpoch: claimed.stopEpoch,
      }), null, 'A stale fencing token must not renew the claim.');
      assert.equal(await renewTaskExecutionLease(pool, {
        executionId, workerId: 'integration-worker', leaseToken: claimed.leaseToken,
        fencingToken: claimed.fencingToken, stopEpoch: claimed.stopEpoch + 1,
      }), null, 'A changed emergency-stop epoch must not renew the claim.');


      await pool.query(
        'UPDATE jerry_task_executions SET lease_expires_at=clock_timestamp()-interval \'1 second\' WHERE execution_id=$1',
        [executionId],
      );
      assert.equal(await renewTaskExecutionLease(pool, {
        executionId, workerId: 'integration-worker', leaseToken: claimed.leaseToken,
        fencingToken: claimed.fencingToken, stopEpoch: claimed.stopEpoch,
      }), null, 'An expired lease must never be revived.');

    } else {
      assert.equal(await claimNextTaskExecution(pool, { workerId: 'integration-worker' }), null,
        'A stopped execution latch must not admit worker claims.');
      attemptId = randomUUID();
      await pool.query(
        `INSERT INTO jerry_task_execution_attempts
         (attempt_id,execution_id,tenant_id,attempt_number,fencing_token,status,worker_id,stop_epoch,started_at)
         VALUES($1,$2,$3,1,1,'claimed','integration-worker',$4,now())`,
        [attemptId, executionId, tenantId, control.epoch],
      );
    }
    await assert.rejects(
      pool.query('UPDATE jerry_task_execution_attempts SET status=$1 WHERE attempt_id=$2', ['failed', attemptId]),
      /append-only/i,
    );
    await assert.rejects(
      pool.query('DELETE FROM jerry_task_execution_attempts WHERE attempt_id=$1', [attemptId]),
      /append-only/i,
    );

    const secondPending = await createSharedApproval({
      action: 'high_impact_change',
      summary: 'Second integration-only task execution scope test',
      ownerUid,
      scope: { kind: 'jerry_task_execution_test', taskId: task.id, duplicate: true },
    });
    const secondApproval = await decideSharedApproval(secondPending.id, 'approved', ownerUid);
    assert.ok(secondApproval);
    const secondReservationId = randomUUID();
    await pool.query(
      'UPDATE jerry_security_approvals SET reservation_id=$1,reserved_at=now() WHERE id=$2 AND owner_uid=$3 AND status=$4',
      [secondReservationId, secondApproval.id, ownerUid, 'approved'],
    );
    const duplicate = await pool.query(
      `INSERT INTO jerry_task_executions
       (execution_id,tenant_id,task_id,owner_user_id,owner_uid,idempotency_key,action,payload_sha256,payload_json,
        task_definition_sha256,approval_id,approval_reservation_id,approval_scope_sha256,status,max_attempts,stop_epoch)
       VALUES($1,$2,$3,$4,$5,$6,'high_impact_change',$7,$8::jsonb,$9,$10,$11,$12,'admitted',3,$13)
       ON CONFLICT(tenant_id,idempotency_key) DO NOTHING RETURNING execution_id`,
      [randomUUID(), tenantId, task.id, owner.rows[0].owner_user_id, ownerUid,
        (await pool.query('SELECT idempotency_key FROM jerry_task_executions WHERE execution_id=$1', [executionId])).rows[0].idempotency_key,
        payloadSha256, JSON.stringify(payload), 'b'.repeat(64), secondApproval.id, secondReservationId, secondApproval.scopeHash, control.epoch],
    );
    assert.equal(duplicate.rowCount, 0, 'Execution idempotency key must be unique within a tenant.');
  } finally {
    await pool.end();
  }
});
