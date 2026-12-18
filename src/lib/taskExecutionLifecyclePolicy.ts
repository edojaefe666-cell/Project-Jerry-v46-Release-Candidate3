export function canRetryInterruptedTask(
  category: string,
  allowedCategories?: readonly string[],
): boolean {
  return category === 'research' && allowedCategories?.includes('research') === true;
}

export interface TaskCompletionCandidate {
  id: string;
  category: string;
  status: string;
}

export function canCompleteTaskExecution(
  task: TaskCompletionCandidate | undefined,
  evidenceAdapterId: string,
  projectedRevenueUsd: number,
): boolean {
  return Boolean(
    task &&
    task.status === 'running' &&
    task.category === 'research' &&
    evidenceAdapterId === 'jerry.research' &&
    Number.isFinite(projectedRevenueUsd) &&
    projectedRevenueUsd === 0
  );
}
