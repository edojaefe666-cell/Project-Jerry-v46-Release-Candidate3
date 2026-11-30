import { createHash } from 'node:crypto';
import type { ApprovalRequest, AutonomousTask } from './types.ts';

/**
 * Consume an autonomous-task approval exactly once. Call inside the same
 * database transaction that creates the durable task execution record.
 */
export function consumeAutonomousTaskApproval(
  approvals: ApprovalRequest[],
  taskId: string,
  approvalId?: string,
  consumedAt = new Date().toISOString(),
): ApprovalRequest[] | null {
  if (!approvalId) return null;
  const target = approvals.find((approval) =>
    approval.id === approvalId &&
    approval.kind === 'autonomous_task' &&
    approval.subjectId === taskId &&
    approval.decision === 'approved' &&
    !approval.consumedAt
  );
  if (!target) return null;
  return approvals.map((approval) =>
    approval.id === approvalId ? { ...approval, consumedAt } : approval
  );
}


/**
 * Bind owner approval to the exact task purpose and financial impact reviewed.
 * Tasks with non-zero financial impact are deliberately excluded here because
 * this task model has no exact recipient/destination authorization scope.
 */
export function buildAutonomousTaskApprovalScopeHash(task: AutonomousTask): string {
  const scope = {
    id: task.id,
    goalId: task.goalId,
    title: task.title,
    description: task.description,
    category: task.category,
    financialImpactUsd: task.financialImpactUsd,
    expectedRevenueUsd: task.expectedRevenueUsd ?? 0,
    requiresApproval: task.requiresApproval,
  };
  return createHash('sha256').update(JSON.stringify(scope), 'utf8').digest('hex');
}
