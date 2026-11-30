import type { ExecutionGoal, GoalTask } from './goalExecutionControlPlane';
import type { Task, TaskKind, UUID, ISODateTime } from './orchestration/model';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const kindMap: Record<GoalTask['kind'], TaskKind> = {
  research: 'research',
  planning: 'planning',
  engineering: 'engineering',
  content: 'marketing',
  operations: 'maintenance',
  external_action: 'external_communication',
  financial: 'financial',
  deployment: 'deployment',
};

/**
 * Converts a reviewed execution draft into canonical, durable task records.
 * Every record remains planned or waiting_for_approval; this function never
 * grants authorization, queues work, or creates an execution request.
 */
export function buildCanonicalTasksFromExecutionDraft(
  draft: ExecutionGoal,
  input: { tenantId: UUID; ownerActorId: UUID; now?: string },
): Task[] {
  if (!draft || typeof draft !== 'object' || draft.status !== 'proposed' || !Array.isArray(draft.tasks) ||
      draft.tasks.length < 2 || draft.tasks.length > 1600 ||
      typeof draft.title !== 'string' || !draft.title.trim() || draft.title.length > 160 ||
      typeof draft.description !== 'string' || draft.description.length > 4000) {
    throw new Error('Only a bounded proposed execution draft can be persisted.');
  }
  if (!UUID_PATTERN.test(draft.id)) throw new Error('Execution draft ID must be a canonical UUID.');
  if (!UUID_PATTERN.test(input.tenantId) || !UUID_PATTERN.test(input.ownerActorId)) {
    throw new Error('Authenticated owner and tenant IDs must be canonical UUIDs.');
  }
  const ids = new Set<string>();
  for (const task of draft.tasks) {
    if (!task || typeof task !== 'object' || !Object.hasOwn(kindMap, task.kind) ||
        typeof task.requiresApproval !== 'boolean' || typeof task.status !== 'string') {
      throw new Error('Draft task kind, approval flag and status must be valid.');
    }
    if (!UUID_PATTERN.test(task.id) || ids.has(task.id)) throw new Error('Every draft task must have a unique canonical UUID.');
    ids.add(task.id);
    if (!task.title.trim() || task.title.length > 160 || !task.description.trim() || task.description.length > 4000) {
      throw new Error('Draft task title and description must be bounded and non-empty.');
    }
    if (!Array.isArray(task.dependsOn) || new Set(task.dependsOn).size !== task.dependsOn.length ||
        task.dependsOn.some((id) => !UUID_PATTERN.test(id) || id === task.id)) {
      throw new Error('Draft task dependencies must be unique valid task IDs and cannot reference itself.');
    }
    if (task.requiresApproval !== ['external_action', 'financial', 'deployment'].includes(task.kind)) {
      throw new Error('High-impact draft tasks must retain their mandatory approval gate.');
    }
    if (task.requiresApproval && task.status !== 'awaiting_approval') {
      throw new Error('High-impact draft tasks must remain awaiting owner approval.');
    }
    if (!task.requiresApproval && task.status !== 'queued') {
      throw new Error('Advisory draft tasks must remain in the proposed queue state.');
    }
  }
  for (const task of draft.tasks) {
    if (task.dependsOn.some((id) => !ids.has(id))) throw new Error('Draft task references a dependency outside this execution draft.');
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const byId = new Map(draft.tasks.map((task) => [task.id, task]));
  const visit = (id: string): void => {
    if (visiting.has(id)) throw new Error('Draft task dependencies must not contain cycles.');
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of byId.get(id)!.dependsOn) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  };
  for (const task of draft.tasks) visit(task.id);

  const now = (input.now ?? new Date().toISOString()) as ISODateTime;
  return draft.tasks.map((item: GoalTask): Task => ({
    id: item.id as UUID,
    entityType: 'task',
    schemaVersion: 1,
    createdAt: now,
    createdBy: { kind: 'owner', id: input.ownerActorId },
    updatedAt: now,
    updatedBy: { kind: 'owner', id: input.ownerActorId },
    version: 1,
    tenantId: input.tenantId,
    businessId: null,
    correlationId: draft.id as UUID,
    causationId: null,
    archivedAt: null,
    metadata: {
      source: 'goal_execution_draft',
      executionDraftId: draft.id,
      goalTaskId: item.id,
      goalTitle: draft.title.slice(0, 160),
      requiresOwnerApproval: item.requiresApproval,
      optional: item.optional === true,
    },
    goalId: draft.id as UUID,
    milestoneId: null,
    parentTaskId: null,
    title: item.title,
    description: item.description,
    kind: kindMap[item.kind],
    status: item.requiresApproval ? 'waiting_for_approval' : 'planned',
    priority: 3,
    assignedEngineId: null,
    assignedAgentId: null,
    dependencyTaskIds: item.dependsOn as UUID[],
    idempotencyKey: `goal-draft:${draft.id}:${item.id}`,
    attemptCount: 0,
    maxAttempts: 1,
    nextAttemptAt: null,
    startedAt: null,
    completedAt: null,
    checkpointRef: null,
    resultSummary: null,
    acceptanceCriteria: [{
      key: 'completion_check',
      description: item.description.match(/Completion check: ([^\\n]+)/)?.[1] ?? 'Owner review required.',
      required: true,
      verificationMethod: 'human_review',
    }],
    authorizationId: null,
    verificationId: null,
    resourceBudget: {
      maxUsdMinor: null,
      maxDurationSeconds: null,
      maxAttempts: 1,
      allowedScopes: [],
    },
    failure: null,
  }));
}
