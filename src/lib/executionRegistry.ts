/**
 * Process-local cancellation registry for work that must stop promptly when
 * the owner engages Jerry's emergency stop. This complements (does not replace)
 * the durable emergency-stop latch and route-level execution guards.
 */
export class ExecutionRegistry {
  private stopped: boolean;
  private readonly active = new Set<AbortController>();
  private sharedEpoch = 0;
  private sharedStopped: boolean | null = null;

  constructor(stopped = true) {
    this.stopped = stopped;
  }

  setStopped(stopped: boolean, reason = 'Jerry emergency stop engaged'): void {
    this.stopped = stopped;
    if (stopped) {
      for (const controller of this.active) {
        if (!controller.signal.aborted) controller.abort(new Error(reason));
      }
    }
  }

  /**
   * Apply only monotonic snapshots from the authoritative shared control row.
   * A delayed poll or request must never roll a newer stop/recovery backwards.
   * Local hard-stop overrides remain independent and can still keep execution
   * blocked after a shared recovery snapshot.
   */
  synchronizeSharedState(stopped: boolean, epoch: number, reason: string): boolean {
    if (!Number.isSafeInteger(epoch) || epoch < 1) {
      throw new Error('Shared emergency-stop epoch is invalid; execution remains fail-closed.');
    }
    if (epoch < this.sharedEpoch) return false;
    if (epoch === this.sharedEpoch) {
      if (this.sharedStopped !== null && this.sharedStopped !== stopped) {
        throw new Error('Conflicting shared emergency-stop state for the same epoch.');
      }
      return true;
    }
    this.sharedEpoch = epoch;
    this.sharedStopped = stopped;
    this.setStopped(stopped, reason);
    return true;
  }

  register(): { signal: AbortSignal; cancel: (reason?: string) => void; release: () => void } {
    const controller = new AbortController();
    this.active.add(controller);
    // Register first, then inspect the latch. This closes the check/register
    // race: a concurrent stop either sees this controller or this check does.
    if (this.stopped) controller.abort(new Error('Jerry emergency stop is active'));
    let released = false;
    return {
      signal: controller.signal,
      cancel: (reason = 'Jerry execution cancelled') => {
        if (!controller.signal.aborted) controller.abort(new Error(reason));
      },
      release: () => {
        if (released) return;
        released = true;
        this.active.delete(controller);
      },
    };
  }

  get activeCount(): number {
    return this.active.size;
  }

  get isStopped(): boolean {
    return this.stopped;
  }

  get lastSharedEpoch(): number {
    return this.sharedEpoch;
  }
}
