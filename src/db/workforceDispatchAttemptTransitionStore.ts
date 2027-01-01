import type { PoolClient } from 'pg';
import { withSharedExecutionLease } from './executionControl.ts';
import { resolveOwnerIdentity } from './ownerIdentity.ts';

export type WorkforceDispatchOutcome = 'dispatched' | 'succeeded' | 'failed' | 'ambiguous';

export interface WorkforceDispatchTransitionInput {
  attemptId: string;
  outcome: WorkforceDispatchOutcome;
  evidenceReference?: string;
  reason?: string;
}

export interface WorkforceDispatchTransitionResult {
  attemptId: string;
  previousStatus: string;
  status: WorkforceDispatchOutcome;
  executionEpoch: number;
  replayed: boolean;
}

export interface WorkforceDispatchTransitionVerifiers {
  /** Re-verify the server-signed capability record, including its HMAC. */
  verifyCapability?: (input: { ownerUid: string; agentId: string; capabilityId: string; verificationId: string }) => Promise<boolean>;
  /** Must validate an independently trusted, server-side adapter registration. */
  verifyAdapter?: (input: {
    ownerUid: string;
    agentId: string;
    capabilityId: string;
    evidenceReference: string;
  }) => Promise<{ verified: true; adapterIdentity: string } | { verified: false }>;
  /** Must validate provider/adapter evidence independently of the caller's claim. */
  verifyOutcome?: (input: {
    ownerUid: string;
    attemptId: string;
    outcome: 'succeeded' | 'failed' | 'ambiguous';
    evidenceReference: string;
  }) => Promise<{ verified: true } | { verified: false }>;
  /** Must independently reconcile an ambiguous external outcome before terminalization. */
  verifyReconciliation?: (input: {
    ownerUid: string;
    attemptId: string;
    outcome: 'succeeded' | 'failed';
    evidenceReference: string;
  }) => Promise<{ verified: true } | { verified: false }>;
}

const allowedEvents: Record<WorkforceDispatchOutcome, {
  from: string[];
  event: string;
}> = {
  dispatched: { from: ['prepared'], event: 'dispatch_started' },
  succeeded: { from: ['dispatched', 'ambiguous'], event: 'dispatch_succeeded' },
  failed: { from: ['dispatched', 'ambiguous'], event: 'dispatch_failed' },
  ambiguous: { from: ['dispatched'], event: 'dispatch_ambiguous' },
};

function requiredText(value: unknown, label: string, max = 512): string {
  if (typeof value !== 'string') throw new Error(`A valid ${label} is required.`);
  const normalized = value.trim();
  if (!normalized || normalized.length > max || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new Error(`A valid ${label} is required.`);
  }
  return normalized;
}

/**
 * Append one evidence-gated dispatch lifecycle transition. This repository
 * never invokes an agent or adapter. Trust decisions are delegated to
 * server-owned verifiers; omitting a verifier always fails closed.
 */
export async function transitionWorkforceDispatchAttempt(
  authenticatedOwnerUid: string,
  input: WorkforceDispatchTransitionInput,
  verifiers: WorkforceDispatchTransitionVerifiers,
  connect?: () => Promise<PoolClient>,
): Promise<WorkforceDispatchTransitionResult> {
  const ownerUid = requiredText(authenticatedOwnerUid, 'authenticated owner UID', 256);
  const attemptId = requiredText(input.attemptId, 'dispatch attempt ID', 200);
  if (!['dispatched', 'succeeded', 'failed', 'ambiguous'].includes(input.outcome)) {
    throw new Error('Unsupported dispatch transition.');
  }
  const rule = allowedEvents[input.outcome];
  const evidenceReference = requiredText(input.evidenceReference, 'independent evidence reference');
  const reason = input.reason === undefined ? undefined : requiredText(input.reason, 'transition reason', 1000);
  if (input.outcome === 'ambiguous' && !reason) throw new Error('A reason is required when an external outcome is ambiguous.');

  return withSharedExecutionLease(async (lease) => {
    const { pool } = await import('./index.ts');
    const client = await (connect ?? (() => pool.connect()))();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [ownerUid]);
      const owner = await resolveOwnerIdentity(client, ownerUid);
      const found = await client.query(
        `SELECT attempt_id, task_id, execution_id, agent_id, capability_verification_id,
                execution_epoch, activation_authorization_epoch, status
           FROM jerry_workforce_dispatch_attempts
          WHERE owner_id = $1 AND attempt_id = $2
          FOR UPDATE`,
        [owner.userId, attemptId],
      );
      const attempt = found.rows[0];
      if (!attempt) throw new Error('DISPATCH_ATTEMPT_NOT_FOUND: no attempt exists for this authenticated owner.');
      const previousStatus = String(attempt.status);
      const attemptEpoch = Number(attempt.execution_epoch);
      if (!Number.isSafeInteger(attemptEpoch) || attemptEpoch !== lease.epoch) {
        throw new Error('DISPATCH_STOP_EPOCH_STALE: the attempt was prepared under a different execution epoch.');
      }
      if (!rule.from.includes(previousStatus)) {
        throw new Error(`DISPATCH_INVALID_TRANSITION: ${previousStatus} cannot transition to ${input.outcome}.`);
      }
      const execution = await client.query(
        `SELECT status FROM task_executions
          WHERE user_id = $1 AND execution_id = $2 AND task_id = $3
          FOR UPDATE`,
        [owner.userId, attempt.execution_id, attempt.task_id],
      );
      if (execution.rows.length !== 1 || execution.rows[0].status !== 'running') {
        throw new Error('DISPATCH_EXECUTION_NOT_RUNNING: canonical task execution must remain running for a lifecycle transition.');
      }
      const workspaceResult = await client.query(
        'SELECT state_json FROM workspaces WHERE user_id = $1 FOR UPDATE',
        [owner.userId],
      );
      const workspace = workspaceResult.rows[0]?.state_json as { tasks?: Array<Record<string, unknown>> } | undefined;
      const task = workspace?.tasks?.find((candidate) => candidate.id === String(attempt.task_id));
      if (!task || task.status !== 'running') {
        throw new Error('DISPATCH_TASK_NOT_RUNNING: canonical workspace task is no longer running.');
      }

      let adapterIdentity: string | null = null;
      if (input.outcome === 'dispatched') {
        if (!verifiers.verifyAdapter) throw new Error('DISPATCH_ADAPTER_UNVERIFIED: trusted adapter verification is unavailable.');
        const agentResult = await client.query(
          `SELECT a.status, a.execution_mode, v.capability_id, v.status AS verification_status,
                  v.outcome, v.issued_at, v.expires_at, v.revoked_at, g.authorization_id
             FROM jerry_agents a
             JOIN jerry_agent_capability_verifications v
               ON v.owner_id = a.owner_id AND v.agent_id = a.agent_id
             JOIN jerry_workforce_activation_authorizations g
               ON g.owner_id=a.owner_id AND g.agent_id=a.agent_id
              AND g.revoked_at IS NULL AND g.stop_epoch=$4
              AND g.authorization_epoch=$5
              AND g.capability_verification_ids ? v.verification_id
            WHERE a.owner_id = $1 AND a.agent_id = $2
              AND v.verification_id = $3
            FOR SHARE OF a, v, g`,
          [owner.userId, attempt.agent_id, attempt.capability_verification_id, lease.epoch, attempt.activation_authorization_epoch],
        );
        const agent = agentResult.rows[0];
        const now = Date.now();
        const issuedAt = new Date(String(agent?.issued_at)).getTime();
        const expiresAt = new Date(String(agent?.expires_at)).getTime();
        if (!agent || agent.status !== 'available' || agent.execution_mode !== 'execution' ||
            !agent.authorization_id || agent.verification_status !== 'current' || agent.outcome !== 'passed' ||
            agent.revoked_at !== null || !Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) ||
            issuedAt > now || expiresAt <= now) {
          throw new Error('DISPATCH_ADMISSION_REVOKED: executable agent, active owner authorization and current capability evidence are required.');
        }
        if (!verifiers.verifyCapability) throw new Error('DISPATCH_CAPABILITY_UNVERIFIED: signed capability verification is unavailable.');
        const capabilityVerified = await verifiers.verifyCapability({
          ownerUid, agentId: String(attempt.agent_id), capabilityId: String(agent.capability_id),
          verificationId: String(attempt.capability_verification_id),
        });
        if (!capabilityVerified) throw new Error('DISPATCH_CAPABILITY_UNVERIFIED: signed capability evidence failed verification.');
        const adapter = await verifiers.verifyAdapter({
          ownerUid, agentId: String(attempt.agent_id), capabilityId: String(agent.capability_id), evidenceReference,
        });
        if (!adapter.verified) throw new Error('DISPATCH_ADAPTER_UNVERIFIED: trusted adapter verification failed.');
        adapterIdentity = requiredText(adapter.adapterIdentity, 'verified adapter identity', 160);
      } else if (previousStatus === 'ambiguous') {
        if (input.outcome !== 'succeeded' && input.outcome !== 'failed') {
          throw new Error('DISPATCH_INVALID_TRANSITION: ambiguous attempts can only be reconciled to a verified terminal outcome.');
        }
        if (!verifiers.verifyReconciliation) throw new Error('DISPATCH_RECONCILIATION_UNVERIFIED: independent reconciliation is unavailable.');
        const verified = await verifiers.verifyReconciliation({ ownerUid, attemptId, outcome: input.outcome, evidenceReference });
        if (!verified.verified) throw new Error('DISPATCH_RECONCILIATION_UNVERIFIED: evidence did not resolve the ambiguous outcome.');
      } else {
        if (!verifiers.verifyOutcome) throw new Error('DISPATCH_OUTCOME_UNVERIFIED: independent outcome verification is unavailable.');
        const verified = await verifiers.verifyOutcome({ ownerUid, attemptId, outcome: input.outcome, evidenceReference });
        if (!verified.verified) throw new Error('DISPATCH_OUTCOME_UNVERIFIED: supplied evidence did not verify the outcome.');
      }

      const nextStatus = input.outcome;
      const updated = await client.query(
        `UPDATE jerry_workforce_dispatch_attempts
            SET status = $1, adapter_identity = COALESCE($2, adapter_identity), updated_at = now()
          WHERE owner_id = $3 AND attempt_id = $4 AND status = $5 AND execution_epoch = $6
          RETURNING attempt_id`,
        [nextStatus, adapterIdentity, owner.userId, attemptId, previousStatus, lease.epoch],
      );
      if (updated.rowCount !== 1) throw new Error('DISPATCH_CONCURRENT_TRANSITION: attempt changed during transition.');
      const eventType = previousStatus === 'ambiguous' ? 'ambiguous_reconciled' : rule.event;
      await client.query(
        `INSERT INTO jerry_workforce_dispatch_events
          (owner_id, attempt_id, actor_uid, event_type, from_status, to_status,
           execution_epoch, evidence_reference, details_json, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,now())`,
        [owner.userId, attemptId, ownerUid, eventType, previousStatus, nextStatus, lease.epoch,
          evidenceReference, JSON.stringify({ reason: reason ?? null, adapterIdentity, independentlyVerified: true })],
      );
      await client.query('COMMIT');
      return { attemptId, previousStatus, status: nextStatus, executionEpoch: lease.epoch, replayed: false };
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
      throw error;
    } finally {
      client.release();
    }
  }, connect);
}
