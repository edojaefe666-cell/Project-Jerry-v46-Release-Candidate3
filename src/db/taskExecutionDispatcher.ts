import type { Pool } from 'pg';
import { runClaimedTaskExecution, type TaskExecutionRunOutcome } from './taskExecutionProvider.ts';
import { claimNextTaskExecution } from './taskExecutionWorker.ts';
import type { TaskExecutionProviderRegistry } from './taskExecutionProviderRegistry.ts';

export type TaskExecutionDispatchResult =
  | { status: 'idle'; reason: 'no_provider_actions_registered' | 'no_admitted_execution' }
  | { status: 'dispatched'; providerName: string; outcome: TaskExecutionRunOutcome };

/**
 * Claim and run one task only when its action has exactly one explicitly
 * registered provider. An empty registry performs no database claim and no
 * external work. The provider still must pass the worker's approval, stop,
 * lease, fencing, snapshot, and idempotency checks.
 */
export async function dispatchNextRegisteredTaskExecution(input: {
  pool: Pool;
  registry: TaskExecutionProviderRegistry;
  workerId: string;
  leaseDurationMs?: number;
  providerTimeoutMs?: number;
}): Promise<TaskExecutionDispatchResult> {
  const allowedActions = input.registry.listUnambiguousActions();
  if (allowedActions.length === 0) {
    return { status: 'idle', reason: 'no_provider_actions_registered' };
  }

  const claim = await claimNextTaskExecution(input.pool, {
    workerId: input.workerId,
    leaseDurationMs: input.leaseDurationMs,
    allowedActions,
  });
  if (!claim) return { status: 'idle', reason: 'no_admitted_execution' };

  const registration = input.registry.resolveAction(claim.action);
  if (!registration || !allowedActions.includes(claim.action)) {
    // This should be unreachable unless the registry is mutated while a worker
    // is claiming. Do not call a provider under an ambiguous registration.
    throw new Error('Provider registration changed during task claim; execution remains fail-closed.');
  }

  const outcome = await runClaimedTaskExecution({
    pool: input.pool,
    claim,
    workerId: input.workerId,
    providerName: registration.name,
    provider: registration.provider,
    leaseDurationMs: input.leaseDurationMs,
    providerTimeoutMs: input.providerTimeoutMs,
  });
  return { status: 'dispatched', providerName: registration.name, outcome };
}
