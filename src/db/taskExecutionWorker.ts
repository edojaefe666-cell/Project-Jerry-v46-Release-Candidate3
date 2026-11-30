import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { consumeReservedApprovalInTransaction, getSharedApproval, releaseSharedApprovalReservationInTransaction, type SharedHighImpactAction } from './approvalStore.ts';
import { PostgresTaskRepository } from './taskRepository.ts';
import { assertTaskExecutionSnapshotMatches, buildTaskExecutionApprovalScope } from '../lib/taskExecutionApproval.ts';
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
  /** Restrict claims to actions with exactly one configured provider. */
  allowedActions?: readonly string[];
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
  if (options.allowedActions !== undefined &&
      (!Array.isArray(options.allowedActions) ||
       options.allowedActions.some(action => typeof action !== 'string' || !action.trim() || action.length > 128) ||
       new Set(options.allowedActions).size !== options.allowedActions.length)) {
    throw new Error('Worker claim action allowlist must contain unique, bounded action names.');
  }
  if (options.allowedActions && options.allowedActions.length === 0) return null;

  // Worker polling is also the lease-recovery trigger after process restarts.
  // Recovery only cancels pre-dispatch work or quarantines uncertain dispatches;
  // it never replays a provider request.
  await recoverExpiredTaskExecutions(pool,{limit:50});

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
         AND ($2::text[] IS NULL OR action = ANY($2::text[]))
       ORDER BY created_at,execution_id
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
      [stopEpoch, options.allowedActions ? [...options.allowedActions] : null],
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

  const validatedTask = await validateClaimedTaskExecutionSnapshot(pool, claim);
  const expectedApprovalScope = buildTaskExecutionApprovalScope({
    task:validatedTask,ownerUid:claim.ownerUid,
    action:claim.action as SharedHighImpactAction,payload:claim.payload,
  });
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

    // Lock/update the execution row before the approval row. Recovery uses
    // the same execution -> approval lock order when cancelling an expired
    // claim, preventing a cross-transaction deadlock.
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

    const approvalConsumed = await consumeReservedApprovalInTransaction(client, {
      id: claim.approvalId,
      ownerUid: claim.ownerUid,
      action: claim.action as SharedHighImpactAction,
      reservationId: claim.approvalReservationId,
      scopeHash: claim.approvalScopeSha256,
      expectedScope:expectedApprovalScope,
    });
    if (!approvalConsumed) {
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

    // The task's canonical state and transition audit must commit with approval
    // consumption and execution_started. Lock it after execution -> approval,
    // matching the recovery path's established lock order.
    const taskRow = await client.query<{ task_json: Task | string; version: number; status: string }>(
      `SELECT task_json,version,status
       FROM jerry_tasks
       WHERE task_id=$1 AND tenant_id=$2
       FOR UPDATE`,
      [claim.taskId,claim.tenantId],
    );
    if (taskRow.rowCount !== 1 || taskRow.rows[0].status !== 'queued' ||
        Number(taskRow.rows[0].version) !== validatedTask.version) {
      await client.query('ROLLBACK');
      return false;
    }
    const currentTask = typeof taskRow.rows[0].task_json === 'string'
      ? JSON.parse(taskRow.rows[0].task_json) as Task
      : taskRow.rows[0].task_json;
    if (!currentTask || currentTask.entityType !== 'task' ||
        currentTask.id !== claim.taskId || currentTask.tenantId !== claim.tenantId ||
        currentTask.status !== 'queued' || currentTask.authorizationId !== claim.approvalId ||
        currentTask.version !== validatedTask.version) {
      await client.query('ROLLBACK');
      return false;
    }

    // Recompute the complete approved task scope from the row held FOR UPDATE.
    // Version checks alone do not detect out-of-band JSON edits that failed to
    // increment the task version. Do not consume authority or transition the
    // task unless the locked definition still exactly matches the admitted claim.
    const lockedApprovalScope = buildTaskExecutionApprovalScope({
      task: currentTask,
      ownerUid: claim.ownerUid,
      action: claim.action as SharedHighImpactAction,
      payload: claim.payload,
    });
    if (JSON.stringify(lockedApprovalScope) !== JSON.stringify(expectedApprovalScope) ||
        lockedApprovalScope.taskDefinitionSha256 !== claim.taskDefinitionSha256 ||
        lockedApprovalScope.payloadSha256 !== claim.payloadSha256) {
      await client.query('ROLLBACK');
      return false;
    }

    const transitionAt = new Date().toISOString();
    const executingTask: Task = {
      ...currentTask,
      status: 'executing',
      version: currentTask.version + 1,
      startedAt: currentTask.startedAt ?? transitionAt as Task['startedAt'],
      updatedAt: transitionAt as Task['updatedAt'],
    };
    const taskUpdated = await client.query(
      `UPDATE jerry_tasks
       SET status='executing',version=$3,task_json=$4::jsonb,updated_at=$5
       WHERE task_id=$1 AND tenant_id=$2 AND version=$6 AND status='queued'`,
      [claim.taskId,claim.tenantId,executingTask.version,JSON.stringify(executingTask),
       transitionAt,currentTask.version],
    );
    if (taskUpdated.rowCount !== 1) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO jerry_task_transition_audit
       (tenant_id,task_id,task_version,actor_id,action,from_status,to_status,occurred_at,reason)
       VALUES($1,$2,$3,$4,'task.transition','queued','executing',$5,$6)`,
      [claim.tenantId,claim.taskId,executingTask.version,workerId,transitionAt,
       'Owner-approved execution started under the current worker lease'],
    );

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


export interface RecoverExpiredTaskExecutionsOptions {
  /** Maximum rows to process from each recovery category in one short transaction. */
  limit?: number;
}

export interface RecoverExpiredTaskExecutionsResult {
  examined: number;
  cancelledBeforeDispatch: number;
  reconciliationRequired: number;
  invalidAdmittedCancelled: number;
}

/**
 * Recover invalid admitted authorizations and expired worker leases without
 * ever replaying an external action.
 *
 * An admitted execution with invalid authorization is cancelled before claim;
 * its exact unconsumed reservation is released and a still-queued task returns
 * to waiting_for_approval. A claimed execution has not consumed its approval or
 * crossed the execution-start boundary, so it is cancelled and its exact
 * reservation is released. An executing execution with a provider-dispatch
 * event is moved to reconciliation_required because the provider may have
 * accepted the request. An executing execution without that event is safely
 * cancelled: the worker never reached the durable dispatch boundary.
 */
export async function recoverExpiredTaskExecutions(
  pool: Pool,
  options: RecoverExpiredTaskExecutionsOptions = {},
): Promise<RecoverExpiredTaskExecutionsResult> {
  const limit = options.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new Error('Expired task execution recovery limit must be between 1 and 500.');
  }

  const client = await pool.connect();
  let cancelledBeforeDispatch = 0;
  let reconciliationRequired = 0;
  let invalidAdmittedCancelled = 0;
  try {
    await client.query('BEGIN');

    // An admitted row has not been claimed and cannot have dispatched. Sweep
    // rows whose authorization was revoked, consumed unexpectedly, expired,
    // detached from its reservation, or whose immutable scope digest changed.
    // Lock execution first, then approval through the release helper, matching
    // the established execution -> approval lock order.
    const invalidAdmitted = await client.query<{
      execution_id: string;
      tenant_id: string;
      owner_uid: string;
      approval_id: string;
      approval_reservation_id: string;
      approval_scope_sha256: string;
      task_id: string;
      stop_epoch: string;
    }>(
      `SELECT execution.execution_id,execution.tenant_id,execution.owner_uid,
              execution.approval_id,execution.approval_reservation_id,
              execution.approval_scope_sha256,execution.task_id,execution.stop_epoch::text
       FROM jerry_task_executions execution
       LEFT JOIN jerry_security_approvals approval
         ON approval.id=execution.approval_id AND approval.owner_uid=execution.owner_uid
       WHERE execution.status='admitted'
         AND (
           approval.id IS NULL OR approval.status <> 'approved'
           OR approval.consumed_at IS NOT NULL
           OR approval.created_at <= clock_timestamp() - interval '15 minutes'
           OR approval.reservation_id IS DISTINCT FROM execution.approval_reservation_id
           OR approval.scope_hash IS DISTINCT FROM execution.approval_scope_sha256
         )
       ORDER BY execution.created_at,execution.execution_id
       LIMIT $1
       FOR UPDATE OF execution SKIP LOCKED`,
      [limit],
    );

    for (const row of invalidAdmitted.rows) {
      const changed = await client.query(
        `UPDATE jerry_task_executions
         SET status='cancelled',failure_code='owner_approval_invalid_before_claim',
             lease_token_sha256=NULL,lease_expires_at=NULL,
             finished_at=clock_timestamp(),updated_at=clock_timestamp()
         WHERE execution_id=$1 AND tenant_id=$2 AND status='admitted'
         RETURNING execution_id`,
        [row.execution_id,row.tenant_id],
      );
      if (changed.rowCount !== 1) continue;

      // Serialize against owner revocation using the same approval -> task
      // lock order as revokeSharedApproval. Re-read under lock because the
      // joined snapshot above may have raced a concurrent owner decision.
      const lockedApproval = await client.query<{
        status: string;
        consumed_at: Date | null;
        reservation_id: string | null;
        scope_hash: string | null;
        expired: boolean;
      }>(
        `SELECT status,consumed_at,reservation_id,scope_hash,
                created_at <= clock_timestamp() - interval '15 minutes' AS expired
         FROM jerry_security_approvals
         WHERE id=$1 AND owner_uid=$2
         FOR UPDATE`,
        [row.approval_id,row.owner_uid],
      );
      const approvalRow = lockedApproval.rows[0];
      const stillInvalid = !approvalRow ||
        approvalRow.status !== 'approved' ||
        approvalRow.consumed_at !== null ||
        approvalRow.expired ||
        approvalRow.reservation_id !== row.approval_reservation_id ||
        approvalRow.scope_hash !== row.approval_scope_sha256;
      if (!stillInvalid) {
        throw new Error('Admitted execution authorization changed during recovery; transaction must be retried.');
      }

      const taskRow = await client.query<{ task_json: Record<string, unknown> | string }>(
        `SELECT task_json FROM jerry_tasks
         WHERE task_id=$1 AND tenant_id=$2
         FOR UPDATE`,
        [row.task_id,row.tenant_id],
      );
      const rawTask = taskRow.rows[0]?.task_json;
      const task = typeof rawTask === 'string' ? JSON.parse(rawTask) : rawTask;
      if (approvalRow && approvalRow.consumed_at === null &&
          approvalRow.reservation_id === row.approval_reservation_id) {
        const released = await releaseSharedApprovalReservationInTransaction(
          client,row.approval_id,row.owner_uid,row.approval_reservation_id,
        );
        if (!released) {
          throw new Error('Invalid admitted execution could not release its exact unconsumed approval reservation.');
        }
      }

      if (task && task.status === 'queued' && task.authorizationId === row.approval_id) {
        const now = new Date();
        const nextTask = {
          ...task,
          status:'waiting_for_approval',
          authorizationId:null,
          version:Number(task.version)+1,
          updatedAt:now.toISOString(),
        };
        const taskChanged = await client.query(
          `UPDATE jerry_tasks
           SET status='waiting_for_approval',version=$3,task_json=$4::jsonb,updated_at=$5
           WHERE task_id=$1 AND tenant_id=$2 AND version=$6 AND status='queued'
           RETURNING task_id`,
          [task.id,row.tenant_id,nextTask.version,JSON.stringify(nextTask),now,task.version],
        );
        if (taskChanged.rowCount !== 1) {
          throw new Error('Queued task changed during invalid-approval recovery; transaction rolled back.');
        }
        await client.query(
          `INSERT INTO jerry_task_transition_audit
           (tenant_id,task_id,task_version,actor_id,action,from_status,to_status,occurred_at,reason)
           VALUES($1,$2,$3,$4,'task.execution_authorization_invalidated','queued','waiting_for_approval',$5,$6)`,
          [row.tenant_id,task.id,nextTask.version,task.updatedBy?.id ?? task.createdBy?.id,
            now,'The execution authorization is no longer valid; owner approval is required again'],
        );
      }

      await client.query(
        `INSERT INTO jerry_task_execution_events
         (event_id,execution_id,tenant_id,attempt_number,fencing_token,event_type,
          worker_id,stop_epoch,details_json)
         SELECT $1,$2,$3,attempt_count,fencing_token,'execution_cancelled',
                'jerry-authorization-recovery',$4,
                $5::jsonb
         FROM jerry_task_executions WHERE execution_id=$2 AND tenant_id=$3`,
        [randomUUID(),row.execution_id,row.tenant_id,Number(row.stop_epoch),
          JSON.stringify({reason:'owner_approval_invalid_before_claim',automaticRetry:false})],
      );
      invalidAdmittedCancelled += 1;
    }

    const expired = await client.query<{
      execution_id: string;
      tenant_id: string;
      owner_uid: string;
      approval_id: string;
      approval_reservation_id: string;
      attempt_count: number;
      fencing_token: string;
      stop_epoch: string;
      status: 'claimed' | 'executing';
      provider_dispatch_started: boolean;
    }>(
      `SELECT execution.execution_id,execution.tenant_id,execution.owner_uid,
              execution.approval_id,execution.approval_reservation_id,
              execution.attempt_count,execution.fencing_token::text,
              execution.stop_epoch::text,execution.status,
              EXISTS (
                SELECT 1 FROM jerry_task_execution_events event
                WHERE event.execution_id=execution.execution_id
                  AND event.tenant_id=execution.tenant_id
                  AND event.attempt_number=execution.attempt_count
                  AND event.fencing_token=execution.fencing_token
                  AND event.event_type='provider_dispatch_started'
              ) AS provider_dispatch_started
       FROM jerry_task_executions execution
       WHERE execution.status IN ('claimed','executing')
         AND execution.lease_expires_at <= clock_timestamp()
       ORDER BY execution.lease_expires_at,execution.execution_id
       LIMIT $1
       FOR UPDATE OF execution SKIP LOCKED`,
      [limit],
    );

    for (const row of expired.rows) {
      const dispatched = row.provider_dispatch_started;
      const nextStatus = dispatched ? 'reconciliation_required' : 'cancelled';
      const failureCode = dispatched
        ? 'worker_lease_expired_after_provider_dispatch'
        : 'worker_lease_expired_before_provider_dispatch';
      const changed = await client.query(
        `UPDATE jerry_task_executions
         SET status=$4,failure_code=$5,
             lease_token_sha256=NULL,lease_expires_at=NULL,
             finished_at=CASE WHEN $4='cancelled' THEN clock_timestamp() ELSE NULL END,
             updated_at=clock_timestamp()
         WHERE execution_id=$1 AND tenant_id=$2
           AND status=$3 AND lease_expires_at <= clock_timestamp()
         RETURNING execution_id`,
        [row.execution_id,row.tenant_id,row.status,nextStatus,failureCode],
      );
      if (changed.rowCount !== 1) continue;

      await client.query(
        `INSERT INTO jerry_task_execution_events
         (event_id,execution_id,tenant_id,attempt_number,fencing_token,event_type,
          worker_id,stop_epoch,details_json)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
        [
          randomUUID(),row.execution_id,row.tenant_id,row.attempt_count,
          row.fencing_token,dispatched ? 'reconciliation_required' : 'execution_cancelled',
          'jerry-lease-recovery',Number(row.stop_epoch),
          JSON.stringify({
            reason:'worker_lease_expired',
            previousStatus:row.status,
            providerDispatchStarted:dispatched,
            automaticRetry:false,
          }),
        ],
      );

      if (dispatched) reconciliationRequired += 1;
      else {
        cancelledBeforeDispatch += 1;
        if (row.status === 'claimed') {
          // The execution row is locked and cancellation succeeded. Release
          // its unconsumed approval in this same database transaction.
          const released = await releaseSharedApprovalReservationInTransaction(
            client,row.approval_id,row.owner_uid,row.approval_reservation_id,
          );
          if (!released) {
            throw new Error('Expired claimed execution could not release its exact unconsumed approval reservation.');
          }
        }
      }

      // Recovery must update the canonical task and its audit in the same
      // transaction as the execution ledger. A claimed-but-not-started task
      // returns to approval; an executing task is interrupted before dispatch
      // or quarantined for owner recovery after dispatch.
      const taskRow = await client.query<{ task_json: Task | string; version: number; status: string }>(
        `SELECT task_json,version,status
         FROM jerry_tasks
         WHERE task_id=(SELECT task_id FROM jerry_task_executions WHERE execution_id=$1 AND tenant_id=$2)
           AND tenant_id=$2
         FOR UPDATE`,
        [row.execution_id,row.tenant_id],
      );
      if (taskRow.rowCount !== 1) {
        throw new Error('Expired execution has no canonical task; recovery transaction rolled back.');
      }
      const currentTask = typeof taskRow.rows[0].task_json === 'string'
        ? JSON.parse(taskRow.rows[0].task_json) as Task
        : taskRow.rows[0].task_json;
      const expectedTaskStatus = row.status === 'claimed' ? 'queued' : 'executing';
      if (!currentTask || currentTask.entityType !== 'task' ||
          currentTask.tenantId !== row.tenant_id ||
          currentTask.status !== expectedTaskStatus ||
          currentTask.version !== Number(taskRow.rows[0].version)) {
        throw new Error('Canonical task state conflicts with expired execution recovery; transaction rolled back.');
      }
      const nextTaskStatus: Task['status'] = row.status === 'claimed'
        ? 'waiting_for_approval'
        : dispatched ? 'recovery_required' : 'interrupted';
      const transitionAt = new Date().toISOString();
      const nextTask: Task = {
        ...currentTask,
        status: nextTaskStatus,
        ...(row.status === 'claimed' ? { authorizationId: null } : {}),
        version: currentTask.version + 1,
        updatedAt: transitionAt as Task['updatedAt'],
        failure: {
          code: failureCode,
          message: dispatched
            ? 'Provider dispatch may have been accepted; owner reconciliation is required.'
            : row.status === 'claimed'
              ? 'Worker claim expired before execution began; owner approval is required again.'
              : 'Worker lease expired before provider dispatch.',
          retryable: false,
          occurredAt: transitionAt,
        },
      };
      const taskChanged = await client.query(
        `UPDATE jerry_tasks
         SET status=$3,version=$4,task_json=$5::jsonb,updated_at=$6
         WHERE task_id=$1 AND tenant_id=$2 AND version=$7 AND status=$8`,
        [currentTask.id,row.tenant_id,nextTaskStatus,nextTask.version,JSON.stringify(nextTask),
         transitionAt,currentTask.version,expectedTaskStatus],
      );
      if (taskChanged.rowCount !== 1) {
        throw new Error('Canonical task changed during expired execution recovery; transaction rolled back.');
      }
      await client.query(
        `INSERT INTO jerry_task_transition_audit
         (tenant_id,task_id,task_version,actor_id,action,from_status,to_status,occurred_at,reason)
         VALUES($1,$2,$3,'jerry-lease-recovery','task.execution_recovered',$4,$5,$6,$7)`,
        [row.tenant_id,currentTask.id,nextTask.version,expectedTaskStatus,nextTaskStatus,transitionAt,
         dispatched
           ? 'Provider dispatch began before lease expiry; owner reconciliation is required'
           : row.status === 'claimed'
             ? 'Worker claim expired before execution start; approval reservation released'
             : 'Worker lease expired before provider dispatch; task interrupted safely'],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  return {
    examined:cancelledBeforeDispatch + reconciliationRequired + invalidAdmittedCancelled,
    cancelledBeforeDispatch,
    reconciliationRequired,
    invalidAdmittedCancelled,
  };
}
