import { createHash } from 'node:crypto';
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

export async function updateSharedExecutionControl(input: {
  stopped: boolean;
  actorUid: string;
  reason: string;
}, connect: () => Promise<PoolClient> = () => pool.connect()): Promise<SharedExecutionControl> {
  const actorUid = input.actorUid.trim();
  const reason = input.reason.trim();
  if (!actorUid || reason.length < 5 || reason.length > 1000) {
    throw new Error('A valid owner UID and reason are required for shared execution control.');
  }
  const client = await connect();
  try {
    await client.query('BEGIN');
    const locked = await client.query(
      'SELECT stopped, epoch, reason, updated_by, updated_at FROM jerry_execution_control WHERE id=1 FOR UPDATE',
    );
    const current = mapControl(locked.rows[0] as Record<string, unknown> | undefined);
    if (current.stopped !== input.stopped || current.reason !== reason || current.updatedBy !== actorUid) {
      const updated = await client.query(
        `UPDATE jerry_execution_control
         SET stopped=$1, epoch=epoch+1, reason=$2, updated_by=$3, updated_at=now()
         WHERE id=1
         RETURNING stopped, epoch, reason, updated_by, updated_at`,
        [input.stopped, reason, actorUid],
      );
      const next = mapControl(updated.rows[0] as Record<string, unknown> | undefined);
      await client.query(
        'INSERT INTO jerry_execution_control_audit(epoch, stopped, actor_uid, reason) VALUES($1,$2,$3,$4)',
        [next.epoch, next.stopped, actorUid, reason],
      );
      await client.query('COMMIT');
      return next;
    }
    await client.query('COMMIT');
    return current;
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
    const result = await client.query(
      'SELECT stopped, epoch, reason, updated_by, updated_at FROM jerry_execution_control WHERE id=1 FOR SHARE',
    );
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

export async function updateSharedExecutionControlIdempotently(input: { requestId: string; stopped: boolean; actorUid: string; reason: string }, connect: () => Promise<PoolClient> = () => pool.connect()): Promise<SharedExecutionControl> {
  const requestId = input.requestId.trim(); const actorUid = input.actorUid.trim(); const reason = input.reason.trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(requestId)) throw new Error('A valid emergency-stop request ID is required.');
  if (!actorUid || reason.length < 5 || reason.length > 1000) throw new Error('A valid owner UID and reason are required for shared execution control.');
  const action = input.stopped ? 'stop' : 'resume';
  const fingerprint = createHash('sha256').update(JSON.stringify({ action, actorUid, reason })).digest('hex');
  const client = await connect();
  try {
    await client.query('BEGIN');
    const locked = await client.query('SELECT stopped, epoch, reason, updated_by, updated_at FROM jerry_execution_control WHERE id=1 FOR UPDATE');
    const current = mapControl(locked.rows[0] as Record<string, unknown> | undefined);
    const prior = await client.query('SELECT action, payload_fingerprint, result FROM jerry_execution_control_requests WHERE owner_uid=$1 AND request_id=$2', [actorUid, requestId]);
    if (prior.rows[0]) {
      const record = prior.rows[0] as Record<string, unknown>;
      if (record.action !== action || record.payload_fingerprint !== fingerprint) throw new Error('Emergency-stop request ID was already used with a different action or payload.');
      const stored = record.result as SharedExecutionControl;
      await client.query('COMMIT');
      return { stopped: stored.stopped, epoch: stored.epoch, reason: stored.reason, updatedBy: stored.updatedBy, updatedAt: stored.updatedAt };
    }
    let result = current;
    if (current.stopped !== input.stopped || current.reason !== reason || current.updatedBy !== actorUid) {
      const updated = await client.query('UPDATE jerry_execution_control SET stopped=$1, epoch=epoch+1, reason=$2, updated_by=$3, updated_at=now() WHERE id=1 RETURNING stopped, epoch, reason, updated_by, updated_at', [input.stopped, reason, actorUid]);
      result = mapControl(updated.rows[0] as Record<string, unknown> | undefined);
      await client.query('INSERT INTO jerry_execution_control_audit(epoch, stopped, actor_uid, reason) VALUES($1,$2,$3,$4)', [result.epoch, result.stopped, actorUid, reason]);
    }
    await client.query('INSERT INTO jerry_execution_control_requests(owner_uid, request_id, action, payload_fingerprint, result) VALUES($1,$2,$3,$4,$5::jsonb)', [actorUid, requestId, action, fingerprint, JSON.stringify(result)]);
    await client.query('COMMIT'); return result;
  } catch (error) { try { await client.query('ROLLBACK'); } catch { /* preserve original error */ } throw error; }
  finally { client.release(); }
}
