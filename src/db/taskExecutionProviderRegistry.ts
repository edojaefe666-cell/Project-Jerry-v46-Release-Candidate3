import type { TaskExecutionProvider } from './taskExecutionProvider.ts';

/**
 * Explicit runtime allowlist for external task providers.
 *
 * The registry is intentionally empty by default: adding a provider requires
 * application composition code to register it deliberately. It never creates
 * credentials, grants owner approval, or makes an action financially safe.
 */
export interface ProviderNativeIdempotencyContract {
  mode: 'native';
  /** Provider-side key namespace; must include the authenticated provider account. */
  keyScope: 'provider_account' | 'provider_account_and_action';
  /** Provider's documented retention window for a key and its original result. */
  retentionSeconds: number;
  sameKeySamePayloadReturnsOriginalResult: true;
  sameKeyDifferentPayloadRejected: true;
}

/**
 * Human-reviewed adapter conformance attestation. Metadata is not proof by
 * itself: the referenced contract tests must have been run against the actual
 * adapter and provider sandbox before this status is set to verified.
 */
export interface ProviderIdempotencyVerification {
  status: 'verified';
  evidenceRef: string;
  contractTestSha256: string;
  verifiedAt: string;
  verifiedBy: string;
}

export interface RegisteredTaskExecutionProvider {
  name: string;
  actions: readonly string[];
  provider: TaskExecutionProvider;
  idempotency: ProviderNativeIdempotencyContract;
  verification?: ProviderIdempotencyVerification;
}

export class TaskExecutionProviderRegistry {
  private readonly providers = new Map<string, RegisteredTaskExecutionProvider>();

  register(entry: RegisteredTaskExecutionProvider): void {
    const name = entry.name.trim();
    if (!name || name.length > 128 || name !== entry.name) {
      throw new Error('Provider registration requires a normalized, bounded name.');
    }
    if (!entry.provider || typeof entry.provider.execute !== 'function') {
      throw new Error('Provider registration requires an executable adapter.');
    }
    if (!Array.isArray(entry.actions) || entry.actions.length === 0 ||
        entry.actions.some(action => typeof action !== 'string' || !action.trim() || action.length > 128) ||
        new Set(entry.actions).size !== entry.actions.length) {
      throw new Error('Provider registration requires a non-empty unique action allowlist.');
    }
    if (!entry.idempotency || entry.idempotency.mode !== 'native' ||
        !['provider_account','provider_account_and_action'].includes(entry.idempotency.keyScope) ||
        !Number.isInteger(entry.idempotency.retentionSeconds) ||
        entry.idempotency.retentionSeconds < 604_800 ||
        entry.idempotency.sameKeySamePayloadReturnsOriginalResult !== true ||
        entry.idempotency.sameKeyDifferentPayloadRejected !== true) {
      throw new Error('Provider must declare native account-scoped idempotency with at least seven days of key retention and strict payload matching.');
    }
    if (entry.verification && (
      entry.verification.status !== 'verified' ||
      typeof entry.verification.evidenceRef !== 'string' ||
      entry.verification.evidenceRef.trim().length < 8 ||
      entry.verification.evidenceRef.length > 512 ||
      !/^[a-f0-9]{64}$/.test(entry.verification.contractTestSha256) ||
      !Number.isFinite(Date.parse(entry.verification.verifiedAt)) ||
      !entry.verification.verifiedBy.trim() || entry.verification.verifiedBy.length > 128
    )) {
      throw new Error('Provider verification attestation is incomplete or malformed.');
    }
    if (this.providers.has(name)) {
      throw new Error('A task execution provider with this name is already registered.');
    }
    this.providers.set(name, Object.freeze({
      name,
      actions: Object.freeze([...entry.actions]),
      provider: entry.provider,
      idempotency: Object.freeze({...entry.idempotency}),
      ...(entry.verification ? {verification:Object.freeze({...entry.verification})} : {}),
    }));
  }

  resolve(name: string, action: string): TaskExecutionProvider | null {
    const entry = this.providers.get(name);
    if (!entry || entry.verification?.status !== 'verified' || !entry.actions.includes(action)) return null;
    return entry.provider;
  }

  /** Resolve an action only when exactly one registered provider owns it. */
  resolveAction(action: string): { name: string; provider: TaskExecutionProvider } | null {
    const matches = [...this.providers.values()].filter(entry =>
      entry.verification?.status === 'verified' && entry.actions.includes(action),
    );
    if (matches.length !== 1) return null;
    return { name: matches[0].name, provider: matches[0].provider };
  }

  /** Actions with exactly one provider, safe to offer to the worker claim query. */
  listUnambiguousActions(): string[] {
    const counts = new Map<string, number>();
    for (const entry of this.providers.values()) {
      if (entry.verification?.status !== 'verified') continue;
      for (const action of entry.actions) counts.set(action, (counts.get(action) ?? 0) + 1);
    }
    return [...counts].filter(([, count]) => count === 1).map(([action]) => action).sort();
  }

  list(): Array<{ name: string; actions: string[]; idempotency: ProviderNativeIdempotencyContract; verificationStatus: 'unverified' | 'verified' }> {
    return [...this.providers.values()].map(entry => ({
      name: entry.name,
      actions: [...entry.actions],
      idempotency: {...entry.idempotency},
      verificationStatus: entry.verification?.status ?? 'unverified',
    }));
  }
}

/** Safe default: no real provider is implicitly enabled. */
export function createTaskExecutionProviderRegistry(): TaskExecutionProviderRegistry {
  return new TaskExecutionProviderRegistry();
}
