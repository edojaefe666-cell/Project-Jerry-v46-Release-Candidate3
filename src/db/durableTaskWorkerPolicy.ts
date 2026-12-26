/**
 * Shared policy primitives for the durable task worker lifecycle.
 *
 * These values are deliberately kind-agnostic: every registered task kind must
 * use the same bounded lease and retry policy unless a future reviewed policy
 * explicitly introduces a stricter constraint.
 */
export const DURABLE_TASK_WORKER_LEASE_MS = 30_000;
export const DURABLE_TASK_WORKER_MAX_BACKOFF_SECONDS = 300;

/**
 * Preserve the existing exponential retry schedule while bounding the delay.
 * Attempt numbers are one-based and must be positive safe integers.
 */
export function durableTaskRetryDelaySeconds(attemptCount: number): number {
  if (!Number.isSafeInteger(attemptCount) || attemptCount < 1) {
    throw new Error('DURABLE_TASK_RETRY_ATTEMPT_INVALID: attempt count must be a positive safe integer.');
  }
  return Math.min(
    DURABLE_TASK_WORKER_MAX_BACKOFF_SECONDS,
    5 * 2 ** Math.min(attemptCount - 1, 6),
  );
}

/**
 * Decide retry eligibility consistently across durable task kinds.
 * Database attempt counters are one-based and cannot exceed the configured cap.
 */
export function durableTaskCanRetry(retryable: boolean, attemptCount: number, maxAttempts: number): boolean {
  if (!Number.isSafeInteger(attemptCount) || attemptCount < 1 ||
      !Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || attemptCount > maxAttempts) {
    throw new Error('DURABLE_TASK_RETRY_LIMIT_INVALID: attempt counters must be positive safe integers within the configured limit.');
  }
  return retryable && attemptCount < maxAttempts;
}
