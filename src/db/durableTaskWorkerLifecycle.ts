import type { Pool, PoolClient } from 'pg';
import { withPgTransaction } from './transaction.ts';
import {
  DURABLE_TASK_WORKER_LEASE_MS,
  durableTaskCanRetry,
  durableTaskRetryDelaySeconds,
} from './durableTaskWorkerPolicy.ts';

export interface DurableTaskQueueIdentity {
  ownerId: number;
  queueId: string;
  executionId: string;
  leaseOwner: string;
  stopEpoch: number;
}

export interface DurableTaskQueueEventIdentity {
  ownerId: number;
  queueId: string;
  executionId: string;
}

export async function withDurableTaskTransaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withPgTransaction(() => pool.connect(), work);
}

export async function appendDurableTaskQueueEvent(
  client: PoolClient,
  item: DurableTaskQueueEventIdentity,
  actorId: string,
  eventType: string,
  details: Record<string, unknown>,
): Promise<void> {
  await client.query(
    `INSERT INTO jerry_task_execution_queue_events
      (owner_id,queue_id,execution_id,actor_id,event_type,details_json,created_at)
     VALUES($1,$2,$3,$4,$5,$6::jsonb,now())`,
    [item.ownerId, item.queueId, item.executionId, actorId, eventType, JSON.stringify(details)],
  );
}

export interface ClaimDurableTaskQueueItemInput {
  executionKind: string;
  workerId: string;
  stopEpoch: number;
  leaseMilliseconds?: number;
}

export interface ClaimedDurableTaskQueueRow {
  row: Record<string, unknown>;
  attemptCount: number;
  maxAttempts: number;
  reclaimed: boolean;
}

/** Shared, kind-scoped claim primitive. Caller must hold the shared STOP lease and transaction. */
export async function claimDurableTaskQueueItem(
  client: PoolClient,
  input: ClaimDurableTaskQueueItemInput,
): Promise<ClaimedDurableTaskQueueRow | null> {
  const kind = input.executionKind;
  const leaseMilliseconds = input.leaseMilliseconds ?? DURABLE_TASK_WORKER_LEASE_MS;
  if (typeof kind !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/.test(kind) ||
      !input.workerId.trim() || !Number.isSafeInteger(input.stopEpoch) || input.stopEpoch < 0 ||
      !Number.isSafeInteger(leaseMilliseconds) || leaseMilliseconds < 1) {
    throw new Error('DURABLE_TASK_CLAIM_INPUT_INVALID: kind, worker, epoch and lease must be valid.');
  }
  const selected = await client.query(
    `SELECT q.*,u.uid AS owner_uid
       FROM jerry_task_execution_queue q
       JOIN users u ON u.id=q.owner_id
      WHERE q.execution_kind=$1 AND q.stop_epoch=$2
        AND q.attempt_count<q.max_attempts
        AND ((q.status IN ('queued','retry_wait') AND q.available_at<=now())
          OR (q.status='claimed' AND q.lease_expires_at<=now()))
      ORDER BY q.priority DESC,q.available_at ASC,q.created_at ASC
      LIMIT 1 FOR UPDATE OF q SKIP LOCKED`,
    [kind, input.stopEpoch],
  );
  if (selected.rows.length !== 1) return null;
  const row = selected.rows[0] as Record<string, unknown>;
  const reclaimed = row.status === 'claimed';
  const updated = await client.query(
    `UPDATE jerry_task_execution_queue
        SET status='claimed',lease_owner=$1,lease_expires_at=now()+($2::int * interval '1 millisecond'),
            heartbeat_at=now(),attempt_count=attempt_count+1,updated_at=now()
      WHERE owner_id=$3 AND queue_id=$4 AND execution_kind=$5 AND stop_epoch=$6
        AND execution_id=$7
      RETURNING attempt_count,max_attempts`,
    [input.workerId, leaseMilliseconds, row.owner_id, row.queue_id, kind, input.stopEpoch, row.execution_id],
  );
  if (updated.rowCount !== 1) {
    throw new Error('WORKER_CLAIM_RACE: queue item changed before claim.');
  }
  const attemptCount = Number(updated.rows[0].attempt_count);
  const maxAttempts = Number(updated.rows[0].max_attempts);
  if (!Number.isSafeInteger(attemptCount) || !Number.isSafeInteger(maxAttempts) ||
      attemptCount < 1 || maxAttempts < attemptCount) {
    throw new Error('DURABLE_TASK_CLAIM_COUNTERS_INVALID: claimed attempt counters are corrupt.');
  }
  const eventItem = {
    ownerId: Number(row.owner_id),
    queueId: String(row.queue_id),
    executionId: String(row.execution_id),
  };
  await appendDurableTaskQueueEvent(client, eventItem, input.workerId, reclaimed ? 'lease_reclaimed' : 'claimed', {
    attemptCount,
    leaseMilliseconds,
    stopEpoch: input.stopEpoch,
  });
  return { row, attemptCount, maxAttempts, reclaimed };
}

/** Lease renewal is conditional on owner, kind-independent queue identity, epoch and unexpired lease. */
export async function renewDurableTaskQueueLease(
  client: PoolClient,
  item: DurableTaskQueueIdentity,
  leaseMilliseconds = DURABLE_TASK_WORKER_LEASE_MS,
): Promise<boolean> {
  if (!Number.isSafeInteger(leaseMilliseconds) || leaseMilliseconds < 1) {
    throw new Error('DURABLE_TASK_LEASE_INVALID: lease duration must be a positive safe integer.');
  }
  const updated = await client.query(
    `UPDATE jerry_task_execution_queue
        SET heartbeat_at=now(),lease_expires_at=now()+($1::int * interval '1 millisecond'),updated_at=now()
      WHERE owner_id=$2 AND queue_id=$3 AND status='claimed' AND lease_owner=$4
        AND stop_epoch=$5 AND lease_expires_at>now() AND execution_id=$6
      RETURNING queue_id`,
    [leaseMilliseconds, item.ownerId, item.queueId, item.leaseOwner, item.stopEpoch, item.executionId],
  );
  if (updated.rowCount !== 1) return false;
  await appendDurableTaskQueueEvent(client, item, item.leaseOwner, 'heartbeat', { stopEpoch: item.stopEpoch });
  return true;
}

/** Locks and validates the canonical queue lease before kind-specific commit work. */
export async function lockDurableTaskQueueLease(
  client: PoolClient,
  item: DurableTaskQueueIdentity,
  currentStopEpoch: number,
): Promise<void> {
  const queue = await client.query(
    `SELECT status,lease_owner,stop_epoch,execution_id,(lease_expires_at > now()) AS lease_valid
       FROM jerry_task_execution_queue
      WHERE owner_id=$1 AND queue_id=$2 FOR UPDATE`,
    [item.ownerId, item.queueId],
  );
  const row = queue.rows[0];
  if (!row || row.status !== 'claimed' || row.lease_owner !== item.leaseOwner ||
      row.execution_id !== item.executionId ||
      Number(row.stop_epoch) !== currentStopEpoch || currentStopEpoch !== item.stopEpoch ||
      row.lease_valid !== true) {
    throw new Error('WORKER_LEASE_LOST: task lease is no longer owned by this worker.');
  }
}

export async function scheduleDurableTaskQueueRetry(
  client: PoolClient,
  item: DurableTaskQueueIdentity,
  errorMessage: string,
  attemptCount: number,
  maxAttempts: number,
  retryable = true,
): Promise<boolean> {
  if (!durableTaskCanRetry(retryable, attemptCount, maxAttempts)) return false;
  const seconds = durableTaskRetryDelaySeconds(attemptCount);
  const updated = await client.query(
    `UPDATE jerry_task_execution_queue
        SET status='retry_wait',available_at=now()+($1::int*interval '1 second'),
            lease_owner=NULL,lease_expires_at=NULL,heartbeat_at=NULL,last_error=$2,updated_at=now()
      WHERE owner_id=$3 AND queue_id=$4 AND status='claimed' AND lease_owner=$5 AND stop_epoch=$6
        AND execution_id=$7 AND lease_expires_at>now()`,
    [seconds, errorMessage, item.ownerId, item.queueId, item.leaseOwner, item.stopEpoch, item.executionId],
  );
  if (updated.rowCount !== 1) return false;
  await appendDurableTaskQueueEvent(client, item, item.leaseOwner, 'retry_scheduled', {
    error: errorMessage,
    backoffSeconds: seconds,
  });
  return true;
}

export async function completeDurableTaskQueueItem(
  client: PoolClient,
  item: DurableTaskQueueIdentity,
  result: unknown,
  verification: unknown,
): Promise<void> {
  const updated = await client.query(
    `UPDATE jerry_task_execution_queue
        SET status='completed',lease_owner=NULL,lease_expires_at=NULL,heartbeat_at=NULL,
            result_json=$1::jsonb,verification_json=$2::jsonb,completed_at=now(),updated_at=now(),last_error=NULL
      WHERE owner_id=$3 AND queue_id=$4 AND status='claimed' AND lease_owner=$5 AND stop_epoch=$6
        AND execution_id=$7`,
    [JSON.stringify(result), JSON.stringify(verification), item.ownerId, item.queueId, item.leaseOwner, item.stopEpoch, item.executionId],
  );
  if (updated.rowCount !== 1) {
    throw new Error('WORKER_LEASE_LOST: queue item changed before atomic completion.');
  }
  await appendDurableTaskQueueEvent(client, item, item.leaseOwner, 'verified', {
    verifierId: (verification as { verifierId?: unknown } | null)?.verifierId,
    evidenceDigest: (verification as { evidenceDigest?: unknown } | null)?.evidenceDigest,
  });
  await appendDurableTaskQueueEvent(client, item, item.leaseOwner, 'completed', {
    taskId: (result as { taskId?: unknown } | null)?.taskId,
    executionId: item.executionId,
  });
}

export async function failDurableTaskQueueItem(
  client: PoolClient,
  item: DurableTaskQueueIdentity,
  errorMessage: string,
): Promise<void> {
  const updated = await client.query(
    `UPDATE jerry_task_execution_queue
        SET status='failed',lease_owner=NULL,lease_expires_at=NULL,heartbeat_at=NULL,
            last_error=$1,updated_at=now()
      WHERE owner_id=$2 AND queue_id=$3 AND status='claimed' AND lease_owner=$4 AND stop_epoch=$5
        AND execution_id=$6 AND lease_expires_at>now()`,
    [errorMessage, item.ownerId, item.queueId, item.leaseOwner, item.stopEpoch, item.executionId],
  );
  if (updated.rowCount !== 1) {
    throw new Error('WORKER_LEASE_LOST: queue item changed before terminal failure.');
  }
  await appendDurableTaskQueueEvent(client, item, item.leaseOwner, 'failed', {
    error: errorMessage,
    retriesExhausted: true,
  });
}


export interface StaleStopEpochQueueRow {
  owner_id: number;
  queue_id: string;
  execution_id: string;
  task_id: string;
  stop_epoch: number;
}

/** Fence every stale queue row before any kind-specific interruption projection runs. */
export async function blockStaleDurableTaskQueueItems(
  client: PoolClient,
  currentStopEpoch: number,
  executionKind?: string,
): Promise<StaleStopEpochQueueRow[]> {
  if (!Number.isSafeInteger(currentStopEpoch) || currentStopEpoch < 0) {
    throw new Error('DURABLE_TASK_STOP_EPOCH_INVALID: current STOP epoch must be a non-negative safe integer.');
  }
  if (executionKind !== undefined && !/^[a-z][a-z0-9_]{0,63}$/.test(executionKind)) {
    throw new Error('DURABLE_TASK_KIND_INVALID: recovery execution kind must be canonical.');
  }
  const kindFilter = executionKind === undefined ? '' : ' AND execution_kind=$2';
  const values = executionKind === undefined ? [currentStopEpoch] : [currentStopEpoch, executionKind];
  const result = await client.query(
    `UPDATE jerry_task_execution_queue
        SET status='blocked',lease_owner=NULL,lease_expires_at=NULL,heartbeat_at=NULL,
            last_error='shared_stop_epoch_changed',updated_at=now()
      WHERE stop_epoch<>$1 AND status IN ('queued','retry_wait','claimed')${kindFilter}
      RETURNING owner_id,queue_id,execution_id,task_id,stop_epoch`,
    values,
  );
  return result.rows as StaleStopEpochQueueRow[];
}

export interface ExpiredDurableTaskQueueRow {
  owner_id: number;
  queue_id: string;
  execution_id: string;
  task_id: string;
  owner_uid: string;
  lease_owner: string;
  stop_epoch: number;
}

/** Lock exhausted expired claims so only one worker performs their terminal projection. */
export async function lockExpiredDurableTaskQueueItems(
  client: PoolClient,
  executionKind?: string,
): Promise<ExpiredDurableTaskQueueRow[]> {
  if (executionKind !== undefined && !/^[a-z][a-z0-9_]{0,63}$/.test(executionKind)) {
    throw new Error('DURABLE_TASK_KIND_INVALID: recovery execution kind must be canonical.');
  }
  const kindFilter = executionKind === undefined ? '' : ' AND q.execution_kind=$1';
  const values = executionKind === undefined ? [] : [executionKind];
  const result = await client.query(
    `SELECT q.owner_id,q.queue_id,q.execution_id,q.task_id,q.lease_owner,q.stop_epoch,u.uid AS owner_uid
       FROM jerry_task_execution_queue q
       JOIN users u ON u.id=q.owner_id
      WHERE q.status='claimed' AND q.lease_expires_at<=now()
        AND q.attempt_count>=q.max_attempts${kindFilter}
      FOR UPDATE OF q SKIP LOCKED`,
    values,
  );
  return result.rows as ExpiredDurableTaskQueueRow[];
}

/** Mark an exhausted expired claim failed, fenced by its original owner and STOP epoch. */
export async function failExpiredDurableTaskQueueItem(
  client: PoolClient,
  item: DurableTaskQueueIdentity,
  actorId: string,
  reason: string,
): Promise<void> {
  const updated = await client.query(
    `UPDATE jerry_task_execution_queue
        SET status='failed',lease_owner=NULL,lease_expires_at=NULL,heartbeat_at=NULL,
            last_error=$1,updated_at=now()
      WHERE owner_id=$2 AND queue_id=$3 AND status='claimed' AND lease_owner=$4
        AND stop_epoch=$5 AND lease_expires_at<=now() AND attempt_count>=max_attempts
        AND execution_id=$6`,
    [reason, item.ownerId, item.queueId, item.leaseOwner, item.stopEpoch, item.executionId],
  );
  if (updated.rowCount !== 1) {
    throw new Error('WORKER_LEASE_LOST: expired queue item changed before terminal failure.');
  }
  await appendDurableTaskQueueEvent(client, item, actorId, 'failed', {
    reason,
    retriesExhausted: true,
  });
}


export interface DurableTaskQueueFailureState {
  status: string;
  lease_owner: string | null;
  lease_valid: boolean;
  attempt_count: number;
  max_attempts: number;
}

/** Lock the exact queue row before the domain layer chooses retry or terminal projection. */
export async function lockDurableTaskQueueFailureState(
  client: PoolClient,
  ownerId: number,
  queueId: string,
): Promise<DurableTaskQueueFailureState | null> {
  const result = await client.query(
    `SELECT status,lease_owner,(lease_expires_at > now()) AS lease_valid,attempt_count,max_attempts
       FROM jerry_task_execution_queue
      WHERE owner_id=$1 AND queue_id=$2 FOR UPDATE`,
    [ownerId, queueId],
  );
  const row = result.rows[0] as DurableTaskQueueFailureState | undefined;
  return row ?? null;
}


/** Run shared STOP-epoch queue fencing and append its event after the kind projection. */
export async function processStaleDurableTaskQueueItems(
  client: PoolClient,
  currentStopEpoch: number,
  actorId: string,
  projectInterruption: (row: StaleStopEpochQueueRow) => Promise<void>,
  executionKind?: string,
): Promise<number> {
  const rows = await blockStaleDurableTaskQueueItems(client, currentStopEpoch, executionKind);
  for (const row of rows) {
    const item = {
      ownerId: Number(row.owner_id),
      queueId: String(row.queue_id),
      executionId: String(row.execution_id),
    };
    await projectInterruption(row);
    await appendDurableTaskQueueEvent(client, item, actorId, 'blocked', {
      reason: 'shared_stop_epoch_changed',
      currentStopEpoch,
    });
  }
  return rows.length;
}

/** Run shared exhausted-lease recovery; only the kind-specific projection is injected. */
export async function processExpiredDurableTaskQueueItems(
  client: PoolClient,
  actorId: string,
  reason: string,
  projectInterruption: (row: ExpiredDurableTaskQueueRow) => Promise<void>,
  executionKind?: string,
): Promise<number> {
  const rows = await lockExpiredDurableTaskQueueItems(client, executionKind);
  for (const row of rows) {
    const item: DurableTaskQueueIdentity = {
      ownerId: Number(row.owner_id),
      queueId: String(row.queue_id),
      executionId: String(row.execution_id),
      leaseOwner: String(row.lease_owner),
      stopEpoch: Number(row.stop_epoch),
    };
    await projectInterruption(row);
    await failExpiredDurableTaskQueueItem(client, item, actorId, reason);
  }
  return rows.length;
}
