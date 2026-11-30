import type { EngineeringControlPlane, AgentRole, EngineeringWorkItem } from './engineeringControlPlane.ts';
import type { ExecutionGoal, GoalTask } from './goalExecutionControlPlane.ts';

export interface MaterializedGoalPlan {
  goalId: string;
  projectId: string;
  items: Array<{ goalTaskId: string; workItem: EngineeringWorkItem; dependsOnGoalTaskIds: string[] }>;
  createdCount: number;
}

const ROLE_BY_KIND: Record<GoalTask['kind'], AgentRole> = {
  research: 'research',
  planning: 'architect',
  engineering: 'backend',
  content: 'digital_marketer',
  operations: 'qa',
  external_action: 'documentation',
  financial: 'product',
  deployment: 'devops',
};

/**
 * Persists an explicitly approved goal as queued engineering work.
 * It never starts work, grants task approvals, or performs external actions.
 */
export function materializeApprovedGoal(
  controlPlane: EngineeringControlPlane,
  projectId: string,
  goal: ExecutionGoal,
): MaterializedGoalPlan {
  if (goal.status !== 'approved') throw new Error('Only an explicitly approved goal can be materialized.');
  const known = new Set(goal.tasks.map(task => task.id));
  if (known.size !== goal.tasks.length) throw new Error('Goal task identifiers must be unique.');
  const byId = new Map(goal.tasks.map(task => [task.id, task]));
  for (const task of goal.tasks) {
    if (task.dependsOn.some(id => !known.has(id))) throw new Error(`Unknown goal-task dependency: ${task.id}`);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (taskId: string): void => {
    if (visiting.has(taskId)) throw new Error('Goal task dependencies contain a cycle.');
    if (visited.has(taskId)) return;
    visiting.add(taskId);
    for (const dependency of byId.get(taskId)!.dependsOn) visit(dependency);
    visiting.delete(taskId);
    visited.add(taskId);
  };
  for (const task of goal.tasks) visit(task.id);

  const created = new Map<string, EngineeringWorkItem>();
  for (const task of goal.tasks) {
    const item = controlPlane.createWorkItem(projectId, {
      title: task.title,
      description: `Goal: ${goal.title}. ${task.description}`,
      agentRole: ROLE_BY_KIND[task.kind],
      approvalRequired: task.requiresApproval,
    });
    created.set(task.id, item);
  }
  for (const task of goal.tasks) {
    controlPlane.setWorkDependencies(created.get(task.id)!.id, task.dependsOn.map(id => created.get(id)!.id));
  }
  return {
    goalId: goal.id,
    projectId,
    items: goal.tasks.map(task => ({
      goalTaskId: task.id,
      workItem: created.get(task.id)!,
      dependsOnGoalTaskIds: [...task.dependsOn],
    })),
    createdCount: created.size,
  };
}
