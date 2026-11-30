export interface ExecutionControlSnapshot {
  stopped: boolean;
  epoch: number;
}

export interface ExecutionCancellationGuard {
  /** Pass this signal to every external provider operation. */
  signal: AbortSignal;
  /** Re-read durable control immediately before beginning an external side effect. */
  assertCurrent: () => Promise<void>;
  /** Stop polling and detach listeners after the operation has fully settled. */
  close: () => void;
}

export interface ExecutionCancellationGuardOptions {
  admittedEpoch: number;
  readControl: () => Promise<ExecutionControlSnapshot>;
  /** Optional LISTEN/NOTIFY or equivalent fast-path subscription. Polling remains mandatory. */
  subscribe?: (onChange: () => void) => (() => void);
  parentSignal?: AbortSignal;
  pollIntervalMs?: number;
}

function validateSnapshot(snapshot: ExecutionControlSnapshot): void {
  if (!snapshot || typeof snapshot.stopped !== 'boolean' ||
      !Number.isSafeInteger(snapshot.epoch) || snapshot.epoch < 1) {
    throw new Error('Shared execution control is missing or invalid; external execution must fail closed.');
  }
}

/**
 * A non-locking cancellation guard for long-running provider operations.
 *
 * Unlike SharedExecutionLease, this guard never holds a database transaction or
 * row lock while a provider is running. The owner can therefore commit an
 * emergency stop immediately. Workers receive cancellation through AbortSignal
 * and must still use provider idempotency keys. A changed epoch invalidates work
 * even after an owner later resumes execution.
 *
 * This is a cooperative cancellation mechanism, not proof that a remote provider
 * stopped processing a request. If a request may have reached a provider when
 * cancellation occurs, its durable execution must be reconciled, never retried
 * blindly.
 */
export async function createExecutionCancellationGuard(
  options: ExecutionCancellationGuardOptions,
): Promise<ExecutionCancellationGuard> {
  if (!Number.isSafeInteger(options.admittedEpoch) || options.admittedEpoch < 1) {
    throw new Error('A valid admitted execution epoch is required.');
  }
  const pollIntervalMs = options.pollIntervalMs ?? 500;
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 100 || pollIntervalMs > 30_000) {
    throw new Error('Execution cancellation polling interval must be between 100 and 30000 ms.');
  }

  const controller = new AbortController();
  let closed = false;
  let refreshInFlight: Promise<void> | undefined;
  let interval: ReturnType<typeof setInterval> | undefined;
  let unsubscribe: (() => void) | undefined;

  const abort = (reason: Error) => {
    if (!controller.signal.aborted) controller.abort(reason);
  };

  const refresh = (): Promise<void> => {
    if (closed || controller.signal.aborted) return Promise.resolve();
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = (async () => {
      try {
        const snapshot = await options.readControl();
        validateSnapshot(snapshot);
        if (snapshot.stopped) {
          abort(new Error('Jerry emergency stop is engaged; external execution cancelled.'));
        } else if (snapshot.epoch !== options.admittedEpoch) {
          abort(new Error('Jerry execution-control epoch changed; this execution is no longer authorized.'));
        }
      } catch (error) {
        abort(error instanceof Error
          ? new Error(`Unable to verify Jerry execution control; execution cancelled: ${error.message}`)
          : new Error('Unable to verify Jerry execution control; execution cancelled.'));
      }
    })().finally(() => {
      refreshInFlight = undefined;
    });
    return refreshInFlight;
  };

  const onParentAbort = () => abort(
    options.parentSignal?.reason instanceof Error
      ? options.parentSignal.reason
      : new Error('Parent execution was cancelled.'),
  );

  if (options.parentSignal?.aborted) onParentAbort();
  else options.parentSignal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    await refresh();
    if (controller.signal.aborted) {
      throw controller.signal.reason instanceof Error
        ? controller.signal.reason
        : new Error('Execution cancelled before provider dispatch.');
    }
    unsubscribe = options.subscribe?.(() => { void refresh(); });
    interval = setInterval(() => { void refresh(); }, pollIntervalMs);

    return {
      signal: controller.signal,
      assertCurrent: async () => {
        await refresh();
        if (controller.signal.aborted) {
          throw controller.signal.reason instanceof Error
            ? controller.signal.reason
            : new Error('Execution cancelled; provider dispatch is not permitted.');
        }
      },
      close: () => {
        if (closed) return;
        closed = true;
        if (interval) clearInterval(interval);
        unsubscribe?.();
        options.parentSignal?.removeEventListener('abort', onParentAbort);
      },
    };
  } catch (error) {
    closed = true;
    if (interval) clearInterval(interval);
    unsubscribe?.();
    options.parentSignal?.removeEventListener('abort', onParentAbort);
    throw error;
  }
}

/**
 * Conservative classification for a provider call interrupted after dispatch.
 * Callers must persist reconciliation_required and must not automatically retry.
 */
export function classifyInterruptedProviderCall(input: {
  dispatchStarted: boolean;
  providerConfirmedNotAccepted: boolean;
}): 'cancelled_before_dispatch' | 'safe_to_retry' | 'reconciliation_required' {
  if (!input.dispatchStarted) return 'cancelled_before_dispatch';
  if (input.providerConfirmedNotAccepted) return 'safe_to_retry';
  return 'reconciliation_required';
}
