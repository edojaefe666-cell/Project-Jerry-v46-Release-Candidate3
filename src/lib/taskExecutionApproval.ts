import { createHash } from 'node:crypto';
import {
  releaseSharedApprovalReservation,
  reserveSharedApproval,
  type SharedApproval,
  type SharedHighImpactAction,
} from '../db/approvalStore.ts';
import type { Task } from './orchestration/model.ts';

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, canonicalize(item)]));
  }
  return value;
}

function canonicalJson(value: unknown): string {
  const encoded = JSON.stringify(canonicalize(value));
  if (encoded === undefined) throw new Error('Task approval scope must be JSON serializable.');
  return encoded;
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Immutable approval scope for one exact task dispatch and external action payload. */
export function buildTaskExecutionApprovalScope(input: {
  task: Task;
  ownerUid: string;
  action: SharedHighImpactAction;
  payload: Record<string, unknown>;
}): Record<string, unknown> {
  const ownerUid = input.ownerUid.trim();
  if (!ownerUid || ownerUid.length > 256) throw new Error('Authenticated owner UID is required.');
  if (!input.task.id || !input.task.tenantId || !Number.isInteger(input.task.version) || input.task.version < 1) {
    throw new Error('A persisted task identity, tenant and positive version are required.');
  }
  if (!input.payload || Array.isArray(input.payload) || typeof input.payload !== 'object' ||
      Object.keys(input.payload).length === 0) {
    throw new Error('The exact external action payload is required for task approval.');
  }
  const payloadJson = canonicalJson(input.payload);
  const financialActions: SharedHighImpactAction[] = [
    'outgoing_payment', 'purchase', 'subscription', 'contract', 'financial_commitment',
  ];
  const financialScope = financialActions.includes(input.action) ? {
    amountUsd: input.payload.amountUsd,
    recipient: String(input.payload.recipient ?? input.payload.destination ?? '').trim(),
    purpose: String(input.payload.purpose ?? '').trim(),
  } : {};
  if (financialActions.includes(input.action) &&
      (typeof financialScope.amountUsd !== 'number' || !Number.isFinite(financialScope.amountUsd) ||
       financialScope.amountUsd <= 0 || !financialScope.recipient || financialScope.purpose.length < 5)) {
    throw new Error('Financial task approval must bind an exact USD amount, recipient and purpose.');
  }
  if (financialActions.includes(input.action) &&
      (input.task.resourceBudget.maxUsdMinor === null ||
       financialScope.amountUsd * 100 > input.task.resourceBudget.maxUsdMinor)) {
    throw new Error('Financial task amount exceeds or lacks an explicit owner-approved task budget.');
  }
  const bitcoinScope = input.action === 'bitcoin_transfer' ? {
    asset: input.payload.asset,
    network: input.payload.network,
    destination: input.payload.destination,
    amount: input.payload.amount,
    fee: input.payload.fee,
  } : {};
  return {
    kind: 'jerry_task_execution',
    ...financialScope,
    ...bitcoinScope,
    ownerUid,
    taskId: input.task.id,
    tenantId: input.task.tenantId,
    taskKind: input.task.kind,
    taskDefinitionSha256: sha256(canonicalJson({
      businessId: input.task.businessId,
      goalId: input.task.goalId,
      milestoneId: input.task.milestoneId,
      parentTaskId: input.task.parentTaskId,
      title: input.task.title,
      description: input.task.description,
      kind: input.task.kind,
      priority: input.task.priority,
      dependencyTaskIds: input.task.dependencyTaskIds,
      acceptanceCriteria: input.task.acceptanceCriteria,
      resourceBudget: input.task.resourceBudget,
    })),
    action: input.action,
    payloadSha256: sha256(payloadJson),
    allowedScopes: [...input.task.resourceBudget.allowedScopes].sort(),
    maxUsdMinor: input.task.resourceBudget.maxUsdMinor,
  };
}

/** Reject approvals that are broad, stale, cross-tenant, or bound to another action/payload. */
export function assertTaskExecutionApprovalMatches(
  approval: SharedApproval,
  expected: Record<string, unknown>,
  ownerUid: string,
  action: SharedHighImpactAction,
  reservationId?: string,
): void {
  if (approval.ownerUid !== ownerUid || approval.action !== action || approval.status !== 'approved' ||
      approval.consumedAt || (approval.reservationId && approval.reservationId !== reservationId)) {
    throw new Error('Owner task approval is not active, unconsumed and correctly bound.');
  }
  const expectedHash = sha256(canonicalJson(expected));
  const expectedAmountUsd = typeof expected.amountUsd === 'number' ? expected.amountUsd : undefined;
  if (approval.amountUsd !== expectedAmountUsd ||
      !approval.scope || approval.scopeHash !== expectedHash ||
      canonicalJson(approval.scope) !== canonicalJson(expected)) {
    throw new Error('Owner approval does not exactly match this task definition, tenant, action and payload.');
  }
}

/**
 * Revalidate the immutable database snapshot immediately before dispatch.
 * Workers must not trust a stored digest without hashing the persisted JSON
 * payload and recomputing the task-definition and approval-scope digests.
 */
export function assertTaskExecutionSnapshotMatches(input: {
  task: Task;
  ownerUid: string;
  action: SharedHighImpactAction;
  payload: Record<string, unknown>;
  payloadSha256: string;
  taskDefinitionSha256: string;
  approvalScopeSha256: string;
  approval: SharedApproval;
  reservationId: string;
}): void {
  const expected = buildTaskExecutionApprovalScope({
    task: input.task,
    ownerUid: input.ownerUid,
    action: input.action,
    payload: input.payload,
  });
  const expectedPayloadHash = String(expected.payloadSha256);
  const expectedTaskHash = String(expected.taskDefinitionSha256);
  const expectedScopeHash = sha256(canonicalJson(expected));
  if (input.payloadSha256 !== expectedPayloadHash ||
      input.taskDefinitionSha256 !== expectedTaskHash ||
      input.approvalScopeSha256 !== expectedScopeHash) {
    throw new Error('Persisted task execution payload or authorization snapshot failed its integrity check.');
  }
  assertTaskExecutionApprovalMatches(
    input.approval,
    expected,
    input.ownerUid,
    input.action,
    input.reservationId,
  );
}

/**
 * Reserve only an exact task-scoped owner approval. A missing expected scope is
 * never passed to the shared approval store. Reservation remains single-use.
 */
export async function reserveTaskExecutionApproval(input: {
  approvalId: string;
  reservationId: string;
  ownerUid: string;
  action: SharedHighImpactAction;
  expectedScope: Record<string, unknown>;
}): Promise<SharedApproval | null> {
  const approval = await reserveSharedApproval(
    input.approvalId,
    input.action,
    input.ownerUid,
    input.reservationId,
    input.expectedScope,
  );
  if (!approval) return null;
  try {
    assertTaskExecutionApprovalMatches(approval, input.expectedScope, input.ownerUid, input.action, input.reservationId);
    return approval;
  } catch (error) {
    await releaseSharedApprovalReservation(input.approvalId, input.ownerUid, input.reservationId);
    throw error;
  }
}
