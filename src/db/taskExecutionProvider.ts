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
}

export type TaskExecutionRunOutcome =
  | { status: 'succeeded'; externalReference: string }
  | { status: 'cancelled'; reason: string }
  | { status: 'failed'; reason: string }
  | { status: 'reconciliation_required'; reason: string };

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
  const parent = new AbortController();
  let guard: ExecutionCancellationGuard | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let providerInvoked = false;
  let dispatchRecorded = false;
  let heartbeatLost = false;

  const renew = async () => {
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

  try {
    const started = await beginTaskExecution(pool,claim,{
      workerId,leaseToken:claim.leaseToken,fencingToken:claim.fencingToken,
    });
    if (!started) return {status:'cancelled',reason:'Execution start guard rejected the claim.'};

    guard = await createExecutionCancellationGuard({
      admittedEpoch:claim.stopEpoch,
      readControl:async () => {
        const current = await readSharedExecutionControl(pool);
        return {stopped:current.stopped,epoch:current.epoch};
      },
      parentSignal:parent.signal,
    });
    const intervalMs = Math.max(500,Math.floor(leaseDurationMs/3));
    heartbeat = setInterval(() => { void renew(); },intervalMs);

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
    if (guard.signal.aborted || heartbeatLost) {
      return {status:'reconciliation_required',reason:'Execution authority was lost at the provider dispatch boundary.'};
    }

    providerInvoked = true;
    const receipt = await provider.execute({
      executionId:claim.executionId,idempotencyKey:claim.idempotencyKey,
      action:claim.action,payload:claim.payload,signal:guard.signal,
    });
    if (!receipt || typeof receipt.externalReference !== 'string' ||
        !receipt.externalReference.trim() || receipt.externalReference.length > 512) {
      throw new Error('Provider returned no valid stable external reference.');
    }
    const saved = await persistOutcome(pool,claim,workerId,{
      status:'succeeded',eventType:'execution_succeeded',
      externalReference:receipt.externalReference,
      result:receipt.result,
      details:{provider:providerName},
    });
    if (!saved) return {status:'reconciliation_required',reason:'Provider returned a receipt but the fenced durable completion write was rejected.'};
    return {status:'succeeded',externalReference:receipt.externalReference};
  } catch (error) {
    const confirmedNotAccepted = error instanceof ProviderConfirmedNotAcceptedError;
    if (!providerInvoked) {
      await persistOutcome(pool,claim,workerId,{
        status:'cancelled',eventType:'execution_cancelled',
        failureCode:safeFailureCode(error),
        details:{phase:dispatchRecorded ? 'dispatch_boundary_not_invoked' : 'before_dispatch'},
      }).catch(() => false);
      return {status:'cancelled',reason:error instanceof Error ? error.message : 'Execution cancelled before provider invocation.'};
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
    }).catch(() => false);
    return {
      status:'reconciliation_required',
      reason:saved
        ? 'Provider outcome is uncertain; automatic retry is prohibited pending reconciliation.'
        : 'Provider outcome is uncertain and durable reconciliation recording failed; operator investigation is required.',
    };
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    parent.abort(new Error('Execution worker finished.'));
    guard?.close();
  }
}
