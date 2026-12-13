import type { TaskStatus } from './orchestration/model.ts';

/**
 * Owner-facing planning API boundary. These states permit planning/review only;
 * execution authority must use a separate approval and worker admission path.
 */
const OWNER_MANAGED_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set([
  'evaluated',
  'planned',
  'waiting_for_approval',
  'blocked',
  'cancelled',
  'rejected',
]);

export function isOwnerManagedTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === 'string' && OWNER_MANAGED_TASK_STATUSES.has(value as TaskStatus);
}
