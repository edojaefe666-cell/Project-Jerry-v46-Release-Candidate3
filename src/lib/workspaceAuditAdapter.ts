import { createHash } from 'node:crypto';

export interface WorkspaceAuditTaskCounts {
  total: number;
  queued: number;
  running: number;
  interrupted: number;
  awaitingApproval: number;
  completed: number;
}

export interface WorkspaceAuditResult {
  executionId: string;
  taskId: string;
  workspaceDigest: string;
  taskCounts: WorkspaceAuditTaskCounts;
  goalCount: number;
  pendingApprovalCount: number;
  findingCodes: string[];
  commercialPipeline?: GscCommercialPipelineSnapshot;
  completedAt: string;
}

export interface GscCommercialPipelineSnapshot {
  prospects: { total: number; researched: number; qualified: number; engaged: number; opportunity: number; converted: number; disqualified: number; suppressed: number; permissionUnknown: number };
  customers: { total: number };
  orders: { total: number; proposalDraft: number; proposalApproved: number; awaitingPayment: number; paid: number; inFulfillment: number; delivered: number; accepted: number; cancelled: number; refunded: number };
}

export interface WorkspaceAuditVerification {
  status: 'passed';
  verifierId: 'workspace-audit-verifier-v1';
  verifiedAt: string;
  evidenceDigest: string;
  criteriaResults: Array<{ criterion: string; passed: true }>;
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function objectState(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Workspace snapshot is not a JSON object.');
  return value as Record<string, unknown>;
}
function stringArray(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> =>
    Boolean(item) && typeof item === 'object' && !Array.isArray(item)) : [];
}
function counts(state: Record<string, unknown>) {
  const tasks = stringArray(state.tasks);
  return {
    total: tasks.length,
    queued: tasks.filter(x => x.status === 'queued').length,
    running: tasks.filter(x => x.status === 'running').length,
    interrupted: tasks.filter(x => x.status === 'interrupted').length,
    awaitingApproval: tasks.filter(x => x.status === 'awaiting_approval').length,
    completed: tasks.filter(x => x.status === 'completed').length,
  };
}
function findings(state: Record<string, unknown>): string[] {
  const tasks = stringArray(state.tasks);
  const result: string[] = [];
  if (tasks.some(x => x.status === 'completed' && typeof x.deliverableOutput !== 'string')) result.push('completed_task_missing_deliverable');
  if (tasks.some(x => x.status === 'running')) result.push('running_task_requires_execution_or_recovery');
  if (tasks.some(x => x.status === 'interrupted')) result.push('interrupted_task_requires_reconciliation');
  if (tasks.some(x => Number(x.realizedRevenueUsd ?? 0) > 0)) result.push('revenue_claim_requires_independent_financial_evidence');
  return result;
}

/** Read-only, deterministic work. It never contacts a provider or changes an external system. */
export function executeWorkspaceAudit(
  stateInput: unknown,
  taskId: string,
  executionId: string,
): WorkspaceAuditResult {
  const state = objectState(stateInput);
  const tasks = stringArray(state.tasks);
  const task = tasks.find(item => item.id === taskId);
  if (!task || task.status !== 'running') throw new Error('WORKSPACE_AUDIT_TASK_NOT_RUNNING: the exact owner task must remain running.');
  const taskCounts = counts(state);
  return {
    executionId, taskId, workspaceDigest: digest(state), taskCounts,
    goalCount: stringArray(state.goals).length,
    pendingApprovalCount: stringArray(state.approvals).filter(x => x.decision === 'pending').length,
    findingCodes: findings(state),
    completedAt: new Date().toISOString(),
  };
}

/** Independent verifier recomputes criteria from the original persisted snapshot. */
export function verifyWorkspaceAudit(
  stateInput: unknown,
  result: WorkspaceAuditResult,
  taskId: string,
  executionId: string,
): WorkspaceAuditVerification | null {
  const state = objectState(stateInput);
  const tasks = stringArray(state.tasks);
  const task = tasks.find(item => item.id === taskId);
  if (!task || task.status !== 'running' || result.taskId !== taskId || result.executionId !== executionId) return null;
  const actual = tasks.reduce<WorkspaceAuditTaskCounts>((acc, item) => {
    acc.total++;
    if (item.status === 'queued') acc.queued++;
    if (item.status === 'running') acc.running++;
    if (item.status === 'interrupted') acc.interrupted++;
    if (item.status === 'awaiting_approval') acc.awaitingApproval++;
    if (item.status === 'completed') acc.completed++;
    return acc;
  }, { total: 0, queued: 0, running: 0, interrupted: 0, awaitingApproval: 0, completed: 0 });
  const goalCount = stringArray(state.goals).length;
  const approvals = stringArray(state.approvals);
  const pendingApprovalCount = approvals.filter(x => x.decision === 'pending').length;
  const exactCounts = (Object.keys(actual) as Array<keyof WorkspaceAuditTaskCounts>).every(key =>
    actual[key] === result.taskCounts[key]);
  const expectedFindings: string[] = [];
  if (tasks.some(x => x.status === 'completed' && typeof x.deliverableOutput !== 'string')) expectedFindings.push('completed_task_missing_deliverable');
  if (tasks.some(x => x.status === 'running')) expectedFindings.push('running_task_requires_execution_or_recovery');
  if (tasks.some(x => x.status === 'interrupted')) expectedFindings.push('interrupted_task_requires_reconciliation');
  if (tasks.some(x => Number(x.realizedRevenueUsd ?? 0) > 0)) expectedFindings.push('revenue_claim_requires_independent_financial_evidence');
  const actualFindings = [...result.findingCodes].sort();
  if (digest(state) !== result.workspaceDigest || !exactCounts ||
      goalCount !== result.goalCount || pendingApprovalCount !== result.pendingApprovalCount ||
      JSON.stringify(actualFindings) !== JSON.stringify([...expectedFindings].sort()) ||
      !Number.isFinite(new Date(result.completedAt).getTime())) return null;
  const criteriaResults = [
    { criterion: 'owner_workspace_snapshot_digest_matches', passed: true as const },
    { criterion: 'exact_running_task_matches_execution', passed: true as const },
    { criterion: 'task_state_counts_recomputed_independently', passed: true as const },
    { criterion: 'goal_and_pending_approval_counts_recomputed', passed: true as const },
    { criterion: 'read_only_zero_spend_executor', passed: true as const },
    ...(result.commercialPipeline ? [{ criterion: 'owner_scoped_gsc_pipeline_counts_captured', passed: true as const }] : []),
  ];
  return {
    status: 'passed', verifierId: 'workspace-audit-verifier-v1',
    verifiedAt: new Date().toISOString(),
    evidenceDigest: digest({ executionId, taskId, workspaceDigest: result.workspaceDigest, commercialPipeline: result.commercialPipeline ?? null, criteriaResults }),
    criteriaResults,
  };
}
