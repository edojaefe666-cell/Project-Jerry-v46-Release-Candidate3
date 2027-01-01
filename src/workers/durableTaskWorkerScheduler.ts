/**
 * Alternates the first task kind considered after each successful execution.
 * If the preferred kind is empty, later kinds are tried in the same poll.
 */
export function createDurableTaskWorkerScheduler(
  runners: readonly (() => Promise<boolean>)[],
): () => Promise<boolean> {
  if (runners.length === 0 || runners.some(runner => typeof runner !== 'function')) {
    throw new Error('DURABLE_TASK_SCHEDULER_INVALID: at least one task runner is required.');
  }
  let nextStart = 0;
  return async () => {
    for (let offset = 0; offset < runners.length; offset += 1) {
      const index = (nextStart + offset) % runners.length;
      if (await runners[index]()) {
        nextStart = (index + 1) % runners.length;
        return true;
      }
    }
    nextStart = (nextStart + 1) % runners.length;
    return false;
  };
}
