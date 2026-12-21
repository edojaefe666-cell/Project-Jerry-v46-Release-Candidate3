import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { createPool } from './index.ts';
import { resolveOwnerIdentity } from './ownerIdentity.ts';
import { verifyOwnerCapabilityVerification } from './workforceRegistryStore.ts';

const pool = createPool();
const APPROVAL_TTL_MS = 15 * 60 * 1000;

export interface ActivateOwnerWorkforceAgentInput {
  agentId: string;
  approvalId: string;
  capabilityVerificationIds: string[];
  stopEpoch: number;
}
export interface WorkforceActivationResult {
  authorizationId: string;
  agentId: string;
  capabilityVerificationIds: string[];
  stopEpoch: number;
  authorizationEpoch: number;
  status: 'active';
}
export interface RevokeOwnerWorkforceAgentInput {
  agentId: string;
  reason: string;
}
export interface WorkforceRevocationResult {
  agentId: string;
  authorizationId: string;
  authorizationEpoch: number;
  status: 'revoked';
}

function text(value: unknown, label: string, max = 200): string {
  if (typeof value !== 'string') throw new Error(`A valid ${label} is required.`);
  const normalized = value.trim();
  if (!normalized || normalized.length > max || /[\\u0000-\\u001f\\u007f]/.test(normalized)) {
    throw new Error(`A valid ${label} is required.`);
  }
  return normalized;
}
function capabilityIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 32) {
    throw new Error('Between one and 32 exact capability verification IDs are required.');
  }
  const ids = value.map((item) => text(item, 'capability verification ID', 128));
  if (new Set(ids).size !== ids.length) throw new Error('Capability verification IDs must be unique.');
  return ids.sort();
}
async function withTransaction<T>(
  work: (client: PoolClient) => Promise<T>,
  connect: () => Promise<PoolClient> = () => pool.connect(),
): Promise<T> {
  const client = await connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Atomically consume one exact owner-approved grant and activate one agent.
 * authenticatedOwnerUid must come from verified server authentication;
 * verifierSecret must be read only from server configuration.
 */
export async function activateOwnerWorkforceAgent(
  authenticatedOwnerUid: string,
  input: ActivateOwnerWorkforceAgentInput,
  verifierSecret: string,
  connect?: () => Promise<PoolClient>,
): Promise<WorkforceActivationResult> {
  const ownerUid = text(authenticatedOwnerUid, 'authenticated owner UID', 256);
  const agentId = text(input.agentId, 'agent ID', 128);
  const approvalId = text(input.approvalId, 'approval ID', 128);
  const ids = capabilityIds(input.capabilityVerificationIds);
  if (!Number.isSafeInteger(input.stopEpoch) || input.stopEpoch < 1) {
    throw new Error('A positive confirmed STOP epoch is required.');
  }
  if (typeof verifierSecret !== 'string' || Buffer.byteLength(verifierSecret, 'utf8') < 32) {
    throw new Error('Capability verifier is unavailable; activation is blocked.');
  }

  return withTransaction(async (client) => {
    // Global lock order: STOP row, agent row, capability rows, approval row.
    // Dispatch admission holds the STOP shared lease before agent/evidence locks.
    const controlResult = await client.query('SELECT * FROM public.jerry_lock_execution_control()');
    const control = controlResult.rows[0];
    if (!control || typeof control.stopped !== 'boolean') {
      throw new Error('Shared execution control is unavailable; activation is blocked.');
    }
    const currentEpoch = Number(control.epoch);
    if (control.stopped) throw new Error('Shared emergency STOP is active; activation is blocked.');
    if (!Number.isSafeInteger(currentEpoch) || currentEpoch !== input.stopEpoch) {
      throw new Error('Activation approval is bound to a stale STOP epoch; request a fresh approval.');
    }

    const owner = await resolveOwnerIdentity(client, ownerUid);
    const agentResult = await client.query(
      `SELECT status, execution_mode FROM jerry_agents
        WHERE owner_id=$1 AND agent_id=$2 FOR UPDATE`,
      [owner.userId, agentId],
    );
    const agent = agentResult.rows[0];
    if (!agent || agent.status === 'disabled' || agent.execution_mode !== 'advisory') {
      throw new Error('Only this owner’s non-disabled advisory agent can be activated.');
    }

    const evidenceResult = await client.query(
      `SELECT verification_id, agent_id
         FROM jerry_agent_capability_verifications
        WHERE owner_id=$1 AND agent_id=$2 AND verification_id = ANY($3::text[])
        ORDER BY verification_id FOR SHARE`,
      [owner.userId, agentId, ids],
    );
    if (evidenceResult.rows.length !== ids.length) {
      throw new Error('Every approved capability verification must exist for this exact owner and agent.');
    }
    for (const id of ids) {
      const valid = await verifyOwnerCapabilityVerification(client, ownerUid, id, verifierSecret, new Date());
      if (!valid) throw new Error('Activation requires current, passed, unrevoked HMAC-verified capability evidence.');
    }

    const scope = {
      operation: 'agent_activation',
      agentId,
      capabilityVerificationIds: ids,
      stopEpoch: currentEpoch,
    };
    const approvalResult = await client.query(
      `SELECT id FROM jerry_security_approvals
        WHERE id=$1 AND owner_uid=$2 AND action='high_impact_change'
          AND status='approved' AND decided_by=$2
          AND consumed_at IS NULL AND reservation_id IS NULL
          AND created_at >= $3 AND scope_json=$4::jsonb
        FOR UPDATE`,
      [approvalId, ownerUid, new Date(Date.now() - APPROVAL_TTL_MS), JSON.stringify(scope)],
    );
    if (approvalResult.rows.length !== 1) {
      throw new Error('A fresh, unused owner approval bound to this exact agent, evidence set and STOP epoch is required.');
    }

    const consumed = await client.query(
      `UPDATE jerry_security_approvals SET consumed_at=now()
        WHERE id=$1 AND owner_uid=$2 AND action='high_impact_change'
          AND status='approved' AND decided_by=$2 AND consumed_at IS NULL
          AND reservation_id IS NULL AND created_at >= $3 AND scope_json=$4::jsonb
        RETURNING id`,
      [approvalId, ownerUid, new Date(Date.now() - APPROVAL_TTL_MS), JSON.stringify(scope)],
    );
    if (consumed.rowCount !== 1) throw new Error('Activation approval was concurrently consumed or is no longer valid.');

    const nextEpochResult = await client.query(
      `SELECT COALESCE(MAX(authorization_epoch),0)+1 AS next_epoch
         FROM jerry_workforce_activation_authorizations
        WHERE owner_id=$1 AND agent_id=$2`,
      [owner.userId, agentId],
    );
    const authorizationEpoch = Number(nextEpochResult.rows[0]?.next_epoch);
    if (!Number.isSafeInteger(authorizationEpoch) || authorizationEpoch < 1) {
      throw new Error('Unable to allocate a valid activation authorization epoch.');
    }
    const authorizationId = randomUUID();
    await client.query(
      `INSERT INTO jerry_workforce_activation_authorizations
        (authorization_id,owner_id,agent_id,approval_id,capability_verification_ids,
         stop_epoch,authorization_epoch,activated_by,activated_at)
       VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,$8,now())`,
      [authorizationId, owner.userId, agentId, approvalId, JSON.stringify(ids),
       currentEpoch, authorizationEpoch, ownerUid],
    );
    await client.query(
      `UPDATE jerry_agents SET status='available',execution_mode='execution',updated_at=now()
        WHERE owner_id=$1 AND agent_id=$2`,
      [owner.userId, agentId],
    );
    await client.query(
      `INSERT INTO jerry_workforce_activation_events
        (owner_id,agent_id,authorization_id,actor_uid,event_type,stop_epoch,authorization_epoch,details_json)
       VALUES($1,$2,$3,$4,'activated',$5,$6,$7::jsonb)`,
      [owner.userId, agentId, authorizationId, ownerUid, currentEpoch, authorizationEpoch,
       JSON.stringify({ approvalId, capabilityVerificationIds: ids })],
    );
    return {
      authorizationId, agentId, capabilityVerificationIds: ids,
      stopEpoch: currentEpoch, authorizationEpoch, status: 'active',
    };
  }, connect);
}

/** Revoke admission immediately; revocation remains available while STOP is engaged. */
export async function revokeOwnerWorkforceAgent(
  authenticatedOwnerUid: string,
  input: RevokeOwnerWorkforceAgentInput,
  connect?: () => Promise<PoolClient>,
): Promise<WorkforceRevocationResult | null> {
  const ownerUid = text(authenticatedOwnerUid, 'authenticated owner UID', 256);
  const agentId = text(input.agentId, 'agent ID', 128);
  const reason = text(input.reason, 'revocation reason', 1000);
  if (reason.length < 5) throw new Error('A meaningful revocation reason is required.');

  return withTransaction(async (client) => {
    const controlResult = await client.query('SELECT * FROM public.jerry_lock_execution_control()');
    const control = controlResult.rows[0];
    if (!control || !Number.isSafeInteger(Number(control.epoch))) {
      throw new Error('Shared execution control is unavailable; revocation is blocked.');
    }
    const owner = await resolveOwnerIdentity(client, ownerUid);
    const agentResult = await client.query(
      `SELECT agent_id FROM jerry_agents
        WHERE owner_id=$1 AND agent_id=$2 FOR UPDATE`,
      [owner.userId, agentId],
    );
    if (agentResult.rows.length !== 1) return null;
    const active = await client.query(
      `SELECT authorization_id,authorization_epoch,stop_epoch
         FROM jerry_workforce_activation_authorizations
        WHERE owner_id=$1 AND agent_id=$2 AND revoked_at IS NULL
        FOR UPDATE`,
      [owner.userId, agentId],
    );
    if (active.rows.length !== 1) {
      // Fail safe even if the grant record is unexpectedly absent.
      await client.query(
        `UPDATE jerry_agents SET status='paused',execution_mode='advisory',updated_at=now()
          WHERE owner_id=$1 AND agent_id=$2`,
        [owner.userId, agentId],
      );
      return null;
    }
    const grant = active.rows[0];
    const revoked = await client.query(
      `UPDATE jerry_workforce_activation_authorizations
          SET revoked_at=now(),revoked_by=$1,revoke_reason=$2
        WHERE authorization_id=$3 AND owner_id=$4 AND revoked_at IS NULL
        RETURNING authorization_id`,
      [ownerUid, reason, grant.authorization_id, owner.userId],
    );
    if (revoked.rowCount !== 1) throw new Error('Activation authorization changed during revocation.');
    await client.query(
      `UPDATE jerry_agents SET status='paused',execution_mode='advisory',updated_at=now()
        WHERE owner_id=$1 AND agent_id=$2`,
      [owner.userId, agentId],
    );
    await client.query(
      `INSERT INTO jerry_workforce_activation_events
        (owner_id,agent_id,authorization_id,actor_uid,event_type,stop_epoch,authorization_epoch,details_json)
       VALUES($1,$2,$3,$4,'revoked',$5,$6,$7::jsonb)`,
      [owner.userId, agentId, grant.authorization_id, ownerUid, Number(control.epoch),
       Number(grant.authorization_epoch), JSON.stringify({ reason })],
    );
    return {
      agentId, authorizationId: String(grant.authorization_id),
      authorizationEpoch: Number(grant.authorization_epoch), status: 'revoked',
    };
  }, connect);
}
