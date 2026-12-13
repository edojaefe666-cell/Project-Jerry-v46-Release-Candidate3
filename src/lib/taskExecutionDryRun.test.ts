import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTaskExecutionDryRun } from './taskExecutionDryRun';
import type { Task, UUID, ISODateTime } from './orchestration/model';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as UUID;
function task(n: number, overrides: Partial<Task> = {}): Task {
  const now = '2026-11-29T12:00:00.000Z' as ISODateTime;
  const owner = { kind: 'owner' as const, id: id(99) };
  return {
    id: id(n), entityType: 'task', schemaVersion: 1, createdAt: now, createdBy: owner,
    updatedAt: now, updatedBy: owner, version: 1, tenantId: id(50), businessId: null,
    correlationId: null, causationId: null, archivedAt: null, metadata: {}, goalId: null,
    milestoneId: null, parentTaskId: null, title: `Task ${n}`, description: 'Test task',
    kind: 'research', status: 'authorized', priority: 3, assignedEngineId: null,
    assignedAgentId: null, dependencyTaskIds: [], idempotencyKey: `task-${n}`,
    attemptCount: 0, maxAttempts: 1, nextAttemptAt: null, startedAt: null, completedAt: null,
    checkpointRef: null, resultSummary: null, acceptanceCriteria: [], authorizationId: id(80),
    verificationId: null, resourceBudget: { maxUsdMinor: null, maxDurationSeconds: 60, maxAttempts: 1, allowedScopes: [] },
    failure: null, ...overrides,
  };
}
const context = { tenantId: id(50), emergencyStopActive: false, stopEpoch: 1, generatedAt: '2026-11-29T12:00:00.000Z' };

test('dry run previews only already-authorized low-impact tasks with verified dependencies', () => {
  const prerequisite = task(1, { status: 'completed', verificationId: id(70) });
  const ready = task(2, { dependencyTaskIds: [prerequisite.id] });
  const result = buildTaskExecutionDryRun({ ...context, tasks: [ready, prerequisite] });
  assert.equal(result.mode, 'dry_run');
  assert.equal(result.dispatchPerformed, false);
  assert.equal(result.externalActionsPerformed, false);
  assert.equal(result.summary.readyForOwnerReview, 1);
  assert.equal(result.items.find(x => x.taskId === ready.id)?.decision, 'ready_for_owner_review');
});

test('dry run blocks unverified dependencies, high-impact work and emergency stop', () => {
  const dependency = task(1, { status: 'completed', verificationId: null });
  const waiting = task(2, { dependencyTaskIds: [dependency.id] });
  const financial = task(3, { kind: 'financial' });
  const stopped = buildTaskExecutionDryRun({ ...context, emergencyStopActive: true, tasks: [waiting, dependency, financial] });
  assert.equal(stopped.summary.readyForOwnerReview, 0);
  assert.ok(stopped.items.find(x => x.taskId === waiting.id)?.blockers.includes(`dependency_not_completed_and_verified:${dependency.id}`));
  assert.ok(stopped.items.find(x => x.taskId === financial.id)?.blockers.includes('task_scoped_owner_approval_and_capability_adapter_required'));
  assert.ok(stopped.items.every(x => x.decision !== 'ready_for_owner_review' || x.blockers.length === 0));
});

test('planned and waiting-for-approval work never becomes dispatch-ready', () => {
  const planned = task(1, { status: 'planned' });
  const waiting = task(2, { status: 'waiting_for_approval', kind: 'external_communication' });
  const result = buildTaskExecutionDryRun({ ...context, tasks: [planned, waiting] });
  assert.equal(result.summary.notAuthorized, 1);
  assert.equal(result.summary.blocked, 1);
  assert.equal(result.items.find(x => x.taskId === planned.id)?.decision, 'not_authorized');
});

test('dry run rejects cross-tenant and duplicate task identities', () => {
  assert.throws(() => buildTaskExecutionDryRun({ ...context, tasks: [task(1, { tenantId: id(51) })] }), /Cross-tenant/);
  assert.throws(() => buildTaskExecutionDryRun({ ...context, tasks: [task(1), task(1)] }), /Duplicate task identity/);
});

test('dry run is deterministic and has no execution side effects', () => {
  const tasks = [task(2), task(1)];
  const a = buildTaskExecutionDryRun({ ...context, tasks });
  const b = buildTaskExecutionDryRun({ ...context, tasks: [...tasks].reverse() });
  assert.equal(a.dryRunId, b.dryRunId);
  assert.deepEqual(a.items.map(x => x.taskId), b.items.map(x => x.taskId));
  assert.equal(a.dispatchPerformed, false);
});

test('emergency stop blocks an otherwise-ready task in every dry-run', () => {
  const candidate = task(4);
  const result = buildTaskExecutionDryRun({ ...context, emergencyStopActive: true, tasks: [candidate] });
  assert.equal(result.summary.readyForOwnerReview, 0);
  assert.equal(result.items[0].decision, 'blocked');
  assert.ok(result.items[0].blockers.includes('emergency_stop_active'));
});

test('authorized status without a durable authorization reference is blocked', () => {
  const taskWithoutAuthorization = task(5, { authorizationId: null });
  const result = buildTaskExecutionDryRun({ ...context, tasks: [taskWithoutAuthorization] });
  assert.equal(result.summary.readyForOwnerReview, 0);
  assert.equal(result.items[0].decision, 'blocked');
  assert.ok(result.items[0].blockers.includes('authorization_record_missing'));
});

test('dry-run identity changes when dependency graph changes', () => {
  const prerequisite = task(6, { status: 'completed', verificationId: id(71) });
  const first = task(7, { dependencyTaskIds: [prerequisite.id] });
  const second = task(7, { dependencyTaskIds: [] });
  const a = buildTaskExecutionDryRun({ ...context, tasks: [first, prerequisite] });
  const b = buildTaskExecutionDryRun({ ...context, tasks: [second, prerequisite] });
  assert.notEqual(a.dryRunId, b.dryRunId);
});
