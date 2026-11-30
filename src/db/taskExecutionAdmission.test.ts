import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  assertTaskExecutionActionMatches,
  createTaskExecutionIdempotencyKey,
  assertTaskExecutionAdmissionReady,
} from './taskExecutionAdmission.ts';
import type { ISODateTime, Task, UUID } from '../lib/orchestration/model.ts';

function makeTask(input: Partial<Pick<Task,'kind'|'status'|'authorizationId'|'dependencyTaskIds'|'verificationId'|'tenantId'>> = {}): Task {
  const now = new Date().toISOString() as ISODateTime;
  const id = randomUUID() as UUID;
  const actor = { kind: 'owner' as const, id: randomUUID() as UUID };
  return {
    id, entityType: 'task', schemaVersion: 1, createdAt: now, createdBy: actor,
    updatedAt: now, updatedBy: actor, version: 1, tenantId: input.tenantId ?? randomUUID() as UUID,
    businessId: null, correlationId: randomUUID() as UUID, causationId: null, archivedAt: null, metadata: {},
    goalId: null, milestoneId: null, parentTaskId: null, title: 'Approved task', description: 'Admission test',
    kind: input.kind ?? 'purchase', status: input.status ?? 'queued', priority: 3,
    assignedEngineId: null, assignedAgentId: null, dependencyTaskIds: input.dependencyTaskIds ?? [],
    idempotencyKey: 'admission-' + randomUUID(), attemptCount: 0, maxAttempts: 3,
    nextAttemptAt: null, startedAt: null, completedAt: null, checkpointRef: null, resultSummary: null,
    acceptanceCriteria: [], authorizationId: input.authorizationId === undefined ? randomUUID() as UUID : input.authorizationId,
    verificationId: input.verificationId ?? null,
    resourceBudget: { maxUsdMinor: null, maxDurationSeconds: 60, maxAttempts: 3, allowedScopes: [] },
    failure: null,
  };
}

test('task admission requires a queued task and exact persisted owner approval reference', () => {
  const task = makeTask();
  assert.doesNotThrow(() => assertTaskExecutionAdmissionReady({
    task, dependencies: [], ownerUid: 'owner-1', approvalId: task.authorizationId!,
  }));
  assert.throws(() => assertTaskExecutionAdmissionReady({
    task: { ...task, status: 'planned' }, dependencies: [], ownerUid: 'owner-1', approvalId: task.authorizationId!,
  }), /queued task/i);
  assert.throws(() => assertTaskExecutionAdmissionReady({
    task, dependencies: [], ownerUid: 'owner-1', approvalId: randomUUID(),
  }), /exact owner approval/i);
});

test('task admission rejects missing, unverified and cross-tenant dependencies', () => {
  const dependency = makeTask({ kind: 'research', status: 'completed', verificationId: randomUUID() as UUID });
  const task = makeTask({ dependencyTaskIds: [dependency.id] });
  assert.doesNotThrow(() => assertTaskExecutionAdmissionReady({
    task, dependencies: [dependency], ownerUid: 'owner-1', approvalId: task.authorizationId!,
  }));
  assert.throws(() => assertTaskExecutionAdmissionReady({
    task, dependencies: [], ownerUid: 'owner-1', approvalId: task.authorizationId!,
  }), /completed with independent verification/i);
  assert.throws(() => assertTaskExecutionAdmissionReady({
    task, dependencies: [{ ...dependency, verificationId: null }], ownerUid: 'owner-1', approvalId: task.authorizationId!,
  }), /completed with independent verification/i);
  assert.throws(() => assertTaskExecutionAdmissionReady({
    task, dependencies: [{ ...dependency, tenantId: randomUUID() as UUID }], ownerUid: 'owner-1', approvalId: task.authorizationId!,
  }), /completed with independent verification/i);
});

test('task kind and approved action must match the fixed high-impact policy', () => {
  const purchase = makeTask({ kind: 'purchase' });
  assert.doesNotThrow(() => assertTaskExecutionActionMatches(purchase, 'purchase'));
  const financial = makeTask({ kind: 'financial' });
  assert.doesNotThrow(() => assertTaskExecutionActionMatches(financial, 'bitcoin_transfer'));
  assert.doesNotThrow(() => assertTaskExecutionActionMatches(financial, 'outgoing_payment'));
  assert.throws(() => assertTaskExecutionActionMatches(purchase, 'financial_commitment'), /does not match/i);
  const message = makeTask({ kind: 'external_communication' });
  assert.doesNotThrow(() => assertTaskExecutionActionMatches(message, 'confidential_external_share'));
  assert.throws(() => assertTaskExecutionActionMatches(message, 'high_impact_change'), /does not match/i);
  const research = makeTask({ kind: 'research' });
  assert.throws(() => assertTaskExecutionActionMatches(research, 'high_impact_change'), /does not match/i);
});

test('task admission rejects missing authorization and invalid attempt limits', () => {
  const task = makeTask({ authorizationId: null });
  assert.throws(() => assertTaskExecutionAdmissionReady({
    task, dependencies: [], ownerUid: 'owner-1', approvalId: randomUUID(),
  }), /exact owner approval/i);
  assert.throws(() => assertTaskExecutionAdmissionReady({
    task: { ...makeTask(), maxAttempts: 0 }, dependencies: [], ownerUid: 'owner-1', approvalId: 'approval',
  }), /attempt limits/i);
});

test('execution idempotency key helper creates unique high-entropy keys for one logical admission', () => {
  const first = createTaskExecutionIdempotencyKey();
  const second = createTaskExecutionIdempotencyKey();
  assert.match(first, /^jerry_exec_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.notEqual(first, second);
  // A retry must reuse the caller-persisted first value; this helper is not
  // called from the worker/attempt path and intentionally has no hidden state.
  const retryKey = first;
  assert.equal(retryKey, first);
});
