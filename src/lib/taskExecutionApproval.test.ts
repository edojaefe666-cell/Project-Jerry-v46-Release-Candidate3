import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import type { Task, UUID } from './orchestration/model.ts';
import type { SharedApproval } from '../db/approvalStore.ts';
import {
  assertTaskExecutionApprovalMatches,
  assertTaskExecutionSnapshotMatches,
  buildTaskExecutionApprovalScope,
} from './taskExecutionApproval.ts';

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonicalize(item)]));
  }
  return value;
}
function hash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(canonicalize(value)), 'utf8').digest('hex');
}
function task(overrides: Partial<Task> = {}): Task {
  const id = randomUUID() as UUID;
  const now = new Date().toISOString() as Task['createdAt'];
  const actor = { kind: 'owner' as const, id: randomUUID() as UUID };
  return {
    id, entityType: 'task', schemaVersion: 1, createdAt: now, createdBy: actor,
    updatedAt: now, updatedBy: actor, version: 4, tenantId: randomUUID() as UUID,
    businessId: null, correlationId: randomUUID() as UUID, causationId: null,
    archivedAt: null, metadata: {}, goalId: null, milestoneId: null, parentTaskId: null,
    title: 'Send approved proposal', description: 'External action', kind: 'external_communication',
    status: 'authorized', priority: 3, assignedEngineId: null, assignedAgentId: null,
    dependencyTaskIds: [], idempotencyKey: randomUUID(), attemptCount: 0, maxAttempts: 1,
    nextAttemptAt: null, startedAt: null, completedAt: null, checkpointRef: null,
    resultSummary: null, acceptanceCriteria: [], authorizationId: randomUUID() as UUID,
    verificationId: null,
    resourceBudget: { maxUsdMinor: null, maxDurationSeconds: 60, maxAttempts: 1, allowedScopes: ['email.send'] },
    failure: null, ...overrides,
  };
}
const action = 'confidential_external_share' as const;
function approved(scope: Record<string, unknown>, ownerUid: string): SharedApproval {
  return {
    id: randomUUID(), action, summary: 'Exact task approval', scope, scopeHash: hash(scope),
    status: 'approved', createdAt: new Date().toISOString(), ownerUid,
  };
}

test('task execution approval binds owner, tenant, immutable task definition, action and exact payload', () => {
  const t = task();
  const ownerUid = 'firebase-owner-uid';
  const payload = { recipient: 'approved@example.invalid', subject: 'Proposal', body: 'Exact approved content' };
  const scope = buildTaskExecutionApprovalScope({ task: t, ownerUid, action, payload });
  assert.equal(scope.kind, 'jerry_task_execution');
  assert.equal(scope.taskId, t.id);
  assert.equal(scope.tenantId, t.tenantId);
  assert.equal(typeof scope.taskDefinitionSha256, 'string');
  assert.equal(scope.ownerUid, ownerUid);
  assert.equal(scope.action, action);
  assertTaskExecutionApprovalMatches(approved(scope, ownerUid), scope, ownerUid, action);
});

test('task execution approval rejects another payload, task version, tenant, owner or action', () => {
  const t = task();
  const ownerUid = 'firebase-owner-uid';
  const payload = { recipient: 'approved@example.invalid', body: 'Approved content' };
  const scope = buildTaskExecutionApprovalScope({ task: t, ownerUid, action, payload });
  const approval = approved(scope, ownerUid);
  const changedPayload = buildTaskExecutionApprovalScope({
    task: t, ownerUid, action, payload: { ...payload, body: 'Changed content' },
  });
  assert.throws(() => assertTaskExecutionApprovalMatches(approval, changedPayload, ownerUid, action), /does not exactly match/i);
  const nextLifecycleVersion = buildTaskExecutionApprovalScope({
    task: { ...t, version: t.version + 1, status: 'queued' }, ownerUid, action, payload,
  });
  assertTaskExecutionApprovalMatches(approval, nextLifecycleVersion, ownerUid, action);
  const changedDefinition = buildTaskExecutionApprovalScope({
    task: { ...t, title: 'Altered proposal' }, ownerUid, action, payload,
  });
  assert.throws(() => assertTaskExecutionApprovalMatches(approval, changedDefinition, ownerUid, action), /does not exactly match/i);
  const changedTenant = buildTaskExecutionApprovalScope({
    task: { ...t, tenantId: randomUUID() as UUID }, ownerUid, action, payload,
  });
  assert.throws(() => assertTaskExecutionApprovalMatches(approval, changedTenant, ownerUid, action), /does not exactly match/i);
  assert.throws(() => assertTaskExecutionApprovalMatches(approval, scope, 'another-owner', action), /not active/i);
  assert.throws(() => assertTaskExecutionApprovalMatches(approval, scope, ownerUid, 'purchase'), /not active/i);
});

test('task execution approval rejects pending, consumed, reserved and unscoped approvals', () => {
  const t = task();
  const ownerUid = 'firebase-owner-uid';
  const scope = buildTaskExecutionApprovalScope({
    task: t, ownerUid, action, payload: { recipient: 'approved@example.invalid' },
  });
  const valid = approved(scope, ownerUid);
  assert.throws(() => assertTaskExecutionApprovalMatches({ ...valid, status: 'pending' }, scope, ownerUid, action), /not active/i);
  assert.throws(() => assertTaskExecutionApprovalMatches({ ...valid, consumedAt: new Date().toISOString() }, scope, ownerUid, action), /not active/i);
  assert.throws(() => assertTaskExecutionApprovalMatches({ ...valid, reservationId: 'another-reservation' }, scope, ownerUid, action), /not active/i);
  assert.throws(() => assertTaskExecutionApprovalMatches({ ...valid, scope: undefined, scopeHash: undefined }, scope, ownerUid, action), /does not exactly match/i);
});

test('persisted execution snapshot rehashes payload, task definition and exact approval scope before dispatch', () => {
  const t = task();
  const ownerUid = 'firebase-owner-uid';
  const payload = { recipient: 'approved@example.invalid', subject: 'Approved', body: 'Exact content' };
  const scope = buildTaskExecutionApprovalScope({ task: t, ownerUid, action, payload });
  const approval = approved(scope, ownerUid);
  const reservationId = randomUUID();
  const snapshot = {
    task: t, ownerUid, action, payload,
    payloadSha256: String(scope.payloadSha256),
    taskDefinitionSha256: String(scope.taskDefinitionSha256),
    approvalScopeSha256: hash(scope),
    approval: { ...approval, reservationId },
    reservationId,
  };
  assertTaskExecutionSnapshotMatches(snapshot);
  assert.throws(() => assertTaskExecutionSnapshotMatches({
    ...snapshot, payload: { ...payload, body: 'Tampered after approval' },
  }), /integrity check/i);
  assert.throws(() => assertTaskExecutionSnapshotMatches({
    ...snapshot, payloadSha256: '0'.repeat(64),
  }), /integrity check/i);
  assert.throws(() => assertTaskExecutionSnapshotMatches({
    ...snapshot, taskDefinitionSha256: '0'.repeat(64),
  }), /integrity check/i);
  assert.throws(() => assertTaskExecutionSnapshotMatches({
    ...snapshot, approvalScopeSha256: '0'.repeat(64),
  }), /integrity check/i);
  assert.throws(() => assertTaskExecutionSnapshotMatches({
    ...snapshot, approval: { ...snapshot.approval, reservationId: 'different-reservation' },
  }), /not active/i);
});

test('financial task approval binds exact USD amount recipient and purpose', () => {
  const t = task({ kind: 'purchase', resourceBudget: { maxUsdMinor: 5000 as Task['resourceBudget']['maxUsdMinor'], maxDurationSeconds: 60, maxAttempts: 1, allowedScopes: ['purchase.submit'] } });
  const ownerUid = 'firebase-owner-uid';
  const payload = {
    amountUsd: 42.5,
    recipient: 'vendor@example.invalid',
    purpose: 'Purchase approved replacement parts',
    item: 'replacement parts',
  };
  const scope = buildTaskExecutionApprovalScope({
    task: t, ownerUid, action: 'purchase', payload,
  });
  assert.equal(scope.amountUsd, 42.5);
  assert.equal(scope.recipient, 'vendor@example.invalid');
  assert.equal(scope.purpose, 'Purchase approved replacement parts');
  const valid = {
    ...approved(scope, ownerUid),
    action: 'purchase' as const,
    amountUsd: 42.5,
  };
  assertTaskExecutionApprovalMatches(valid, scope, ownerUid, 'purchase');
  assert.throws(() => assertTaskExecutionApprovalMatches(
    { ...valid, amountUsd: 43 }, scope, ownerUid, 'purchase',
  ), /does not exactly match/i);
  const changed = buildTaskExecutionApprovalScope({
    task: t, ownerUid, action: 'purchase',
    payload: { ...payload, recipient: 'different@example.invalid' },
  });
  assert.throws(() => assertTaskExecutionApprovalMatches(valid, changed, ownerUid, 'purchase'), /does not exactly match/i);
  assert.throws(() => buildTaskExecutionApprovalScope({
    task: t, ownerUid, action: 'purchase',
    payload: { amountUsd: 42.5, recipient: 'vendor@example.invalid', purpose: 'short' },
  }), /exact USD amount, recipient and purpose/i);
  assert.throws(() => buildTaskExecutionApprovalScope({
    task: { ...t, resourceBudget: { ...t.resourceBudget, maxUsdMinor: 1000 as Task['resourceBudget']['maxUsdMinor'] } },
    ownerUid, action: 'purchase', payload,
  }), /exceeds or lacks an explicit owner-approved task budget/i);
  assert.throws(() => buildTaskExecutionApprovalScope({
    task: { ...t, resourceBudget: { ...t.resourceBudget, maxUsdMinor: null } },
    ownerUid, action: 'purchase', payload,
  }), /exceeds or lacks an explicit owner-approved task budget/i);
});

test('bitcoin task approval binds exact asset network destination amount and fee', () => {
  const t = task({ kind: 'financial' });
  const ownerUid = 'firebase-owner-uid';
  const payload = {
    asset: 'BTC', network: 'Bitcoin Mainnet',
    destination: 'bc1qexampledestinationthatmustnotbeusedforfunds',
    amount: 0.01, fee: 0.0001,
  };
  const scope = buildTaskExecutionApprovalScope({
    task: t, ownerUid, action: 'bitcoin_transfer', payload,
  });
  assert.equal(scope.asset, 'BTC');
  assert.equal(scope.network, 'Bitcoin Mainnet');
  assert.equal(scope.destination, payload.destination);
  assert.equal(scope.amount, payload.amount);
  assert.equal(scope.fee, payload.fee);
});
