import type { Task, UUID } from './model.ts';

export interface TaskPortfolioInsight {
  taskId: UUID;
  title: string;
  status: Task['status'];
  priority: Task['priority'];
  blockerTitles: string[];
  dependencyDepth: number;
  dueAt: string | null;
  deadlineState: 'overdue' | 'due_soon' | 'on_track' | 'unscheduled';
  readyForReview: boolean;
}

export interface TaskPortfolioSummary {
  total: number;
  active: number;
  completed: number;
  blocked: number;
  readyForReview: number;
  overdue: number;
  dueSoon: number;
  criticalPathTaskIds: UUID[];
  criticalPathLength: number;
  insights: TaskPortfolioInsight[];
}

const TERMINAL = new Set<Task['status']>(['completed', 'cancelled', 'rejected']);
const REVIEWABLE = new Set<Task['status']>(['discovered', 'evaluated', 'planned']);

function taskDueAt(task: Task): string | null {
  const value = task.metadata?.dueAt ?? task.metadata?.targetAt;
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

/** Dependency depth is a chain-length proxy, not a time/duration estimate. */
export function summarizeTaskPortfolio(tasks: Task[], now = new Date()): TaskPortfolioSummary {
  const byId = new Map(tasks.map(task => [task.id, task]));
  const memo = new Map<UUID, UUID[]>();
  const visiting = new Set<UUID>();

  const longestPrerequisiteChain = (id: UUID): UUID[] => {
    const cached = memo.get(id);
    if (cached) return cached;
    if (visiting.has(id)) return [id]; // Defensive display fallback; writes reject cycles.
    visiting.add(id);
    const task = byId.get(id);
    let best: UUID[] = [id];
    for (const dependencyId of task?.dependencyTaskIds ?? []) {
      if (!byId.has(dependencyId)) continue;
      const candidate = [...longestPrerequisiteChain(dependencyId), id];
      if (candidate.length > best.length) best = candidate;
    }
    visiting.delete(id);
    memo.set(id, best);
    return best;
  };

  const insights = tasks.map(task => {
    const blockerTitles = task.dependencyTaskIds.flatMap(id => {
      const prerequisite = byId.get(id);
      return !prerequisite || prerequisite.status !== 'completed' || !prerequisite.verificationId
        ? [prerequisite?.title ?? `Missing task ${id.slice(0, 8)}`]
        : [];
    });
    const dueAt = taskDueAt(task);
    const remaining = dueAt ? Date.parse(dueAt) - now.getTime() : null;
    const deadlineState = remaining === null ? 'unscheduled'
      : remaining < 0 ? 'overdue'
      : remaining <= 48 * 60 * 60 * 1000 ? 'due_soon'
      : 'on_track';
    return {
      taskId: task.id,
      title: task.title,
      status: task.status,
      priority: task.priority,
      blockerTitles,
      dependencyDepth: longestPrerequisiteChain(task.id).length,
      dueAt,
      deadlineState,
      readyForReview: REVIEWABLE.has(task.status) && blockerTitles.length === 0,
    } satisfies TaskPortfolioInsight;
  });

  const critical = insights.reduce<TaskPortfolioInsight | null>(
    (best, insight) => !best || insight.dependencyDepth > best.dependencyDepth ? insight : best,
    null,
  );
  const ordered = [...insights].sort((a, b) =>
    Number(a.blockerTitles.length > 0) - Number(b.blockerTitles.length > 0) ||
    a.priority - b.priority ||
    (a.dueAt ? Date.parse(a.dueAt) : Number.POSITIVE_INFINITY) -
      (b.dueAt ? Date.parse(b.dueAt) : Number.POSITIVE_INFINITY),
  );
  return {
    total: tasks.length,
    active: tasks.filter(task => !TERMINAL.has(task.status)).length,
    completed: tasks.filter(task => task.status === 'completed').length,
    blocked: insights.filter(insight => insight.blockerTitles.length > 0).length,
    readyForReview: insights.filter(insight => insight.readyForReview).length,
    overdue: insights.filter(insight => insight.deadlineState === 'overdue').length,
    dueSoon: insights.filter(insight => insight.deadlineState === 'due_soon').length,
    criticalPathTaskIds: critical ? longestPrerequisiteChain(critical.taskId) : [],
    criticalPathLength: critical?.dependencyDepth ?? 0,
    insights: ordered,
  };
}
