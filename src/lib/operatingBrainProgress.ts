import type { AutonomousTask, Goal, TaskExecutionStatus } from './types';

export type OperatingStageStatus = 'foundation' | 'partial' | 'planned';
export interface OperatingStage {
  id: string;
  title: string;
  description: string;
  status: OperatingStageStatus;
  evidence: string;
}

export const OPERATING_STAGES: readonly OperatingStage[] = [
  { id: 'discovery', title: 'Discover objectives', description: 'Identify owner goals, workspace tasks and opportunities.', status: 'partial', evidence: 'Brain task routing and discovery workflows exist; unattended objective discovery is not yet complete.' },
  { id: 'evaluation', title: 'Evaluate and prioritize', description: 'Assess value, urgency, dependencies and risk.', status: 'partial', evidence: 'Goal planning and opportunity evaluation exist; a unified autonomous prioritizer remains to be built.' },
  { id: 'planning', title: 'Create execution plans', description: 'Break objectives into ordered tasks with dependencies and acceptance criteria.', status: 'foundation', evidence: 'Product engineering and goal planning provide structured plans.' },
  { id: 'authorization', title: 'Check owner authorization', description: 'Enforce identity, scoped approvals, permissions and emergency STOP.', status: 'foundation', evidence: 'Authenticated routes, approval gates and shared STOP controls are present.' },
  { id: 'agent_selection', title: 'Select verified agents', description: 'Match work only to agents with current capability evidence.', status: 'partial', evidence: 'Capability discovery and verification exist; workforce dispatch is still denied by the planner.' },
  { id: 'dispatch', title: 'Dispatch and coordinate work', description: 'Assign eligible work and coordinate dependencies and handoffs.', status: 'planned', evidence: 'No general-purpose autonomous dispatch runtime is enabled.' },
  { id: 'execution', title: 'Execute authorized work', description: 'Build, fix, update, upgrade and operate within the approved scope.', status: 'partial', evidence: 'The durable worker supports read-only workspace audits and zero-spend internal objective analysis; engineering code changes and external action adapters remain disabled.' },
  { id: 'monitoring', title: 'Track every progress step', description: 'Persist task states, checkpoints, heartbeats and audit events.', status: 'foundation', evidence: 'Durable queue records, leases, heartbeats and execution events are present.' },
  { id: 'recovery', title: 'Recover from failures', description: 'Detect stale work, retry safely and surface exhausted attempts.', status: 'foundation', evidence: 'Lease recovery, bounded retries and interruption handling are present.' },
  { id: 'testing', title: 'Test and independently verify', description: 'Run relevant checks and verify results against acceptance criteria.', status: 'partial', evidence: 'An independent workspace-audit verifier exists; general code-change verification is not yet wired into autonomous execution.' },
  { id: 'completion', title: 'Confirm verified completion', description: 'Complete work only after independent verification and record evidence.', status: 'partial', evidence: 'The audit worker has a verified completion boundary; general task completion remains unsupported.' },
  { id: 'continuation', title: 'Continue to the next objective', description: 'Reassess the backlog and proceed without repeated manual direction.', status: 'planned', evidence: 'A persistent end-to-end autonomous objective loop remains to be built.' },
] as const;

export interface TaskProgress {
  id: string;
  title: string;
  goalTitle: string;
  status: TaskExecutionStatus;
  checked: boolean;
  evidence: string | null;
  updatedAt: string;
}

export function deriveTaskProgress(tasks: readonly AutonomousTask[], goals: readonly Goal[]): TaskProgress[] {
  const goalTitles = new Map(goals.map(goal => [goal.id, goal.title]));
  return tasks.map(task => ({
    id: task.id,
    title: task.title,
    goalTitle: goalTitles.get(task.goalId) ?? 'Unlinked objective',
    status: task.status,
    checked: task.status === 'completed' && Boolean(task.deliverableOutput?.trim()),
    evidence: task.deliverableOutput?.trim() || null,
    updatedAt: task.updatedAt,
  }));
}

export function summarizeTaskProgress(tasks: readonly AutonomousTask[]) {
  const verified = deriveTaskProgress(tasks, []).filter(task => task.checked).length;
  const blocked = tasks.filter(task => task.status === 'interrupted' || task.status === 'rejected').length;
  const active = tasks.filter(task => task.status === 'running' || task.status === 'queued').length;
  const awaitingApproval = tasks.filter(task => task.status === 'awaiting_approval').length;
  return { total: tasks.length, verified, blocked, active, awaitingApproval };
}

export interface GoalProgress {
  id: string;
  title: string;
  status: Goal['status'];
  taskCount: number;
  verifiedTaskCount: number;
  checked: boolean;
}

/** A goal is checked only when its canonical status and every linked task have completion evidence. */
export function deriveGoalProgress(goals: readonly Goal[], tasks: readonly AutonomousTask[]): GoalProgress[] {
  return goals.map(goal => {
    const linkedTasks = tasks.filter(task => task.goalId === goal.id);
    const verifiedTaskCount = deriveTaskProgress(linkedTasks, goals).filter(task => task.checked).length;
    return {
      id: goal.id,
      title: goal.title,
      status: goal.status,
      taskCount: linkedTasks.length,
      verifiedTaskCount,
      checked: goal.status === 'completed' && linkedTasks.length > 0 && verifiedTaskCount === linkedTasks.length &&
        (linkedTasks.some(task => task.executionKind !== 'brain_analysis') || /^plan:\\s+\\S/i.test(goal.title.trim())),
    };
  });
}
