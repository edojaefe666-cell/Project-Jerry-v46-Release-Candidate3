/**
 * Fail-closed registry contract for durable task-kind execution.
 *
 * This module deliberately does not register task kinds or widen queue admission.
 * Callers must supply trusted server-side adapters; persisted/client values are
 * resolved through this registry and unknown kinds are rejected.
 */
export interface DurableTaskKindAdapter<TContext, TSnapshot, TResult, TVerification> {
  readonly kind: string;
  readSnapshot(context: TContext): Promise<TSnapshot>;
  execute(context: TContext, snapshot: TSnapshot): Promise<TResult>;
  verify(context: TContext, snapshot: TSnapshot, result: TResult): Promise<TVerification | null>;
  /** Must re-read canonical state and independently verify while the caller holds commit locks. */
  verifyAtCommit(
    context: TContext,
    result: TResult,
    verification: TVerification,
  ): Promise<boolean>;
}

export interface DurableTaskKindRegistry<TContext> {
  resolve(kind: string): DurableTaskKindAdapter<TContext, unknown, unknown, unknown>;
  kinds(): readonly string[];
}

export function createDurableTaskKindRegistry<TContext>(
  // Adapters may have different snapshot/result types. Erase those types only
  // at this heterogeneous registry boundary; each adapter remains strongly
  // typed at its declaration and when invoked by its owning executor.
  adapters: readonly DurableTaskKindAdapter<TContext, any, any, any>[],
): DurableTaskKindRegistry<TContext> {
  const byKind = new Map<string, DurableTaskKindAdapter<TContext, unknown, unknown, unknown>>();

  for (const adapter of adapters) {
    if (!adapter || typeof adapter !== 'object') {
      throw new Error('TASK_KIND_REGISTRY_INVALID: adapter must be an object.');
    }
    const kind = typeof adapter.kind === 'string' ? adapter.kind.trim() : '';
    if (!kind || kind !== adapter.kind || !/^[a-z][a-z0-9_]{0,63}$/.test(kind)) {
      throw new Error('TASK_KIND_REGISTRY_INVALID: adapter kind must be a canonical lowercase identifier.');
    }
    if (byKind.has(kind)) {
      throw new Error(`TASK_KIND_REGISTRY_DUPLICATE: adapter "${kind}" is registered more than once.`);
    }
    if (typeof adapter.readSnapshot !== 'function' ||
        typeof adapter.execute !== 'function' ||
        typeof adapter.verify !== 'function' ||
        typeof adapter.verifyAtCommit !== 'function') {
      throw new Error(`TASK_KIND_REGISTRY_INCOMPLETE: adapter "${kind}" is missing a required lifecycle method.`);
    }

    // Snapshot the trusted methods and freeze the registry-owned adapter.
    // A caller retaining the original object cannot swap an executor or verifier
    // after registration and silently change the dispatch authority.
    const registeredAdapter = Object.freeze({
      kind,
      readSnapshot: adapter.readSnapshot,
      execute: adapter.execute,
      verify: adapter.verify,
      verifyAtCommit: adapter.verifyAtCommit,
    }) as DurableTaskKindAdapter<TContext, unknown, unknown, unknown>;
    byKind.set(kind, registeredAdapter);
  }

  const registeredKinds = Object.freeze([...byKind.keys()].sort());
  return Object.freeze({
    resolve(kind: string) {
      const adapter = byKind.get(kind);
      if (!adapter) {
        throw new Error('TASK_KIND_UNSUPPORTED: no trusted server-side adapter is registered for this task kind.');
      }
      return adapter;
    },
    kinds() {
      return registeredKinds;
    },
  });
}
