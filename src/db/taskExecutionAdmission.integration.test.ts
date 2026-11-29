import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { getTaskTenantForOwner } from './taskTenant.ts';
import { PostgresTaskRepository } from './taskRepository.ts';
import { createTaskExecutionApproval, decideSharedApproval } from './approvalStore.ts';
import { admitTaskExecution } from './taskExecutionAdmission.ts';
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
    resourceBudget: { maxUsdMinor: 5000, maxDurationSeconds: 60, maxAttempts: 2, allowedScopes: ['purchase.submit'] },
    failure: null,
  };
}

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
