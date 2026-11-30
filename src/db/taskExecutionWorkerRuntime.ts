import type { Pool } from 'pg';
import { dispatchNextRegisteredTaskExecution, type TaskExecutionDispatchResult } from './taskExecutionDispatcher.ts';
import { recoverExpiredTaskExecutions, type RecoverExpiredTaskExecutionsResult } from './taskExecutionWorker.ts';
import type { TaskExecutionProviderRegistry } from './taskExecutionProviderRegistry.ts';

export interface TaskExecutionWorkerRuntimeConfig {
  enabled: boolean;
  workerId: string;
  leaseDurationMs?: number;
}

export type TaskExecutionWorkerCycleResult =
  | { status: 'disabled'; dispatchPerformed: false; externalActionsPerformed: false; externalActionsMayHaveOccurred: false }
  | {
      status: 'completed';
      recovery: RecoverExpiredTaskExecutionsResult;
      dispatch: TaskExecutionDispatchResult;
      dispatchPerformed: boolean;
      externalActionsPerformed: boolean;
      externalActionsMayHaveOccurred: boolean;
    };

/** Parse the opt-in worker switch. Missing or malformed values always disable it. */
export function readTaskExecutionWorkerConfig(
  env: Record<string, string | undefined>,
): TaskExecutionWorkerRuntimeConfig {
  const enabled = env.JERRY_TASK_WORKER_ENABLED === 'true';

  // A disabled worker is deliberately inert. Ignore all unused worker
  // settings so stale/malformed environment values cannot prevent the
  // backend from starting while execution remains explicitly switched off.
  if (!enabled) {
    return { enabled: false, workerId: '', leaseDurationMs: 30_000 };
  }

  const workerId = (env.JERRY_TASK_WORKER_ID ?? '').trim();
  if (!workerId || workerId.length > 256) {
    throw new Error('An explicit bounded JERRY_TASK_WORKER_ID is required when the worker is enabled.');
  }

  const rawLease = env.JERRY_TASK_WORKER_LEASE_MS;
  const leaseDurationMs = rawLease === undefined ? 30_000 : Number(rawLease);
  if (!Number.isInteger(leaseDurationMs) ||
      leaseDurationMs < 1_000 || leaseDurationMs > 300_000) {
    throw new Error('JERRY_TASK_WORKER_LEASE_MS must be an integer from 1000 to 300000.');
  }

  return { enabled: true, workerId, leaseDurationMs };
}

/**
 * Run one bounded worker cycle. This function never creates/registers providers
 * and does not schedule itself. The default registry is empty, and the runtime
 * remains inert unless the operator explicitly enables it and supplies a
 * separately reviewed provider registry.
 */
export async function runTaskExecutionWorkerCycle(input: {
  pool: Pool;
  registry: TaskExecutionProviderRegistry;
  config: TaskExecutionWorkerRuntimeConfig;
}): Promise<TaskExecutionWorkerCycleResult> {
  if (!input.config.enabled) {
    return {
      status: 'disabled',
      dispatchPerformed: false,
      externalActionsPerformed: false,
      externalActionsMayHaveOccurred: false,
    };
  }

  const workerId = input.config.workerId.trim();
  if (!workerId || workerId.length > 256) {
    throw new Error('A valid explicit worker identity is required.');
  }

  const leaseDurationMs = input.config.leaseDurationMs;
  if (leaseDurationMs !== undefined &&
      (!Number.isInteger(leaseDurationMs) || leaseDurationMs < 1_000 || leaseDurationMs > 300_000)) {
    throw new Error('Task execution worker lease must be an integer from 1000 to 300000.');
  }

  const recovery = await recoverExpiredTaskExecutions(input.pool);
  const dispatch = await dispatchNextRegisteredTaskExecution({
    pool: input.pool,
    registry: input.registry,
    workerId,
    leaseDurationMs: input.config.leaseDurationMs,
  });

  return {
    status: 'completed',
    recovery,
    dispatch,
    dispatchPerformed: dispatch.status === 'dispatched' &&
      dispatch.outcome.status !== 'cancelled',
    externalActionsPerformed: dispatch.status === 'dispatched' &&
      dispatch.outcome.status === 'succeeded',
    // An uncertain provider outcome may have produced an external side effect;
    // never collapse that state into a false no-action claim.
    externalActionsMayHaveOccurred: dispatch.status === 'dispatched' &&
      dispatch.outcome.status === 'reconciliation_required',
  };
}
