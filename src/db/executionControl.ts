import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';

export interface SharedExecutionControl {
  stopped: boolean;
  epoch: number;
  reason: string;
  updatedBy: string;
  updatedAt: string;
}

type Queryable = Pick<Pool, 'query'>;
const pool: Pool = createPool();

function mapControl(row: Record<string, unknown> | undefined): SharedExecutionControl {
  if (!row || typeof row.stopped !== 'boolean') {
    throw new Error('Shared Jerry execution-control row is missing or invalid; execution must fail closed.');
  }
  const epoch = Number(row.epoch);
  if (!Number.isSafeInteger(epoch) || epoch < 1) {
    throw new Error('Shared Jerry execution-control epoch is invalid; execution must fail closed.');
  }
  return {
    stopped: row.stopped,
    epoch,
    reason: String(row.reason ?? ''),
    updatedBy: String(row.updated_by ?? ''),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

export async function readSharedExecutionControl(queryable: Queryable = pool): Promise<SharedExecutionControl> {
  const result = await queryable.query(
    'SELECT stopped, epoch, reason, updated_by, updated_at FROM jerry_execution_control WHERE id=1',
  );
  return mapControl(result.rows[0] as Record<string, unknown> | undefined);
}

export async function transitionSharedExecutionControl(client: Pick<PoolClient, 'query'>, input: {
  stopped: boolean;
  actorUid: string;
  reason: string;
  advanceEpochWhenUnchanged?: boolean;
  requireStoppedForResume?: boolean;
  expectedEpoch?: number;
  beforeResumeCommit?: () => void;
}): Promise<SharedExecutionControl> {
  const actorUid = input.actorUid.trim();
  const reason = input.reason.trim();
  if (!actorUid || reason.length < 5 || reason.length > 1000) {
    throw new Error('A valid owner UID and reason are required for shared execution control.');
  }

  // Both ordinary owner transitions and idempotent emergency requests use
  // this single lock-and-update path. The caller owns the surrounding
  // transaction so request receipts and the trigger-written audit stay atomic.
  // The SECURITY DEFINER lock function owns the narrow UPDATE privilege needed
  // by FOR UPDATE. Its row lock remains held until this transaction completes.
  const locked = await client.query('SELECT * FROM public.jerry_lock_execution_control()');
  const current = mapControl(locked.rows[0] as Record<string, unknown> | undefined);

  if (input.requireStoppedForResume) {
    if (input.stopped || !current.stopped) {
      throw new Error('RESUME rejected because shared execution is already running; a fresh STOP is required.');
    }
    if (!Number.isSafeInteger(input.expectedEpoch) || current.epoch !== input.expectedEpoch) {
      throw new Error('RESUME rejected because its confirmed STOP epoch is stale; reconfirm the latest STOP.');
    }
    input.beforeResumeCommit?.();
  }

  const unchanged = current.stopped === input.stopped
    && current.reason === reason
    && current.updatedBy === actorUid;
  if (unchanged && !input.advanceEpochWhenUnchanged) return current;

  const updated = await client.query(
    'SELECT * FROM public.jerry_update_execution_control($1, $2, $3, $4, $5, $6)',
    [
      input.stopped,
      actorUid,
      reason,
      input.advanceEpochWhenUnchanged ?? false,
      input.requireStoppedForResume ?? false,
      input.expectedEpoch ?? null,
    ],
  );
  return mapControl(updated.rows[0] as Record<string, unknown> | undefined);
}

export async function updateSharedExecutionControl(input: {
  stopped: boolean;
  actorUid: string;
  reason: string;
}, connect: () => Promise<PoolClient> = () => pool.connect()): Promise<SharedExecutionControl> {
  const client = await connect();
  try {
    await client.query('BEGIN');
    const next = await transitionSharedExecutionControl(client, input);
    // The PostgreSQL AFTER UPDATE trigger writes the immutable audit row
    // in this same transaction. Do not insert a duplicate application row.
    await client.query('COMMIT');
    return next;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  } finally {
    client.release();
  }
}

export async function isSharedExecutionStopped(): Promise<boolean> {
  return (await readSharedExecutionControl()).stopped;
}

/**
 * Acquire the canonical shared STOP row lease inside a caller-owned transaction.
 * The caller must have issued BEGIN and must keep this exact client/transaction
 * open through every protected mutation and its COMMIT/ROLLBACK.
 */
export async function acquireSharedExecutionLeaseInTransaction(
  client: Pick<PoolClient, 'query'>,
): Promise<{ epoch: number }> {
  const result = await client.query('SELECT * FROM public.jerry_acquire_execution_lease()');
  const control = mapControl(result.rows[0] as Record<string, unknown> | undefined);
  if (control.stopped) throw new Error('Jerry shared emergency stop is engaged.');
  return { epoch: control.epoch };
}

export interface SharedExecutionLease {
  epoch: number;
  release: () => Promise<void>;
}

/**
 * Acquire a database-backed execution lease.
 *
 * The transaction holds FOR SHARE on the singleton control row for the full
 * protected request. Owner stop/resume takes FOR UPDATE on the same row, so
 * stop cannot commit while an admitted request still holds this lease. The
 * caller must release on both response finish and connection close.
 */
export async function acquireSharedExecutionLease(
  connect: () => Promise<PoolClient> = () => pool.connect(),
): Promise<SharedExecutionLease> {
  const client = await connect();
  let released = false;
  try {
    await client.query('BEGIN');
    // The controlled function acquires FOR SHARE as its restricted owner.
    // PostgreSQL retains that lock until this transaction commits or rolls back.
    const result = await client.query('SELECT * FROM public.jerry_acquire_execution_lease()');
    const control = mapControl(result.rows[0] as Record<string, unknown> | undefined);
    if (control.stopped) {
      throw new Error('Jerry shared emergency stop is engaged.');
    }
    return {
      epoch: control.epoch,
      release: async () => {
        if (released) return;
        released = true;
        try {
          await client.query('COMMIT');
        } catch (error) {
          try { await client.query('ROLLBACK'); } catch { /* preserve commit error */ }
          throw error;
        } finally {
          client.release();
        }
      },
    };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    client.release();
    throw error;
  }
}

/**
 * Admit a provider dispatch under the durable stop epoch, but release the
 * row lock immediately after the HTTP request has been initiated. The
 * returned completion promise is deliberately not awaited while holding the
 * database lock; cancellation and epoch fencing protect the in-flight work.
 */
export async function dispatchWithSharedExecutionLease<T>(
  dispatch: () => Promise<T>,
  connect: () => Promise<PoolClient> = () => pool.connect(),
): Promise<{ epoch: number; completion: Promise<T>; isCurrent: () => Promise<boolean> }> {
  const lease = await acquireSharedExecutionLease(connect);
  try {
    const completion = dispatch();
    await lease.release();
    return {
      epoch: lease.epoch,
      completion,
      isCurrent: async () => {
        const current = await readSharedExecutionControl();
        return !current.stopped && current.epoch === lease.epoch;
      },
    };
  } catch (error) {
    await lease.release();
    throw error;
  }
}

export async function withSharedExecutionLease<T>(
  work: (lease: SharedExecutionLease) => Promise<T>,
  connect: () => Promise<PoolClient> = () => pool.connect(),
): Promise<T> {
  const lease = await acquireSharedExecutionLease(connect);
  try {
    return await work(lease);
  } finally {
    await lease.release();
  }
}

