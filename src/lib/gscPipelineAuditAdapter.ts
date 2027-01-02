import { createHash } from 'node:crypto';

export interface GscPipelineAuditSnapshot {
  prospects: {
    total: number; researched: number; qualified: number; engaged: number;
    opportunity: number; converted: number; disqualified: number;
    suppressed: number; permissionUnknown: number;
  };
  customers: { total: number };
  orders: {
    total: number; proposalDraft: number; proposalApproved: number;
    awaitingPayment: number; paid: number; inFulfillment: number;
    delivered: number; accepted: number; cancelled: number; refunded: number;
  };
}

export interface GscPipelineAuditResult {
  taskId: string;
  executionId: string;
  workspaceDigest: string;
  pipelineDigest: string;
  snapshot: GscPipelineAuditSnapshot;
  completedAt: string;
}

export interface GscPipelineAuditVerification {
  status: 'passed';
  verifierId: 'gsc-pipeline-audit-verifier-v1';
  verifiedAt: string;
  evidenceDigest: string;
  criteriaResults: Array<{ criterion: string; passed: true }>;
}

const prospectFields = [
  'total', 'researched', 'qualified', 'engaged', 'opportunity',
  'converted', 'disqualified', 'suppressed', 'permissionUnknown',
] as const;
const orderFields = [
  'total', 'proposalDraft', 'proposalApproved', 'awaitingPayment', 'paid',
  'inFulfillment', 'delivered', 'accepted', 'cancelled', 'refunded',
] as const;

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) &&
    value >= 0 && value <= 2_147_483_647 ? value : null;
}

function normalizeSnapshot(value: unknown): GscPipelineAuditSnapshot | null {
  const root = record(value);
  const prospects = record(root?.prospects);
  const customers = record(root?.customers);
  const orders = record(root?.orders);
  if (!prospects || !customers || !orders) return null;

  const p = Object.fromEntries(prospectFields.map(key => [key, count(prospects[key])]));
  const c = { total: count(customers.total) };
  const o = Object.fromEntries(orderFields.map(key => [key, count(orders[key])]));
  if (Object.values(p).some(value => value === null) || c.total === null ||
      Object.values(o).some(value => value === null)) return null;

  const normalized = {
    prospects: p as GscPipelineAuditSnapshot['prospects'],
    customers: c as GscPipelineAuditSnapshot['customers'],
    orders: o as GscPipelineAuditSnapshot['orders'],
  };
  const prospectTotal = prospectFields.slice(1, 7)
    .reduce((sum, key) => sum + normalized.prospects[key], 0);
  const orderTotal = orderFields.slice(1)
    .reduce((sum, key) => sum + normalized.orders[key], 0);
  if (prospectFields.slice(1).some(key => normalized.prospects[key] > normalized.prospects.total) ||
      normalized.prospects.total < prospectTotal ||
      orderFields.slice(1).some(key => normalized.orders[key] > normalized.orders.total) ||
      normalized.orders.total < orderTotal) return null;
  return normalized;
}

function hasExactRunningTask(workspaceInput: unknown, taskId: string): boolean {
  const workspace = record(workspaceInput);
  if (!workspace || !Array.isArray(workspace.tasks)) return false;
  return workspace.tasks.some(item => {
    const task = record(item);
    return task?.id === taskId && task.status === 'running';
  });
}

/**
 * Pure, read-only GSC audit adapter. The caller must obtain the aggregate
 * snapshot from the authenticated owner's canonical database records.
 */
export function executeGscPipelineAudit(
  workspaceInput: unknown,
  pipelineInput: unknown,
  taskId: string,
  executionId: string,
  completedAt = new Date().toISOString(),
): GscPipelineAuditResult {
  if (!taskId || !executionId || !hasExactRunningTask(workspaceInput, taskId)) {
    throw new Error('GSC_PIPELINE_AUDIT_TASK_NOT_RUNNING: exact owner task must remain running.');
  }
  const snapshot = normalizeSnapshot(pipelineInput);
  if (!snapshot) throw new Error('GSC_PIPELINE_AUDIT_INVALID_SNAPSHOT: aggregate counts are invalid.');
  if (!Number.isFinite(new Date(completedAt).getTime())) {
    throw new Error('GSC_PIPELINE_AUDIT_INVALID_TIME: completion time is invalid.');
  }
  return {
    taskId,
    executionId,
    workspaceDigest: digest(workspaceInput),
    pipelineDigest: digest(snapshot),
    snapshot,
    completedAt,
  };
}

/**
 * Independent verifier. Finalization must pass a freshly read, owner-scoped
 * canonical snapshot while holding the queue/execution/workspace locks.
 */
export function verifyGscPipelineAudit(
  workspaceInput: unknown,
  canonicalPipelineInput: unknown,
  resultInput: unknown,
  taskId: string,
  executionId: string,
): GscPipelineAuditVerification | null {
  const result = record(resultInput);
  const canonical = normalizeSnapshot(canonicalPipelineInput);
  const supplied = normalizeSnapshot(result?.snapshot);
  if (!result || !canonical || !supplied ||
      !hasExactRunningTask(workspaceInput, taskId) ||
      result.taskId !== taskId || result.executionId !== executionId ||
      result.workspaceDigest !== digest(workspaceInput) ||
      result.pipelineDigest !== digest(canonical) ||
      digest(supplied) !== digest(canonical) ||
      !Number.isFinite(new Date(String(result.completedAt ?? '')).getTime())) return null;

  const criteriaResults = [
    { criterion: 'exact_running_owner_task_matches_execution', passed: true as const },
    { criterion: 'workspace_snapshot_digest_recomputed', passed: true as const },
    { criterion: 'owner_scoped_pipeline_snapshot_recomputed', passed: true as const },
    { criterion: 'aggregate_counts_are_bounded_and_consistent', passed: true as const },
    { criterion: 'read_only_no_external_side_effects', passed: true as const },
  ];
  return {
    status: 'passed',
    verifierId: 'gsc-pipeline-audit-verifier-v1',
    verifiedAt: new Date().toISOString(),
    evidenceDigest: digest({
      taskId, executionId, workspaceDigest: result.workspaceDigest,
      pipelineDigest: result.pipelineDigest, criteriaResults,
    }),
    criteriaResults,
  };
}
