import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { PostgresTaskRepository } from './taskRepository.ts';
import { getTaskTenantForOwner } from './taskTenant.ts';
import { OrchestratorService } from '../lib/orchestration/orchestrator.ts';
import type { ISODateTime, Task, UUID } from '../lib/orchestration/model.ts';

const enabled = process.env.JERRY_TASK_TEST_DATABASE === '1';
const disposable = /test|tenant/i.test(process.env.SQL_DB_NAME ?? '');

function makeTask(tenantId: UUID, idempotencyKey: string): Task {
  const id = randomUUID() as UUID;
  const actor = { kind: 'owner' as const, id: randomUUID() as UUID };
  const now = new Date().toISOString() as ISODateTime;
  return {
    id, entityType: 'task', schemaVersion: 1,
    createdAt: now, createdBy: actor, updatedAt: now, updatedBy: actor,
    version: 1, tenantId, businessId: null, correlationId: randomUUID() as UUID,
    causationId: null, archivedAt: null, metadata: {},
    goalId: null, milestoneId: null, parentTaskId: null,
    title: 'Durable task repository integration', description: 'Verify persistence and tenant isolation',
    kind: 'research', status: 'authorized', priority: 3, assignedEngineId: null,
    assignedAgentId: null, dependencyTaskIds: [], idempotencyKey, attemptCount: 0,
    maxAttempts: 3, nextAttemptAt: null, startedAt: null, completedAt: null,
    checkpointRef: null, resultSummary: null, acceptanceCriteria: [],
    authorizationId: randomUUID() as UUID, verificationId: null,
    resourceBudget: { maxUsdMinor: null, maxDurationSeconds: 60, maxAttempts: 3, allowedScopes: [] },
    failure: null,
  };
}

test('PostgreSQL task repository persists tenant-bound tasks and atomically audits optimistic transitions', {
  skip: !enabled
    ? 'Set JERRY_TASK_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Task repository integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_DB_NAME);
  const pool = createPool();
  const repository = new PostgresTaskRepository(pool);
  const { readSharedExecutionControl, updateSharedExecutionControl } = await import('./executionControl.ts');
  const previousControl = await readSharedExecutionControl();
  const controlActor = 'task-repository-integration';
  const tenantId = randomUUID() as UUID;
  const ownerUid = `task-tenant-integration-${randomUUID()}`;
  const ownerEmail = `${ownerUid}@example.invalid`;
  const resolvedTenant = await getTaskTenantForOwner(ownerUid, ownerEmail);
  assert.match(resolvedTenant, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.equal(await getTaskTenantForOwner(ownerUid, ownerEmail), resolvedTenant,
    'The same authenticated owner must resolve to the same persistent tenant.');
  const otherTenantId = randomUUID() as UUID;
  const task = makeTask(tenantId, `task-${randomUUID()}`);
  try {
    await updateSharedExecutionControl({ stopped: true, actorUid: controlActor, reason: 'task repository emergency stop gate' });
    const created = await repository.create(task);
    assert.equal(created.id, task.id);
    assert.deepEqual(await repository.create(task), created,
      'An exact idempotent retry must return the original persisted task.');
    const regeneratedRetryAt = new Date().toISOString() as ISODateTime;
    const regeneratedRetry: Task = {
      ...task,
      id: randomUUID() as UUID,
      createdAt: regeneratedRetryAt,
      updatedAt: regeneratedRetryAt,
      createdBy: { kind: 'owner', id: randomUUID() as UUID },
      updatedBy: { kind: 'owner', id: randomUUID() as UUID },
      correlationId: randomUUID() as UUID,
    };
    assert.deepEqual(await repository.create(regeneratedRetry), created,
      'A retry rebuilt after a lost response must return the original task despite new generated IDs and timestamps.');

    const conflict = { ...task, title: 'Different payload with same key' };
    await assert.rejects(repository.create(conflict), /idempotency key was reused/i);

    assert.deepEqual(await repository.get(task.id, tenantId), created);
    assert.equal(await repository.get(task.id, otherTenantId), null,
      'A different tenant must not be able to read the task by guessing its UUID.');

    const service = new OrchestratorService(repository);
    await assert.rejects(
      service.transition(task.id, 'queued', {
        tenantId, actorId: randomUUID(), actorKind: 'owner',
        authorizationValid: true, dependenciesSatisfied: true,
      }),
      /emergency stop is engaged/i,
      'Queue admission must fail while the shared owner emergency stop is engaged.',
    );
    assert.equal((await repository.get(task.id, tenantId))?.status, 'authorized');
    await updateSharedExecutionControl({ stopped: false, actorUid: controlActor, reason: 'task repository integration enabled' });
    const transitioned = await service.transition(task.id, 'queued', {
      tenantId, actorId: randomUUID(), actorKind: 'owner',
      authorizationValid: true, dependenciesSatisfied: true,
    });
    assert.equal(transitioned.from, 'authorized');
    assert.equal(transitioned.to, 'queued');
    assert.equal(transitioned.taskVersion, 2);
    const persisted = await repository.get(task.id, tenantId);
    assert.equal(persisted?.status, 'queued');
    assert.equal(persisted?.version, 2);

    const stale = { ...persisted!, status: 'blocked' as const, version: 2 };
    assert.equal(await repository.commitTransition(stale, 1, {
      taskId: task.id, actorId: 'stale-worker', action: 'task.transition',
      from: 'authorized', to: 'blocked', at: new Date().toISOString(),
    }), false, 'A stale worker must not overwrite a newer task version.');

    const audit = await pool.query(
      'SELECT task_version,from_status,to_status FROM jerry_task_transition_audit WHERE tenant_id=$1 AND task_id=$2 ORDER BY task_version',
      [tenantId, task.id],
    );
    assert.deepEqual(audit.rows, [
      { task_version: 1, from_status: '__created__', to_status: 'authorized' },
      { task_version: 2, from_status: 'authorized', to_status: 'queued' },
    ]);
    await assert.rejects(
      pool.query('UPDATE jerry_task_transition_audit SET reason=$1 WHERE tenant_id=$2 AND task_id=$3', ['tamper', tenantId, task.id]),
      /append-only/i,
    );

    const prerequisite = makeTask(tenantId, `prerequisite-${randomUUID()}`);
    const foreignTask = makeTask(otherTenantId, `foreign-${randomUUID()}`);
    await repository.create(prerequisite);
    await repository.create(foreignTask);

    await assert.rejects(
      repository.setDependencies(task.id, tenantId, [foreignTask.id], persisted!.version, tenantId),
      (error: unknown) => error instanceof Error && 'code' in error && error.code === 'DEPENDENCY_NOT_FOUND',
      'A task in another tenant must not be linkable as a prerequisite.',
    );
    const linked = await repository.setDependencies(
      task.id, tenantId, [prerequisite.id], persisted!.version, tenantId,
    );
    assert.deepEqual(linked.dependencyTaskIds, [prerequisite.id]);
    assert.equal(linked.version, persisted!.version + 1);
    assert.deepEqual((await repository.get(task.id, tenantId))?.dependencyTaskIds, [prerequisite.id]);

    await assert.rejects(
      repository.setDependencies(prerequisite.id, tenantId, [task.id], prerequisite.version, tenantId),
      (error: unknown) => error instanceof Error && 'code' in error && error.code === 'DEPENDENCY_CYCLE',
      'A reverse edge must be rejected because it would create a cycle.',
    );
    await assert.rejects(
      repository.setDependencies(task.id, tenantId, [], persisted!.version, tenantId),
      (error: unknown) => error instanceof Error && 'code' in error && error.code === 'CONCURRENT_MODIFICATION',
      'An outdated task version must not overwrite newer prerequisite links.',
    );
    assert.deepEqual((await repository.get(task.id, tenantId))?.dependencyTaskIds, [prerequisite.id],
      'Rejected cycle and stale updates must leave the persisted graph unchanged.');
  } finally {
    await updateSharedExecutionControl({
      stopped: previousControl.stopped,
      actorUid: previousControl.updatedBy,
      reason: previousControl.reason,
    });
    // The audit table is intentionally append-only; this disposable CI database is discarded after the run.
    await pool.end();
  }
});
