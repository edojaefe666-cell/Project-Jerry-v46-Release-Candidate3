import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { getSharedApproval, type SharedHighImpactAction } from './approvalStore.ts';
import { PostgresTaskRepository } from './taskRepository.ts';
import { assertTaskExecutionSnapshotMatches } from '../lib/taskExecutionApproval.ts';
import type { Task } from '../lib/orchestration/model.ts';

export interface ClaimedTaskExecution {
  executionId: string;
  tenantId: string;
  taskId: string;
  ownerUserId: number;
  ownerUid: string;
  action: string;
  payload: Record<string, unknown>;
  payloadSha256: string;
  taskDefinitionSha256: string;
  approvalId: string;
  approvalReservationId: string;
  approvalScopeSha256: string;
  idempotencyKey: string;
  attemptNumber: number;
  fencingToken: string;
  stopEpoch: number;
  leaseToken: string;
  leaseExpiresAt: string;
}

export interface ClaimTaskExecutionOptions {
  workerId: string;
  leaseDurationMs?: number;
  now?: Date;
}

/**
 * Atomically claims one admitted execution. The execution-control row lock is
 * held only for this short database transaction; it is never held across provider
 * work. Owner stop may wait for this transaction, but not for a running provider.
 *
 * The returned lease token is a one-time secret. Only its SHA-256 digest is
 * persisted. A worker must revalidate task, payload and approval snapshots,
 * create a cancellation guard for stopEpoch, and use the idempotency key before
 * any external dispatch.
 */
export async function claimNextTaskExecution(
  pool: Pool,
  options: ClaimTaskExecutionOptions,
): Promise<ClaimedTaskExecution | null> {
  const workerId = options.workerId.trim();
  if (!workerId || workerId.length > 256) throw new Error('A valid worker identity is required.');
  const leaseDurationMs = options.leaseDurationMs ?? 30_000;
  if (!Number.isInteger(leaseDurationMs) || leaseDurationMs < 1_000 || leaseDurationMs > 300_000) {
    throw new Error('Task execution lease must be between 1 and 300 seconds.');
  }
  const now = options.now ?? new Date();
  if (!Number.isFinite(now.getTime())) throw new Error('A valid claim timestamp is required.');

  const client: PoolClient = await pool.connect();
  try {
    await client.query('BEGIN');
    const control = await client.query<{ stopped: boolean; epoch: string }>(
      'SELECT stopped, epoch FROM jerry_execution_control WHERE id=1 FOR SHARE',
    );
    if (control.rowCount !== 1 || control.rows[0].stopped) {
      await client.query('ROLLBACK');
      return null;
    }
    const stopEpoch = Number(control.rows[0].epoch);
    if (!Number.isSafeInteger(stopEpoch) || stopEpoch < 1) {
      throw new Error('Jerry execution-control epoch is invalid; refusing to claim work.');
    }

    const candidate = await client.query<{
      execution_id: string;
      tenant_id: string;
      task_id: string;
      owner_user_id: number;
      owner_uid: string;
      action: string;
      payload_json: Record<string, unknown>;
      payload_sha256: string;
      task_definition_sha256: string;
      approval_id: string;
      approval_reservation_id: string;
      approval_scope_sha256: string;
      idempotency_key: string;
      attempt_count: number;
      max_attempts: number;
    }>(
      `SELECT execution_id,tenant_id,task_id,owner_user_id,owner_uid,action,
              payload_json,payload_sha256,task_definition_sha256,approval_id,
              approval_reservation_id,approval_scope_sha256,idempotency_key,
              attempt_count,max_attempts
       FROM jerry_task_executions
       WHERE status='admitted' AND stop_epoch=$1 AND attempt_count < max_attempts
       ORDER BY created_at,execution_id
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
      [stopEpoch],
    );
    if (candidate.rowCount !== 1) {
      await client.query('COMMIT');
      return null;
    }
    const row = candidate.rows[0];
    if (!row.payload_json || Array.isArray(row.payload_json) || typeof row.payload_json !== 'object') {
      await client.query(
        `UPDATE jerry_task_executions
         SET status='reconciliation_required',failure_code='missing_immutable_payload',
             updated_at=now()
         WHERE execution_id=$1 AND status='admitted'`,
        [row.execution_id],
      );
      await client.query('COMMIT');
      return null;
    }

    const attemptNumber = row.attempt_count + 1;
    const leaseToken = randomUUID();
    const fencingTokenResult = await client.query<{ fencing_token: string }>(
      `UPDATE jerry_task_executions
       SET status='claimed',attempt_count=attempt_count+1,
           fencing_token=fencing_token+1,lease_token_sha256=$2,
           lease_expires_at=$3::timestamptz,started_at=COALESCE(started_at,$4::timestamptz),
           updated_at=$4::timestamptz
       WHERE execution_id=$1 AND status='admitted' AND stop_epoch=$5
       RETURNING fencing_token`,
      [
        row.execution_id,
        createHash('sha256').update(leaseToken).digest('hex'),
        new Date(now.getTime() + leaseDurationMs).toISOString(),
        now.toISOString(),
        stopEpoch,
      ],
    );
    if (fencingTokenResult.rowCount !== 1) throw new Error('Task execution claim lost its row lock unexpectedly.');
    const fencingToken = fencingTokenResult.rows[0].fencing_token;
    const attemptId = randomUUID();
    await client.query(
      `INSERT INTO jerry_task_execution_attempts
       (attempt_id,execution_id,tenant_id,attempt_number,fencing_token,status,worker_id,stop_epoch,started_at)
       VALUES($1,$2,$3,$4,$5,'claimed',$6,$7,$8::timestamptz)`,
      [attemptId,row.execution_id,row.tenant_id,attemptNumber,fencingToken,workerId,stopEpoch,now.toISOString()],
    );
    await client.query('COMMIT');
    return {
      executionId: row.execution_id,
      tenantId: row.tenant_id,
      taskId: row.task_id,
      ownerUserId: row.owner_user_id,
      ownerUid: row.owner_uid,
      action: row.action,
      payload: row.payload_json,
      payloadSha256: row.payload_sha256,
      taskDefinitionSha256: row.task_definition_sha256,
      approvalId: row.approval_id,
      approvalReservationId: row.approval_reservation_id,
      approvalScopeSha256: row.approval_scope_sha256,
      idempotencyKey: row.idempotency_key,
      attemptNumber,
      fencingToken,
      stopEpoch,
      leaseToken,
      leaseExpiresAt: new Date(now.getTime() + leaseDurationMs).toISOString(),
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export interface RenewTaskExecutionLeaseInput {
  executionId: string;
  workerId: string;
  leaseToken: string;
  fencingToken: string;
  stopEpoch: number;
  leaseDurationMs?: number;
}

/**
 * Renew an existing worker lease only while it is still current and unexpired.
 * The shared control row is locked only for this short transaction, allowing
 * emergency stop to serialize against renewal without holding a lock during I/O.
 * Returns the new expiry, or null when the worker has lost authority.
 */
export async function renewTaskExecutionLease(
  pool: Pool,
  input: RenewTaskExecutionLeaseInput,
): Promise<string | null> {
  const workerId = input.workerId.trim();
  if (!input.executionId || !workerId || workerId.length > 256 ||
      !input.leaseToken || input.leaseToken.length > 256 ||
      !/^[0-9]+$/.test(input.fencingToken) ||
      !Number.isSafeInteger(input.stopEpoch) || input.stopEpoch < 1) {
    throw new Error('A complete, valid task execution lease identity is required.');
  }
  const leaseDurationMs = input.leaseDurationMs ?? 30_000;
  if (!Number.isInteger(leaseDurationMs) || leaseDurationMs < 1_000 || leaseDurationMs > 300_000) {
    throw new Error('Task execution lease must be between 1 and 300 seconds.');
  }

  const client: PoolClient = await pool.connect();
  try {
    await client.query('BEGIN');
    const control = await client.query<{ stopped: boolean; epoch: string }>(
      'SELECT stopped, epoch FROM jerry_execution_control WHERE id=1 FOR SHARE',
    );
    if (control.rowCount !== 1 || control.rows[0].stopped ||
        Number(control.rows[0].epoch) !== input.stopEpoch) {
      await client.query('ROLLBACK');
      return null;
    }

    const renewed = await client.query<{ lease_expires_at: Date | string }>(
      `UPDATE jerry_task_executions
       SET lease_expires_at = clock_timestamp() + ($6::integer * interval '1 millisecond'),
           updated_at = clock_timestamp()
       WHERE execution_id=$1
         AND status IN ('claimed','executing')
         AND lease_token_sha256=$2
         AND fencing_token=$3::bigint
         AND stop_epoch=$4
         AND lease_expires_at > clock_timestamp()
         AND EXISTS (
           SELECT 1 FROM jerry_task_execution_attempts attempt
           WHERE attempt.execution_id=$1
             AND attempt.fencing_token=$3::bigint
             AND attempt.worker_id=$5
             AND attempt.stop_epoch=$4
             AND attempt.status IN ('claimed','started')
         )
       RETURNING lease_expires_at`,
      [
        input.executionId,
        createHash('sha256').update(input.leaseToken).digest('hex'),
        input.fencingToken,
        input.stopEpoch,
        workerId,
        leaseDurationMs,
      ],
    );
    if (renewed.rowCount !== 1) {
      await client.query('ROLLBACK');
      return null;
    }
    const expiry = renewed.rows[0].lease_expires_at;
    await client.query('COMMIT');
    return expiry instanceof Date ? expiry.toISOString() : new Date(expiry).toISOString();
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

const EXECUTABLE_APPROVAL_ACTIONS = new Set<SharedHighImpactAction>([
  'outgoing_payment', 'bitcoin_transfer', 'purchase', 'subscription',
  'contract', 'financial_commitment', 'confidential_external_share', 'high_impact_change',
]);

/**
 * Re-load and cryptographically re-check the tenant task and owner approval
 * from durable stores immediately before dispatch. A claim alone never grants
 * permission to call an external provider.
 */
export async function validateClaimedTaskExecutionSnapshot(
  pool: Pool,
  claim: ClaimedTaskExecution,
): Promise<Task> {
  if (!EXECUTABLE_APPROVAL_ACTIONS.has(claim.action as SharedHighImpactAction)) {
    throw new Error('Claimed task action is not in the explicitly approved action registry.');
  }
  const task = await new PostgresTaskRepository(pool).get(claim.taskId as Task['id'], claim.tenantId as Task['tenantId']);
  if (!task || task.id !== claim.taskId || task.tenantId !== claim.tenantId ||
      task.status !== 'queued' || task.authorizationId !== claim.approvalId) {
    throw new Error('Persisted task is missing, outside its tenant, not queued, or no longer bound to this approval.');
  }
  const approval = await getSharedApproval(claim.approvalId, claim.ownerUid);
  if (!approval) throw new Error('The owner-scoped task approval no longer exists.');
  assertTaskExecutionSnapshotMatches({
    task,
    ownerUid: claim.ownerUid,
    action: claim.action as SharedHighImpactAction,
    payload: claim.payload,
    payloadSha256: claim.payloadSha256,
    taskDefinitionSha256: claim.taskDefinitionSha256,
    approvalScopeSha256: claim.approvalScopeSha256,
    approval,
    reservationId: claim.approvalReservationId,
  });
  return task;
}

export interface BeginTaskExecutionInput {
  workerId: string;
  leaseToken: string;
  fencingToken: string;
}

/**
 * Atomically consume the reserved owner approval and move a still-live claim
 * into executing. Snapshot validation happens immediately before this short
 * transaction; SQL then rechecks stop epoch, lease, fence, attempt and approval
 * reservation to close the race before any provider adapter is called.
 *
 * This records authorization to begin; it does not dispatch a provider request.
 */
export async function beginTaskExecution(
  pool: Pool,
  claim: ClaimedTaskExecution,
  input: BeginTaskExecutionInput,
): Promise<boolean> {
  const workerId = input.workerId.trim();
  if (!workerId || workerId.length > 256 ||
      input.leaseToken !== claim.leaseToken ||
      input.fencingToken !== claim.fencingToken) {
    throw new Error('Worker identity and the exact claimed lease credentials are required.');
  }

  await validateClaimedTaskExecutionSnapshot(pool, claim);
  const client: PoolClient = await pool.connect();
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

    const approval = await client.query(
      `UPDATE jerry_security_approvals
       SET consumed_at=clock_timestamp(),reservation_id=NULL,reserved_at=NULL
       WHERE id=$1 AND owner_uid=$2 AND action=$3 AND status='approved'
         AND consumed_at IS NULL AND reservation_id=$4
         AND scope_hash=$5
         AND created_at >= clock_timestamp()-interval '15 minutes'
       RETURNING id`,
      [claim.approvalId,claim.ownerUid,claim.action,claim.approvalReservationId,claim.approvalScopeSha256],
    );
    if (approval.rowCount !== 1) {
      await client.query('ROLLBACK');
      return false;
    }

    const started = await client.query<{ tenant_id: string; attempt_count: number }>(
      `UPDATE jerry_task_executions
       SET status='executing',updated_at=clock_timestamp()
       WHERE execution_id=$1 AND tenant_id=$2 AND task_id=$3
         AND owner_uid=$4 AND approval_id=$5 AND approval_reservation_id=$6
         AND status='claimed' AND stop_epoch=$7
         AND fencing_token=$8::bigint
         AND lease_token_sha256=$9
         AND lease_expires_at > clock_timestamp()
       RETURNING tenant_id,attempt_count`,
      [
        claim.executionId,claim.tenantId,claim.taskId,claim.ownerUid,
        claim.approvalId,claim.approvalReservationId,claim.stopEpoch,
        claim.fencingToken,createHash('sha256').update(input.leaseToken).digest('hex'),
      ],
    );
    if (started.rowCount !== 1 || started.rows[0].attempt_count !== claim.attemptNumber) {
      await client.query('ROLLBACK');
      return false;
    }

    const attempt = await client.query(
      `SELECT 1 FROM jerry_task_execution_attempts
       WHERE execution_id=$1 AND tenant_id=$2 AND attempt_number=$3
         AND fencing_token=$4::bigint AND worker_id=$5
         AND stop_epoch=$6 AND status='claimed'`,
      [claim.executionId,claim.tenantId,claim.attemptNumber,claim.fencingToken,workerId,claim.stopEpoch],
    );
    if (attempt.rowCount !== 1) {
      await client.query('ROLLBACK');
      return false;
    }

    await client.query(
      `INSERT INTO jerry_task_execution_events
       (event_id,execution_id,tenant_id,attempt_number,fencing_token,event_type,worker_id,stop_epoch,details_json)
       VALUES($1,$2,$3,$4,$5,'execution_started',$6,$7,$8::jsonb)`,
      [randomUUID(),claim.executionId,claim.tenantId,claim.attemptNumber,
       claim.fencingToken,workerId,claim.stopEpoch,
       JSON.stringify({ approvalId: claim.approvalId, approvalConsumed: true })],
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
