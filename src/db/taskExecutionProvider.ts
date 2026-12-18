import { randomUUID, createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  createExecutionCancellationGuard,
  type ExecutionCancellationGuard,
} from './executionCancellation.ts';
import {
  beginTaskExecution,
  renewTaskExecutionLease,
  type ClaimedTaskExecution,
} from './taskExecutionWorker.ts';
import { readSharedExecutionControl } from './executionControl.ts';
import { releaseSharedApprovalReservationInTransaction } from './approvalStore.ts';
import type { Task } from '../lib/orchestration/model.ts';

export interface TaskExecutionProviderRequest {
  executionId: string;
  idempotencyKey: string;
  action: string;
  payload: Record<string, unknown>;
  signal: AbortSignal;
}

export interface TaskExecutionProviderReceipt {
  /** Stable provider-side receipt/reference, never a credential or payment secret. */
  externalReference: string;
  /** JSON-safe, non-secret outcome metadata. */
  result?: Record<string, unknown>;
}

export interface TaskExecutionProvider {
  /** Must pass idempotencyKey to the provider's native idempotency facility. */
  execute(request: TaskExecutionProviderRequest): Promise<TaskExecutionProviderReceipt>;
}

export class ProviderConfirmedNotAcceptedError extends Error {
  readonly providerConfirmedNotAccepted = true;
  constructor(message = 'Provider explicitly confirmed that it did not accept the request.') {
    super(message);
    this.name = 'ProviderConfirmedNotAcceptedError';
  }
}

export interface RunClaimedTaskExecutionInput {
  pool: Pool;
  claim: ClaimedTaskExecution;
  workerId: string;
  providerName: string;
  provider: TaskExecutionProvider;
  leaseDurationMs?: number;
  /** Hard upper bound for one provider call, even when its adapter ignores cancellation. */
  providerTimeoutMs?: number;
}

export type TaskExecutionRunOutcome =
  | { status: 'succeeded'; externalReference: string }
  | { status: 'cancelled'; reason: string }
  | { status: 'failed'; reason: string }
  | { status: 'reconciliation_required'; reason: string };

export interface ProviderExecutionDeadline {
  signal: AbortSignal;
  close: () => void;
}

/**
 * Compose owner/lease cancellation with a hard local deadline. This bounds
 * Jerry's wait even when an adapter ignores AbortSignal; it cannot prove the
 * remote provider stopped, so a post-dispatch timeout remains uncertain.
 */
export function createProviderExecutionDeadline(
  parentSignal: AbortSignal,
  timeoutMs: number,
): ProviderExecutionDeadline {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 300_000) {
    throw new Error('Provider execution timeout must be between 1 and 300 seconds.');
  }
  const controller = new AbortController();
  const abortFromParent = () => controller.abort(
    parentSignal.reason instanceof Error ? parentSignal.reason : new Error('Provider execution cancelled.'),
  );
  parentSignal.addEventListener('abort', abortFromParent, { once: true });
  if (parentSignal.aborted) abortFromParent();
  const timer = setTimeout(() => {
    const error = new Error('Provider execution deadline exceeded; external outcome is uncertain.');
    error.name = 'ProviderDeadlineExceededError';
    controller.abort(error);
  }, timeoutMs);
  return {
    signal: controller.signal,
    close: () => {
      clearTimeout(timer);
      parentSignal.removeEventListener('abort', abortFromParent);
    },
  };
}

export interface SingleFlightHeartbeat {
  tick: () => void;
  stop: () => Promise<void>;
}

/** Serialize asynchronous lease renewals and wait for the active renewal on shutdown. */
export function createSingleFlightHeartbeat(renew: () => Promise<void>): SingleFlightHeartbeat {
  let stopped = false;
  let inFlight: Promise<void> | undefined;
  return {
    tick: () => {
      if (stopped || inFlight) return;
      inFlight = Promise.resolve().then(renew).finally(() => { inFlight = undefined; });
    },
    stop: async () => {
      stopped = true;
      await inFlight;
    },
  };
}

const RESULT_MAX_BYTES = 16 * 1024;
const RESULT_MAX_DEPTH = 6;
const RESULT_MAX_ARRAY_ITEMS = 100;
const RESULT_MAX_STRING_LENGTH = 2_000;
const SENSITIVE_RESULT_KEY = /(?:secret|token|password|credential|authorization|api.?key|private.?key|seed.?phrase|access.?key)/i;

/** Reject provider metadata that could leak credentials or overwhelm durable storage. */
export function validateProviderResultMetadata(value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error('Provider result metadata must be a plain JSON object.');
  }
  const visit = (item: unknown, depth: number): unknown => {
    if (depth > RESULT_MAX_DEPTH) throw new Error('Provider result metadata exceeds the maximum nesting depth.');
    if (item === null || typeof item === 'boolean') return item;
    if (typeof item === 'string') {
      if (item.length > RESULT_MAX_STRING_LENGTH) throw new Error('Provider result metadata contains an oversized string.');
      return item;
    }
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) throw new Error('Provider result metadata contains a non-finite number.');
      return item;
    }
    if (Array.isArray(item)) {
      if (item.length > RESULT_MAX_ARRAY_ITEMS) throw new Error('Provider result metadata contains an oversized array.');
      return item.map(entry => visit(entry, depth + 1));
    }
    if (!item || typeof item !== 'object' || Object.getPrototypeOf(item) !== Object.prototype) {
      throw new Error('Provider result metadata must contain only JSON-safe values.');
    }
    const output: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(item)) {
      if (SENSITIVE_RESULT_KEY.test(key)) throw new Error('Provider result metadata contains a prohibited sensitive field.');
      output[key] = visit(child, depth + 1);
    }
    return output;
  };
  const safe = visit(value, 0) as Record<string, unknown>;
  if (Buffer.byteLength(JSON.stringify(safe), 'utf8') > RESULT_MAX_BYTES) {
    throw new Error('Provider result metadata exceeds the durable size limit.');
  }
  return safe;
}

/**
 * Stop waiting when execution authority is revoked, even if an adapter ignores
 * AbortSignal. The underlying provider promise is still observed so a late
 * rejection cannot become unhandled. A late receipt is deliberately ignored:
 * after cancellation the caller must quarantine the outcome for reconciliation.
 */
export async function awaitProviderResultOrAbort<T>(
  operation: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  if (signal.aborted) {
    throw signal.reason instanceof Error
      ? signal.reason
      : new Error('Provider operation was aborted.');
  }

  return await new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (complete: () => void) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', onAbort);
      complete();
    };
    const onAbort = () => finish(() => reject(
      signal.reason instanceof Error
        ? signal.reason
        : new Error('Provider operation was aborted.'),
    ));

    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(operation).then(
      value => finish(() => resolve(value)),
      error => finish(() => reject(error)),
    );
    // Close the race between the initial check and listener registration.
    if (signal.aborted) onAbort();
  });
}

function safeFailureCode(error: unknown): string {
  const raw = error instanceof Error ? error.name : 'provider_error';
  return raw.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 100) || 'provider_error';
}

async function appendLifecycleEvent(
  client: PoolClient,
  claim: ClaimedTaskExecution,
  workerId: string,
  eventType: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  await client.query(
    `INSERT INTO jerry_task_execution_events
     (event_id,execution_id,tenant_id,attempt_number,fencing_token,event_type,worker_id,stop_epoch,details_json)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
    [randomUUID(),claim.executionId,claim.tenantId,claim.attemptNumber,
     claim.fencingToken,eventType,workerId,claim.stopEpoch,JSON.stringify(details)],
  );
}

/** Persist the dispatch boundary immediately before calling the provider. */
async function recordProviderDispatchStarted(
  pool: Pool,
  claim: ClaimedTaskExecution,
  workerId: string,
  providerName: string,
): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const control = await client.query<{ stopped: boolean; epoch: string }>(
      'SELECT stopped,epoch FROM jerry_execution_control WHERE id=1 FOR SHARE',
    );
    if (control.rowCount !== 1 || control.rows[0].stopped ||
        Number(control.rows[0].epoch) !== claim.stopEpoch) {
      await client.query('ROLLBACK');
      return false;
    }
    const live = await client.query(
      `SELECT 1 FROM jerry_task_executions
       WHERE execution_id=$1 AND tenant_id=$2 AND status='executing'
         AND fencing_token=$3::bigint AND stop_epoch=$4
         AND lease_token_sha256=$5 AND lease_expires_at > clock_timestamp()
       FOR UPDATE`,
      [claim.executionId,claim.tenantId,claim.fencingToken,claim.stopEpoch,
       createHash('sha256').update(claim.leaseToken).digest('hex')],
    );
    if (live.rowCount !== 1) {
      await client.query('ROLLBACK');
      return false;
    }
    await appendLifecycleEvent(client,claim,workerId,'provider_dispatch_started',{provider:providerName});
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Cancel a still-claimed execution when owner stop/epoch prevents it starting. */
async function cancelClaimedBeforeStart(
  pool: Pool,
  claim: ClaimedTaskExecution,
  workerId: string,
  failureCode: string,
): Promise<boolean> {
  // beginTaskExecution rolls back approval consumption when its stop/epoch
  // guard rejects. Release only after the exact claim is cancelled, in this
  // same transaction, so an active claim can never lose its reservation.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const changed = await client.query(
      `UPDATE jerry_task_executions
       SET status='cancelled',failure_code=$6,
           lease_token_sha256=NULL,lease_expires_at=NULL,
           finished_at=clock_timestamp(),updated_at=clock_timestamp()
       WHERE execution_id=$1 AND tenant_id=$2 AND status='claimed'
         AND fencing_token=$3::bigint AND stop_epoch=$4
         AND lease_token_sha256=$5 AND lease_expires_at > clock_timestamp()
       RETURNING execution_id`,
      [claim.executionId,claim.tenantId,claim.fencingToken,claim.stopEpoch,
       createHash('sha256').update(claim.leaseToken).digest('hex'),failureCode],
    );
    if (changed.rowCount !== 1) {
      await client.query('ROLLBACK');
      return false;
    }
    const released = await releaseSharedApprovalReservationInTransaction(
      client,claim.approvalId,claim.ownerUid,claim.approvalReservationId,
    );
    if (!released) {
      throw new Error('Pre-start cancellation could not release its exact unconsumed approval reservation.');
    }
    await appendLifecycleEvent(client,claim,workerId,'execution_cancelled',{
      phase:'before_execution_start',failureCode,
    });
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Store a known outcome using the current fencing token. Completion is allowed
 * after emergency stop so a provider receipt already received is not discarded;
 * stale workers still cannot overwrite a newer attempt.
 */
async function persistOutcome(
  pool: Pool,
  claim: ClaimedTaskExecution,
  workerId: string,
  outcome: {
    status: 'succeeded' | 'failed' | 'cancelled' | 'reconciliation_required';
    eventType: string;
    failureCode?: string;
    externalReference?: string;
    result?: Record<string, unknown>;
    details?: Record<string, unknown>;
  },
): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const changed = await client.query(
      `UPDATE jerry_task_executions
       SET status=$6,
           external_reference=$7,
           result_json=$8::jsonb,
           failure_code=$9,
           lease_token_sha256=NULL,
           lease_expires_at=NULL,
           finished_at=CASE WHEN $6 IN ('succeeded','failed','cancelled')
                            THEN clock_timestamp() ELSE NULL END,
           updated_at=clock_timestamp()
       WHERE execution_id=$1 AND tenant_id=$2
         AND status='executing' AND fencing_token=$3::bigint
         AND stop_epoch=$4 AND lease_token_sha256=$5
         AND lease_expires_at > clock_timestamp()
       RETURNING execution_id`,
      [claim.executionId,claim.tenantId,claim.fencingToken,claim.stopEpoch,
       createHash('sha256').update(claim.leaseToken).digest('hex'),
       outcome.status,outcome.externalReference ?? null,
       JSON.stringify(outcome.result ?? null),outcome.failureCode ?? null],
    );
    if (changed.rowCount !== 1) {
      await client.query('ROLLBACK');
      return false;
    }
    await appendLifecycleEvent(client,claim,workerId,outcome.eventType,{
      ...(outcome.details ?? {}),
      ...(outcome.externalReference ? { externalReference: outcome.externalReference } : {}),
    });

    // Keep the canonical task aligned with the immutable execution outcome.
    // Success advances only to verifying: completion still requires the
    // separate acceptance/verification workflow. Uncertain outcomes remain
    // quarantined as recovery_required and are never treated as failures
    // eligible for automatic retry.
    const taskRow = await client.query<{ task_json: Task | string; version: number; status: string }>(
      `SELECT task_json,version,status
       FROM jerry_tasks
       WHERE task_id=$1 AND tenant_id=$2
       FOR UPDATE`,
      [claim.taskId,claim.tenantId],
    );
    if (taskRow.rowCount !== 1 || taskRow.rows[0].status !== 'executing') {
      throw new Error('Canonical task is not executing while its execution outcome is being persisted.');
    }
    const currentTask = typeof taskRow.rows[0].task_json === 'string'
      ? JSON.parse(taskRow.rows[0].task_json) as Task
      : taskRow.rows[0].task_json;
    if (!currentTask || currentTask.entityType !== 'task' ||
        currentTask.id !== claim.taskId || currentTask.tenantId !== claim.tenantId ||
        currentTask.status !== 'executing' ||
        currentTask.version !== Number(taskRow.rows[0].version)) {
      throw new Error('Canonical task snapshot is inconsistent with the execution outcome.');
    }
    const nextStatus: Task['status'] = outcome.status === 'succeeded'
      ? 'verifying'
      : outcome.status === 'failed'
        ? 'failed'
        : outcome.status === 'cancelled'
          ? 'interrupted'
          : 'recovery_required';
    const transitionAt = new Date().toISOString() as Task['updatedAt'];
    const failure = outcome.status === 'succeeded' ? null : {
      code: outcome.failureCode ?? outcome.status,
      message: outcome.status === 'reconciliation_required'
        ? 'External outcome is uncertain; owner review and reconciliation are required.'
        : outcome.status === 'cancelled'
          ? 'Execution was cancelled before a confirmed successful outcome.'
          : 'The provider confirmed that the requested action was not accepted.',
      retryable: false,
      occurredAt: transitionAt,
    };
    const nextTask: Task = {
      ...currentTask,
      status: nextStatus,
      version: currentTask.version + 1,
      updatedAt: transitionAt as Task['updatedAt'],
      failure,
      ...(outcome.status === 'succeeded'
        ? { resultSummary: 'Provider returned a stable receipt; independent verification is required.' }
        : {}),
    };
    const taskUpdated = await client.query(
      `UPDATE jerry_tasks
       SET status=$3,version=$4,task_json=$5::jsonb,updated_at=$6
       WHERE task_id=$1 AND tenant_id=$2 AND version=$7 AND status='executing'`,
      [claim.taskId,claim.tenantId,nextStatus,nextTask.version,JSON.stringify(nextTask),
       transitionAt,currentTask.version],
    );
    if (taskUpdated.rowCount !== 1) {
      throw new Error('Canonical task changed while persisting execution outcome; transaction rolled back.');
    }
    await client.query(
      `INSERT INTO jerry_task_transition_audit
       (tenant_id,task_id,task_version,actor_id,action,from_status,to_status,occurred_at,reason)
       VALUES($1,$2,$3,$4,'task.execution_outcome','executing',$5,$6,$7)`,
      [claim.tenantId,claim.taskId,nextTask.version,workerId,nextStatus,transitionAt,
       outcome.status === 'succeeded'
         ? 'Provider receipt recorded; task awaits independent verification'
         : outcome.status === 'reconciliation_required'
           ? 'Provider outcome is uncertain; task moved to owner recovery review'
           : outcome.status === 'cancelled'
             ? 'Execution cancelled without a confirmed successful outcome'
             : 'Provider confirmed non-acceptance'],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function runClaimedTaskExecution(
  input: RunClaimedTaskExecutionInput,
): Promise<TaskExecutionRunOutcome> {
  const { pool,claim,provider,providerName } = input;
  const workerId = input.workerId.trim();
  if (!workerId || workerId.length > 256 ||
      !providerName.trim() || providerName.length > 128 ||
      typeof provider?.execute !== 'function') {
    throw new Error('A worker identity, provider name, and provider adapter are required.');
  }
  const leaseDurationMs = input.leaseDurationMs ?? 30_000;
  if (!Number.isInteger(leaseDurationMs) || leaseDurationMs < 1_000 || leaseDurationMs > 300_000) {
    throw new Error('Task execution lease must be between 1 and 300 seconds.');
  }
  const providerTimeoutMs = input.providerTimeoutMs ?? 60_000;
  if (!Number.isInteger(providerTimeoutMs) || providerTimeoutMs < 1_000 || providerTimeoutMs > 300_000) {
    throw new Error('Provider execution timeout must be between 1 and 300 seconds.');
  }
  const parent = new AbortController();
  let guard: ExecutionCancellationGuard | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let heartbeatController: SingleFlightHeartbeat | undefined;
  let providerInvoked = false;
  let dispatchRecorded = false;
  let heartbeatLost = false;

  const renewOnce = async () => {
    try {
      const expiry = await renewTaskExecutionLease(pool,{
        executionId:claim.executionId,workerId,leaseToken:claim.leaseToken,
        fencingToken:claim.fencingToken,stopEpoch:claim.stopEpoch,leaseDurationMs,
      });
      if (!expiry) {
        heartbeatLost = true;
        parent.abort(new Error('Execution lease lost; provider operation must stop.'));
      }
    } catch {
      heartbeatLost = true;
      parent.abort(new Error('Execution lease could not be verified; provider operation must stop.'));
    }
  };
  // Single-flight renewal prevents slow database calls from overlapping and
  // waits for the active renewal before the worker finalizes its durable state.
  heartbeatController = createSingleFlightHeartbeat(renewOnce);
  const stopHeartbeat = async () => {
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = undefined;
    await heartbeatController?.stop();
  };

  try {
    let started: boolean;
    try {
      started = await beginTaskExecution(pool,claim,{
        workerId,leaseToken:claim.leaseToken,fencingToken:claim.fencingToken,
      });
    } catch (error) {
      // Snapshot validation can fail before beginTaskExecution opens its
      // transaction (for example, owner revocation or superseded scope).
      // Cancel the still-claimed execution and release its exact reservation
      // rather than leaving a live claim stranded until lease expiry.
      const cancelled = await cancelClaimedBeforeStart(
        pool,claim,workerId,safeFailureCode(error),
      ).catch(() => false);
      if (cancelled) {
        return {
          status:'cancelled',
          reason:error instanceof Error ? error.message : 'Owner authorization is no longer valid.',
        };
      }
      throw error;
    }
    if (!started) {
      await cancelClaimedBeforeStart(pool,claim,workerId,'execution_start_guard_rejected')
        .catch(() => false);
      return {status:'cancelled',reason:'Execution start guard rejected the claim; no provider request was sent.'};
    }

    guard = await createExecutionCancellationGuard({
      admittedEpoch:claim.stopEpoch,
      readControl:async () => {
        const current = await readSharedExecutionControl(pool);
        return {stopped:current.stopped,epoch:current.epoch};
      },
      parentSignal:parent.signal,
    });
    const intervalMs = Math.max(500,Math.floor(leaseDurationMs/3));
    heartbeat = setInterval(() => heartbeatController?.tick(),intervalMs);

    await guard.assertCurrent();
    dispatchRecorded = await recordProviderDispatchStarted(pool,claim,workerId,providerName);
    if (!dispatchRecorded) {
      await persistOutcome(pool,claim,workerId,{
        status:'cancelled',eventType:'execution_cancelled',
        failureCode:'stop_or_lease_guard_rejected',
        details:{phase:'before_provider_dispatch'},
      });
      return {status:'cancelled',reason:'Emergency stop, epoch, or lease guard rejected provider dispatch.'};
    }
    await guard.assertCurrent();
    // Close the final cooperative-cancellation race before marking the
    // provider as invoked. If authority was lost, the catch path records a
    // cancellation (or reports reconciliation if the lease can no longer be
    // fenced); it must never call the adapter with an already-aborted signal.
    if (guard.signal.aborted || heartbeatLost) {
      throw guard.signal.reason instanceof Error
        ? guard.signal.reason
        : new Error('Execution authority was lost before provider invocation.');
    }

    providerInvoked = true;
    const deadline = createProviderExecutionDeadline(guard.signal,providerTimeoutMs);
    let receipt: TaskExecutionProviderReceipt;
    try {
      const providerOperation = provider.execute({
        executionId:claim.executionId,idempotencyKey:claim.idempotencyKey,
        action:claim.action,payload:claim.payload,signal:deadline.signal,
      });
      // Do not let a non-cooperative adapter pin the worker forever. This only
      // stops Jerry waiting; it cannot prove the remote operation was cancelled.
      // The catch path therefore records reconciliation_required after dispatch.
      receipt = await awaitProviderResultOrAbort(providerOperation,deadline.signal);
    } finally {
      deadline.close();
    }
    if (!receipt || typeof receipt.externalReference !== 'string' ||
        !receipt.externalReference.trim() || receipt.externalReference.length > 512) {
      throw new Error('Provider returned no valid stable external reference.');
    }
    await stopHeartbeat();
    let result: Record<string, unknown> | undefined;
    let resultMetadataRejected = false;
    try {
      result = validateProviderResultMetadata(receipt.result);
    } catch {
      // The provider receipt is authoritative for the action outcome. Reject
      // unsafe metadata without misclassifying a confirmed action as uncertain.
      resultMetadataRejected = true;
    }
    const saved = await persistOutcome(pool,claim,workerId,{
      status:'succeeded',eventType:'execution_succeeded',
      externalReference:receipt.externalReference,
      result,
      details:{provider:providerName,resultMetadataRejected},
    }).catch(error => {
      // Surface the underlying SQL failure only in the disposable integration
      // test harness; production callers retain the fail-closed outcome.
      if (process.env.JERRY_TASK_EXECUTION_TEST_DATABASE === '1') throw error;
      return false;
    });
    if (!saved) return {status:'reconciliation_required',reason:'Provider returned a receipt but the fenced durable completion write was rejected.'};
    return {status:'succeeded',externalReference:receipt.externalReference};
  } catch (error) {
    const confirmedNotAccepted = error instanceof ProviderConfirmedNotAcceptedError;
    await stopHeartbeat();
    if (!providerInvoked) {
      const saved = await persistOutcome(pool,claim,workerId,{
        status:'cancelled',eventType:'execution_cancelled',
        failureCode:safeFailureCode(error),
        details:{phase:dispatchRecorded ? 'dispatch_boundary_not_invoked' : 'before_dispatch'},
      }).catch(() => false);
      return saved
        ? {status:'cancelled',reason:error instanceof Error ? error.message : 'Execution cancelled before provider invocation.'}
        : {status:'reconciliation_required',reason:`Provider was not invoked, but durable cancellation failed with the current lease: ${error instanceof Error ? error.message : 'unknown worker error'}`};
    }
    if (confirmedNotAccepted) {
      const saved = await persistOutcome(pool,claim,workerId,{
        status:'failed',eventType:'execution_failed',
        failureCode:'provider_confirmed_not_accepted',
        details:{provider:providerName},
      }).catch(() => false);
      return saved
        ? {status:'failed',reason:error.message}
        : {status:'reconciliation_required',reason:'Provider denied acceptance but durable outcome could not be recorded.'};
    }
    const saved = await persistOutcome(pool,claim,workerId,{
      status:'reconciliation_required',eventType:'reconciliation_required',
      failureCode:safeFailureCode(error),
      details:{provider:providerName,dispatchStarted:true,heartbeatLost},
    }).catch(persistenceError => {
      // Preserve diagnostics in disposable PostgreSQL tests without exposing
      // database errors through production task outcomes.
      if (process.env.JERRY_TASK_EXECUTION_TEST_DATABASE === '1') throw persistenceError;
      return false;
    });
    return {
      status:'reconciliation_required',
      reason:saved
        ? 'Provider outcome is uncertain; automatic retry is prohibited pending reconciliation.'
        : 'Provider outcome is uncertain and durable reconciliation recording failed; operator investigation is required.',
    };
  } finally {
    await stopHeartbeat();
    parent.abort(new Error('Execution worker finished.'));
    guard?.close();
  }
}
