import { createHash } from 'node:crypto';
import type { Task, UUID } from './orchestration/model.ts';

export type DryRunDecision =
  | 'ready_for_owner_review'
  | 'blocked'
  | 'not_authorized'
  | 'already_terminal';

export interface TaskDryRunItem {
  taskId: UUID;
  version: number;
  title: string;
  status: Task['status'];
  decision: DryRunDecision;
  blockers: string[];
  dependencyTaskIds: UUID[];
}

export interface TaskExecutionDryRun {
  mode: 'dry_run';
  dryRunId: string;
  tenantId: UUID;
  stopEpoch: number;
  emergencyStopActive: boolean;
  dispatchPerformed: false;
  externalActionsPerformed: false;
  generatedAt: string;
  summary: {
    total: number;
    readyForOwnerReview: number;
    blocked: number;
    notAuthorized: number;
    alreadyTerminal: number;
  };
  items: TaskDryRunItem[];
}

const HIGH_IMPACT = new Set<Task['kind']>([
  'financial', 'purchase', 'investment', 'contract',
  'external_communication', 'deployment', 'device_action',
]);

const TERMINAL = new Set<Task['status']>(['completed', 'verified', 'cancelled', 'rejected']);

function compareTasks(a: Task, b: Task): number {
  return b.priority - a.priority ||
    a.createdAt.localeCompare(b.createdAt) ||
    a.id.localeCompare(b.id);
}

/**
 * Deterministic, read-only scheduler preview. It never queues, authorizes,
 * claims, dispatches or executes work. A task is preview-ready only when it
 * is already authorized, all prerequisites are completed and independently
 * verified, and it is not a high-impact action requiring its own approval.
 */
export function buildTaskExecutionDryRun(input: {
  tenantId: UUID;
  tasks: readonly Task[];
  emergencyStopActive: boolean;
  stopEpoch: number;
  generatedAt?: string;
}): TaskExecutionDryRun {
  if (!input.tenantId || !Array.isArray(input.tasks) || input.tasks.length > 100) {
    throw new Error('A tenant and at most 100 canonical tasks are required for a dry run.');
  }
  if (!Number.isSafeInteger(input.stopEpoch) || input.stopEpoch < 1) {
    throw new Error('A valid emergency-stop epoch is required.');
  }
  const seen = new Set<string>();
  for (const task of input.tasks) {
    if (task.tenantId !== input.tenantId) throw new Error('Cross-tenant task supplied to dry-run scheduler.');
    if (seen.has(task.id)) throw new Error('Duplicate task identity supplied to dry-run scheduler.');
    seen.add(task.id);
  }
  const byId = new Map(input.tasks.map(task => [task.id, task]));
  const ordered = [...input.tasks].sort(compareTasks);
  const items = ordered.map((task): TaskDryRunItem => {
    const blockers: string[] = [];
    let decision: DryRunDecision;
    if (TERMINAL.has(task.status)) {
      decision = 'already_terminal';
    } else {
      if (input.emergencyStopActive) blockers.push('emergency_stop_active');
      if (HIGH_IMPACT.has(task.kind)) blockers.push('task_scoped_owner_approval_and_capability_adapter_required');
      if (!task.authorizationId) blockers.push('authorization_record_missing');
      if (task.status !== 'authorized' && task.status !== 'queued') {
        blockers.push(task.status === 'waiting_for_approval'
          ? 'awaiting_owner_approval'
          : task.status === 'planned' ? 'not_authorized' : `task_status_${task.status}_not_dispatchable`);
      }
      for (const dependencyId of task.dependencyTaskIds) {
        const dependency = byId.get(dependencyId);
        if (!dependency) {
          blockers.push(`dependency_missing_or_outside_tenant:${dependencyId}`);
        } else if (dependency.status !== 'completed' || !dependency.verificationId) {
          blockers.push(`dependency_not_completed_and_verified:${dependencyId}`);
        }
      }
      if (blockers.length === 0) decision = 'ready_for_owner_review';
      else if (blockers.every(reason => reason === 'not_authorized' || reason === 'awaiting_owner_approval')) {
        decision = 'not_authorized';
      } else decision = 'blocked';
    }
    return {
      taskId: task.id,
      version: task.version,
      title: task.title,
      status: task.status,
      decision,
      blockers,
      dependencyTaskIds: [...task.dependencyTaskIds],
    };
  });
  const canonical = JSON.stringify({
    tenantId: input.tenantId,
    stopEpoch: input.stopEpoch,
    emergencyStopActive: input.emergencyStopActive,
    items: items.map(item => ({
      taskId: item.taskId, version: item.version, status: item.status,
      decision: item.decision, blockers: item.blockers,
      dependencyTaskIds: item.dependencyTaskIds,
      kind: byId.get(item.taskId)!.kind,
      authorizationId: byId.get(item.taskId)!.authorizationId,
      resourceBudget: byId.get(item.taskId)!.resourceBudget,
    })),
  });
  const counts = {
    total: items.length,
    readyForOwnerReview: items.filter(x => x.decision === 'ready_for_owner_review').length,
    blocked: items.filter(x => x.decision === 'blocked').length,
    notAuthorized: items.filter(x => x.decision === 'not_authorized').length,
    alreadyTerminal: items.filter(x => x.decision === 'already_terminal').length,
  };
  return {
    mode: 'dry_run',
    dryRunId: createHash('sha256').update(canonical).digest('hex'),
    tenantId: input.tenantId,
    stopEpoch: input.stopEpoch,
    emergencyStopActive: input.emergencyStopActive,
    dispatchPerformed: false,
    externalActionsPerformed: false,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    summary: counts,
    items,
  };
}
