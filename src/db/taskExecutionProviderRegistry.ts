import type { TaskExecutionProvider } from './taskExecutionProvider.ts';

/**
 * Explicit runtime allowlist for external task providers.
 *
 * The registry is intentionally empty by default: adding a provider requires
 * application composition code to register it deliberately. It never creates
 * credentials, grants owner approval, or makes an action financially safe.
 */
export interface RegisteredTaskExecutionProvider {
  name: string;
  actions: readonly string[];
  provider: TaskExecutionProvider;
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
    if (this.providers.has(name)) {
      throw new Error('A task execution provider with this name is already registered.');
    }
    this.providers.set(name, Object.freeze({
      name,
      actions: Object.freeze([...entry.actions]),
      provider: entry.provider,
    }));
  }

  resolve(name: string, action: string): TaskExecutionProvider | null {
    const entry = this.providers.get(name);
    if (!entry || !entry.actions.includes(action)) return null;
    return entry.provider;
  }

  /** Resolve an action only when exactly one registered provider owns it. */
  resolveAction(action: string): { name: string; provider: TaskExecutionProvider } | null {
    const matches = [...this.providers.values()].filter(entry => entry.actions.includes(action));
    if (matches.length !== 1) return null;
    return { name: matches[0].name, provider: matches[0].provider };
  }

  /** Actions with exactly one provider, safe to offer to the worker claim query. */
  listUnambiguousActions(): string[] {
    const counts = new Map<string, number>();
    for (const entry of this.providers.values()) {
      for (const action of entry.actions) counts.set(action, (counts.get(action) ?? 0) + 1);
    }
    return [...counts].filter(([, count]) => count === 1).map(([action]) => action).sort();
  }

  list(): Array<{ name: string; actions: string[] }> {
    return [...this.providers.values()].map(entry => ({
      name: entry.name,
      actions: [...entry.actions],
    }));
  }
}

/** Safe default: no real provider is implicitly enabled. */
export function createTaskExecutionProviderRegistry(): TaskExecutionProviderRegistry {
  return new TaskExecutionProviderRegistry();
}
