/**
 * Runs registered durable task executors in rotating order.
 *
 * A busy earlier queue must not starve later task kinds. The cursor advances
 * after every poll (including an idle poll), and a successful executor ends
 * the iteration so one worker only claims one task at a time.
 */
export async function runNextTaskFairly(
  runners: readonly (() => Promise<boolean>)[],
  startIndex = 0,
): Promise<{ worked: boolean; nextIndex: number }> {
  if (!Array.isArray(runners) || runners.length === 0 ||
      runners.some(runner => typeof runner !== 'function') ||
      !Number.isSafeInteger(startIndex) || startIndex < 0) {
    throw new Error('TASK_SCHEDULER_INVALID: at least one runner and a valid cursor are required.');
  }

  const start = startIndex % runners.length;
  for (let offset = 0; offset < runners.length; offset += 1) {
    const index = (start + offset) % runners.length;
    if (await runners[index]()) {
      return { worked: true, nextIndex: (index + 1) % runners.length };
    }
  }
  return { worked: false, nextIndex: (start + 1) % runners.length };
}
