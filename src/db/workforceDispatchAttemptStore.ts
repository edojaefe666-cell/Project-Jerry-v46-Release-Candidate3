import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { withSharedExecutionLease } from './executionControl.ts';
import { resolveOwnerIdentity } from './ownerIdentity.ts';
import { listVerifiedOwnerCapabilityKeys, verifyOwnerCapabilityVerification } from './workforceRegistryStore.ts';

export interface PrepareWorkforceDispatchInput {
  taskId: string;
  executionId: string;
  agentId: string;
  capabilityId: string;
  idempotencyKey: string;
}

export interface PreparedWorkforceDispatch {
  replayed: boolean;
  attemptId: string;
  status: 'prepared';
  executionEpoch: number;
}

/**
 * Persist a preflighted dispatch attempt under the shared STOP lease.
 * This function intentionally creates only a prepared record; it never calls
 * an agent, adapter, provider, or external service. The canonical task
 * execution must already exist, so any required approval was consumed by
 * startTaskExecution in its own atomic transaction before this admission.
 */
export async function prepareWorkforceDispatchAttempt(
  authenticatedOwnerUid: string,
  input: PrepareWorkforceDispatchInput,
  verifierSecret: string,
  connect?: () => Promise<PoolClient>,
): Promise<PreparedWorkforceDispatch> {
  const bounded = (value: string, label: string, max = 200) => {
    const normalized = value.trim();
    if (!normalized || normalized.length > max || /[\u0000-\u001f\u007f]/.test(normalized)) {
      throw new Error(`Invalid ${label}.`);
    }
    return normalized;
  };
  const taskId = bounded(input.taskId, 'task ID', 200);
  const executionId = bounded(input.executionId, 'execution ID', 200);
  const agentId = bounded(input.agentId, 'agent ID', 128);
  const capabilityId = bounded(input.capabilityId, 'capability ID', 160);
  const idempotencyKey = bounded(input.idempotencyKey, 'dispatch idempotency key', 200);

  return withSharedExecutionLease(async (lease) => {
    const { pool } = await import('./index.ts');
    const client = await (connect ?? (() => pool.connect()))();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [authenticatedOwnerUid]);
      const owner = await resolveOwnerIdentity(client, authenticatedOwnerUid);

      const executionResult = await client.query(
        `SELECT execution_id, task_id, status
           FROM task_executions
          WHERE user_id = $1 AND execution_id = $2 AND task_id = $3
          FOR UPDATE`,
        [owner.userId, executionId, taskId],
      );
      const execution = executionResult.rows[0];
      if (!execution || execution.status !== 'running') {
        throw new Error('A running canonical task execution owned by this user is required before dispatch admission.');
      }
      const workspaceResult = await client.query(
        'SELECT state_json FROM workspaces WHERE user_id = $1 FOR UPDATE',
        [owner.userId],
      );
      const workspace = workspaceResult.rows[0]?.state_json as {
        tasks?: Array<Record<string, unknown>>;
        approvals?: Array<Record<string, unknown>>;
      } | undefined;
      const task = workspace?.tasks?.find((candidate) => candidate.id === taskId);
      if (!task || task.status !== 'running') {
        throw new Error('DISPATCH_TASK_NOT_RUNNING: the canonical owner workspace task must still be running.');
      }
      const taskRevenue = Math.max(0, Number(task.expectedRevenueUsd ?? task.projectedRevenueUsd ?? 0) || 0);
      const approvalRequired = Boolean(task.requiresApproval) || taskRevenue > 0 ||
        Number(task.financialImpactUsd ?? 0) > 0 || task.category === 'financial';
      if (approvalRequired && !(workspace?.approvals ?? []).some((approval) =>
        approval.kind === 'autonomous_task' && approval.subjectId === taskId &&
        approval.decision === 'approved' && typeof approval.consumedAt === 'string' && approval.consumedAt.length > 0
      )) {
        throw new Error('DISPATCH_APPROVAL_NOT_CONSUMED: required owner approval must already be consumed by canonical task execution admission.');
      }
      const startEvent = await client.query(
        `SELECT details_json FROM task_execution_events
          WHERE user_id = $1 AND execution_id = $2 AND event_type = 'started'
          ORDER BY id ASC LIMIT 1`,
        [owner.userId, executionId],
      );
      if (startEvent.rows.length !== 1) {
        throw new Error('DISPATCH_EXECUTION_AUDIT_MISSING: canonical task start audit is required.');
      }

      const requestHash = createHash('sha256').update(JSON.stringify({
        ownerId: owner.userId, taskId, executionId, agentId, capabilityId,
        executionEpoch: lease.epoch,
      })).digest('hex');

      const existing = await client.query(
        `SELECT attempt_id, request_hash, status, execution_epoch, capability_verification_id, activation_authorization_epoch
           FROM jerry_workforce_dispatch_attempts
          WHERE owner_id = $1 AND task_id = $2 AND idempotency_key = $3
          LIMIT 1 FOR UPDATE`,
        [owner.userId, taskId, idempotencyKey],
      );
      if (existing.rows[0]) {
        const row = existing.rows[0];
        if (row.request_hash !== requestHash) {
          throw new Error('DISPATCH_IDEMPOTENCY_CONFLICT: this key is already bound to a different task, execution, agent, capability or STOP epoch.');
        }
        if (row.status !== 'prepared') {
          throw new Error('DISPATCH_ATTEMPT_NOT_RETRYABLE: an existing attempt is no longer in the prepared state; reconcile its recorded outcome.');
        }
        // A prepared attempt is not a durable grant of execution authority.
        // Re-check the agent and the exact persisted capability evidence on
        // every idempotent replay so revocation/expiry cannot be bypassed.
        if (Number(row.execution_epoch) !== lease.epoch) {
          throw new Error('DISPATCH_STALE_EPOCH: prepared attempt belongs to a different STOP epoch.');
        }
        const replayAgent = await client.query(
          `SELECT status, execution_mode FROM jerry_agents
            WHERE owner_id = $1 AND agent_id = $2 FOR SHARE`,
          [owner.userId, agentId],
        );
        if (replayAgent.rows.length !== 1 ||
            replayAgent.rows[0].status !== 'available' ||
            replayAgent.rows[0].execution_mode !== 'execution') {
          throw new Error('DISPATCH_AGENT_UNAVAILABLE: replay requires an owner-scoped available execution-mode agent.');
        }
        // Hold a row lock through COMMIT so a concurrent evidence revocation
        // cannot race between verification and returning the prepared attempt.
        const replayEvidence = await client.query(
          `SELECT verification_id
             FROM jerry_agent_capability_verifications
            WHERE owner_id = $1 AND agent_id = $2 AND verification_id = $3
              AND capability_id = $4
            FOR SHARE`,
          [owner.userId, agentId, row.capability_verification_id, capabilityId],
        );
        if (replayEvidence.rows.length !== 1) {
          throw new Error('DISPATCH_CAPABILITY_UNVERIFIED: the exact capability evidence record no longer exists.');
        }
        const exactCapabilityStillValid = await verifyOwnerCapabilityVerification(
          client, owner.ownerUid, String(row.capability_verification_id), verifierSecret, new Date(),
        );
        if (!exactCapabilityStillValid) {
          throw new Error('DISPATCH_CAPABILITY_UNVERIFIED: the exact capability evidence attached to this prepared attempt is expired, revoked or invalid.');
        }
        const replayGrant = await client.query(
          `SELECT authorization_id, authorization_epoch FROM jerry_workforce_activation_authorizations
            WHERE owner_id=$1 AND agent_id=$2 AND revoked_at IS NULL
              AND stop_epoch=$3 AND capability_verification_ids ? $4
            FOR SHARE`,
          [owner.userId, agentId, lease.epoch, String(row.capability_verification_id)],
        );
        if (replayGrant.rows.length !== 1 ||
            Number(row.activation_authorization_epoch) !== Number(replayGrant.rows[0].authorization_epoch)) {
          throw new Error('DISPATCH_ACTIVATION_REVOKED: the exact activation authorization used to prepare this attempt is no longer current.');
        }
        await client.query('COMMIT');
        return {
          replayed: true, attemptId: String(row.attempt_id), status: 'prepared',
          executionEpoch: Number(row.execution_epoch),
        };
      }

      const agentResult = await client.query(
        `SELECT agent_id, status, execution_mode
           FROM jerry_agents
          WHERE owner_id = $1 AND agent_id = $2
          FOR SHARE`,
        [owner.userId, agentId],
      );
      const agent = agentResult.rows[0];
      if (!agent || agent.status !== 'available' || agent.execution_mode !== 'execution') {
        throw new Error('DISPATCH_AGENT_UNAVAILABLE: dispatch requires an owner-scoped available agent explicitly enabled for execution. Advisory agents cannot be dispatched.');
      }

      const now = new Date();
      const verifiedKeys = await listVerifiedOwnerCapabilityKeys(client, owner.ownerUid, verifierSecret, now);
      if (!verifiedKeys.has(`${agentId}:${capabilityId}`)) {
        throw new Error('DISPATCH_CAPABILITY_UNVERIFIED: current signed capability evidence is required.');
      }
      const evidenceResult = await client.query(
        `SELECT verification_id
           FROM jerry_agent_capability_verifications
          WHERE owner_id = $1 AND agent_id = $2 AND capability_id = $3
            AND status = 'current' AND outcome = 'passed'
            AND issued_at <= $4 AND expires_at > $4 AND revoked_at IS NULL
          ORDER BY issued_at DESC, created_at DESC
          LIMIT 1 FOR SHARE`,
        [owner.userId, agentId, capabilityId, now],
      );
      const verificationId = evidenceResult.rows[0]?.verification_id;
      if (!verificationId) throw new Error('DISPATCH_CAPABILITY_UNVERIFIED: capability evidence expired or was revoked during admission.');
      const activationGrant = await client.query(
        `SELECT authorization_id, authorization_epoch FROM jerry_workforce_activation_authorizations
          WHERE owner_id=$1 AND agent_id=$2 AND revoked_at IS NULL
            AND stop_epoch=$3 AND capability_verification_ids ? $4
          FOR SHARE`,
        [owner.userId, agentId, lease.epoch, String(verificationId)],
      );
      if (activationGrant.rows.length !== 1) {
        throw new Error('DISPATCH_ACTIVATION_REQUIRED: a current owner-approved activation grant for this exact capability and STOP epoch is required.');
      }
      const activationAuthorizationEpoch = Number(activationGrant.rows[0].authorization_epoch);
      if (!Number.isSafeInteger(activationAuthorizationEpoch) || activationAuthorizationEpoch < 1) {
        throw new Error('DISPATCH_ACTIVATION_REQUIRED: the activation authorization epoch is invalid.');
      }

      const attemptId = `dispatch-${randomUUID()}`;
      await client.query(
        `INSERT INTO jerry_workforce_dispatch_attempts
          (owner_id, attempt_id, task_id, execution_id, agent_id, capability_verification_id,
           idempotency_key, request_hash, execution_epoch, activation_authorization_epoch, status, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'prepared',$11)`,
        [owner.userId, attemptId, taskId, executionId, agentId, verificationId,
         idempotencyKey, requestHash, lease.epoch, activationAuthorizationEpoch, now],
      );
      await client.query(
        `INSERT INTO jerry_workforce_dispatch_events
          (owner_id, attempt_id, actor_uid, event_type, from_status, to_status,
           execution_epoch, details_json, created_at)
         VALUES ($1,$2,$3,'prepared',NULL,'prepared',$4,$5::jsonb,$6)`,
        [owner.userId, attemptId, owner.ownerUid, lease.epoch,
         JSON.stringify({ capabilityId, capabilityVerificationId: verificationId, adapterInvocation: false }),
         now],
      );
      await client.query('COMMIT');
      return { replayed: false, attemptId, status: 'prepared', executionEpoch: lease.epoch };
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
      throw error;
    } finally {
      client.release();
    }
  }, connect);
}
