import { randomUUID, createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';
import { withSharedExecutionLease } from './executionControl.ts';

export type SharedHighImpactAction =
  | 'outgoing_payment' | 'bitcoin_transfer' | 'purchase' | 'subscription'
  | 'contract' | 'financial_commitment' | 'confidential_external_share' | 'high_impact_change';

export interface SharedApproval {
  id: string;
  action: SharedHighImpactAction;
  summary: string;
  amountUsd?: number;
  scope?: Record<string, unknown>;
  scopeHash?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  decidedAt?: string;
  decidedBy?: string;
  consumedAt?: string;
  reservationId?: string;
  reservedAt?: string;
  ownerUid: string;
}

const pool: Pool = createPool();
const TTL_MS = 15 * 60 * 1000;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonicalize(item)]));
  }
  return value;
}
function scopeHash(scope?: Record<string, unknown>): string | undefined {
  return scope ? sha256(JSON.stringify(canonicalize(scope))) : undefined;
}
function validate(action: SharedHighImpactAction, amountUsd: number | undefined, scope?: Record<string, unknown>): void {
  const financial: SharedHighImpactAction[] = ['outgoing_payment','bitcoin_transfer','purchase','subscription','contract','financial_commitment'];
  if (!financial.includes(action)) return;
  if (!scope || Array.isArray(scope) || typeof scope !== 'object' || Object.keys(scope).length === 0) {
    throw new Error('Financial approval requires an explicit, immutable action scope.');
  }
  if (action === 'bitcoin_transfer') {
    const amount = Number(scope.amount);
    const fee = Number(scope.fee);
    const destination = String(scope.destination ?? '');
    if (scope.asset !== 'BTC' || scope.network !== 'Bitcoin Mainnet' ||
      !/^(bc1|[13])[a-km-zA-HJ-NP-Z1-9]{25,90}$/.test(destination) ||
      !Number.isFinite(amount) || amount <= 0 || amount > 21_000_000 ||
      !Number.isFinite(fee) || fee < 0 || fee > amount ||
      Math.abs(amount * 1e8 - Math.round(amount * 1e8)) > 1e-6 ||
      Math.abs(fee * 1e8 - Math.round(fee * 1e8)) > 1e-6) {
      throw new Error('Bitcoin transfer approval must bind exact BTC amount, fee, network and destination.');
    }
    return;
  }
  const recipient = String(scope.recipient ?? scope.destination ?? '').trim();
  const purpose = String(scope.purpose ?? '').trim();
  if (amountUsd === undefined || !Number.isFinite(amountUsd) || amountUsd <= 0 ||
    !recipient || recipient.length > 254 || purpose.length < 5 || purpose.length > 1000) {
    throw new Error('Financial approval requires a positive USD limit, exact recipient and clear purpose.');
  }
}
function mapRow(row: Record<string, any> | undefined): SharedApproval | null {
  if (!row) return null;
  return {
    id: String(row.id), action: row.action as SharedHighImpactAction, summary: String(row.summary),
    ...(row.amount_usd === null ? {} : { amountUsd: Number(row.amount_usd) }),
    ...(row.scope_json === null ? {} : { scope: row.scope_json as Record<string, unknown> }),
    ...(row.scope_hash === null ? {} : { scopeHash: String(row.scope_hash) }),
    status: row.status, createdAt: new Date(row.created_at).toISOString(),
    ...(row.decided_at ? { decidedAt: new Date(row.decided_at).toISOString() } : {}),
    ...(row.decided_by ? { decidedBy: String(row.decided_by) } : {}),
    ...(row.consumed_at ? { consumedAt: new Date(row.consumed_at).toISOString() } : {}),
    ...(row.reservation_id ? { reservationId: String(row.reservation_id) } : {}),
    ...(row.reserved_at ? { reservedAt: new Date(row.reserved_at).toISOString() } : {}),
    ownerUid: String(row.owner_uid),
  };
}

async function ensureSchema(client: Pool | PoolClient = pool): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS jerry_security_approvals (
      id text PRIMARY KEY,
      owner_uid text NOT NULL,
      action text NOT NULL,
      summary text NOT NULL,
      amount_usd double precision,
      scope_json jsonb,
      scope_hash text,
      status text NOT NULL CHECK (status IN ('pending','approved','rejected')),
      created_at timestamptz NOT NULL,
      decided_at timestamptz,
      decided_by text,
      consumed_at timestamptz,
      reservation_id text,
      reserved_at timestamptz
    );
    CREATE INDEX IF NOT EXISTS jerry_security_approvals_owner_status_created
      ON jerry_security_approvals(owner_uid,status,created_at DESC);
    CREATE TABLE IF NOT EXISTS jerry_security_approval_audit (
      seq bigserial PRIMARY KEY,
      owner_uid text NOT NULL,
      actor_uid text NOT NULL,
      event text NOT NULL,
      details jsonb NOT NULL,
      created_at timestamptz NOT NULL,
      previous_hash text NOT NULL,
      entry_hash text NOT NULL UNIQUE
    );
    CREATE INDEX IF NOT EXISTS jerry_security_approval_audit_owner_seq
      ON jerry_security_approval_audit(owner_uid,seq);
    CREATE TABLE IF NOT EXISTS jerry_security_approved_contacts (
      id text PRIMARY KEY, owner_uid text NOT NULL, name text NOT NULL, email text NOT NULL,
      purpose text NOT NULL, status text NOT NULL CHECK(status IN ('active','revoked')),
      created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
    );
    CREATE INDEX IF NOT EXISTS jerry_security_contacts_owner_created
      ON jerry_security_approved_contacts(owner_uid,created_at DESC);
    CREATE TABLE IF NOT EXISTS jerry_security_audit (
      seq bigserial PRIMARY KEY, owner_uid text NOT NULL, actor_uid text NOT NULL, event text NOT NULL,
      details jsonb NOT NULL, created_at timestamptz NOT NULL, previous_hash text NOT NULL,
      entry_hash text NOT NULL UNIQUE
    );
    CREATE INDEX IF NOT EXISTS jerry_security_audit_owner_seq ON jerry_security_audit(owner_uid,seq);
    CREATE TABLE IF NOT EXISTS jerry_security_legacy_audit_archive (id bigserial PRIMARY KEY, owner_uid text NOT NULL, source_entry jsonb NOT NULL, archived_at timestamptz NOT NULL DEFAULT now());
    CREATE INDEX IF NOT EXISTS jerry_security_legacy_audit_owner_id ON jerry_security_legacy_audit_archive(owner_uid,id);
  `);
}

async function audit(client: PoolClient, ownerUid: string, actorUid: string, event: string, details: unknown): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`jerry-approval-audit:${ownerUid}`]);
  const previous = await client.query(
    'SELECT entry_hash FROM jerry_security_approval_audit WHERE owner_uid=$1 ORDER BY seq DESC LIMIT 1', [ownerUid]);
  const previousHash = String(previous.rows[0]?.entry_hash ?? 'GENESIS');
  const createdAt = new Date();
  const canonicalDetails = canonicalize(details);
  const entryHash = sha256([ownerUid, actorUid, event, JSON.stringify(canonicalDetails), createdAt.toISOString(), previousHash].join('|'));
  await client.query(
    'INSERT INTO jerry_security_approval_audit(owner_uid,actor_uid,event,details,created_at,previous_hash,entry_hash) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [ownerUid, actorUid, event, JSON.stringify(canonicalDetails), createdAt, previousHash, entryHash]);
}
async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  await ensureSchema();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally { client.release(); }
}

export async function createSharedApproval(input: {
  action: SharedHighImpactAction; summary: string; amountUsd?: number;
  scope?: Record<string, unknown>; ownerUid: string;
}): Promise<SharedApproval> {
  const ownerUid = input.ownerUid.trim();
  const summary = input.summary.trim();
  if (!ownerUid || !summary || summary.length > 1000) throw new Error('Owner and bounded approval summary are required.');
  validate(input.action, input.amountUsd, input.scope);
  const id = randomUUID();
  return transaction(async (client) => {
    const result = await client.query(
      `INSERT INTO jerry_security_approvals(id,owner_uid,action,summary,amount_usd,scope_json,scope_hash,status,created_at)
       VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,'pending',now()) RETURNING *`,
      [id, ownerUid, input.action, summary, input.amountUsd ?? null,
        input.scope ? JSON.stringify(canonicalize(input.scope)) : null, scopeHash(input.scope) ?? null]);
    await audit(client, ownerUid, ownerUid, 'approval.created', { id, action: input.action, amountUsd: input.amountUsd });
    return mapRow(result.rows[0])!;
  });
}

/**
 * Atomically create one owner-scoped Jerry self-development proposal.
 * A transaction-scoped advisory lock serializes concurrent submissions for
 * the same owner/proposal ID; the uniqueness check and insert share a txn.
 */
/**
 * Atomically attach a pending, task-scoped approval to a persisted task.
 * The task remains waiting_for_approval; only the owner's later decision
 * can move it to queued. No execution ledger row or provider call is created.
 */
export async function createTaskExecutionApproval(input: {
  ownerUid: string;
  tenantId: string;
  taskId: string;
  action: SharedHighImpactAction;
  summary: string;
  amountUsd?: number;
  scope: Record<string, unknown>;
}): Promise<SharedApproval> {
  const ownerUid = input.ownerUid.trim();
  const summary = input.summary.trim();
  if (!ownerUid || ownerUid.length > 256 || !summary || summary.length > 1000 ||
      input.scope.kind !== 'jerry_task_execution' ||
      input.scope.ownerUid !== ownerUid || input.scope.tenantId !== input.tenantId ||
      input.scope.taskId !== input.taskId || input.scope.action !== input.action) {
    throw new Error('A bounded summary and exact owner/task/action approval scope are required.');
  }
  validate(input.action, input.amountUsd, input.scope);
  const id = randomUUID();
  return transaction(async (client) => {
    const locked = await client.query(
      'SELECT task_json FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2 FOR UPDATE',
      [input.taskId, input.tenantId],
    );
    const task = locked.rows[0]?.task_json;
    const current = typeof task === 'string' ? JSON.parse(task) : task;
    if (!current || current.entityType !== 'task' || current.status !== 'waiting_for_approval' ||
        current.authorizationId !== null || current.archivedAt !== null) {
      throw new Error('Task must be active, waiting for approval, and not already linked to an authorization.');
    }
    const now = new Date();
    const next = {
      ...current,
      authorizationId: id,
      version: Number(current.version) + 1,
      updatedAt: now.toISOString(),
      updatedBy: current.createdBy,
    };
    if (!Number.isInteger(next.version) || next.version < 2) {
      throw new Error('Persisted task version is invalid.');
    }
    const inserted = await client.query(
      `INSERT INTO jerry_security_approvals
       (id,owner_uid,action,summary,amount_usd,scope_json,scope_hash,status,created_at)
       VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,'pending',$8) RETURNING *`,
      [id,ownerUid,input.action,summary,input.amountUsd ?? null,
        JSON.stringify(canonicalize(input.scope)),scopeHash(input.scope),now],
    );
    const updated = await client.query(
      `UPDATE jerry_tasks SET status=$3,version=$4,task_json=$5::jsonb,updated_at=$6
       WHERE task_id=$1 AND tenant_id=$2 AND version=$7 AND status='waiting_for_approval'
       RETURNING task_id`,
      [input.taskId,input.tenantId,next.status,next.version,JSON.stringify(next),now,current.version],
    );
    if (updated.rowCount !== 1) throw new Error('Task changed while its owner approval was being created.');
    await client.query(
      `INSERT INTO jerry_task_transition_audit
       (tenant_id,task_id,task_version,actor_id,action,from_status,to_status,occurred_at,reason)
       VALUES($1,$2,$3,$4,'task.authorization_requested',$5,$5,$6,$7)`,
      [input.tenantId,input.taskId,next.version,current.updatedBy?.id ?? current.createdBy?.id,
        current.status,now,'Exact owner approval requested; task remains non-executable'],
    );
    await audit(client,ownerUid,ownerUid,'task.execution_approval_requested',{
      approvalId:id,taskId:input.taskId,tenantId:input.tenantId,action:input.action,
      scopeHash:scopeHash(input.scope),status:'pending',
    });
    return mapRow(inserted.rows[0])!;
  });
}

export async function createSelfDevelopmentApproval(input: {
  ownerUid: string;
  proposalId: string;
  summary: string;
  amountUsd: number;
  scope: Record<string, unknown>;
}): Promise<SharedApproval> {
  const ownerUid = input.ownerUid.trim();
  const proposalId = input.proposalId.trim();
  const summary = input.summary.trim();
  if (!ownerUid || ownerUid.length > 256 || !proposalId || proposalId.length > 128 ||
      !summary || summary.length > 1000) {
    throw new Error('Owner, proposal ID and bounded summary are required.');
  }
  validate('financial_commitment', input.amountUsd, input.scope);
  if (input.scope.kind !== 'jerry_self_development' || input.scope.proposalId !== proposalId) {
    throw new Error('Self-development approval scope must bind the exact proposal ID.');
  }
  const id = randomUUID();
  return transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [
      `jerry-self-development-proposal:${ownerUid}`, proposalId,
    ]);
    const existing = await client.query(
      `SELECT id FROM jerry_security_approvals
        WHERE owner_uid=$1 AND action='financial_commitment'
          AND scope_json->>'kind'='jerry_self_development'
          AND scope_json->>'proposalId'=$2
        LIMIT 1`,
      [ownerUid, proposalId],
    );
    if (existing.rows.length) throw new Error('A proposal with this owner-scoped ID already exists; use a new proposal ID.');
    const result = await client.query(
      `INSERT INTO jerry_security_approvals(id,owner_uid,action,summary,amount_usd,scope_json,scope_hash,status,created_at)
       VALUES($1,$2,'financial_commitment',$3,$4,$5::jsonb,$6,'pending',now()) RETURNING *`,
      [id, ownerUid, summary, input.amountUsd, JSON.stringify(canonicalize(input.scope)), scopeHash(input.scope)],
    );
    await audit(client, ownerUid, ownerUid, 'approval.created', {
      id, action: 'financial_commitment', amountUsd: input.amountUsd,
      kind: 'jerry_self_development', proposalId,
    });
    return mapRow(result.rows[0])!;
  });
}

export async function listSharedApprovals(ownerUid: string, status?: SharedApproval['status']): Promise<SharedApproval[]> {
  await ensureSchema();
  const result = status
    ? await pool.query('SELECT * FROM jerry_security_approvals WHERE owner_uid=$1 AND status=$2 ORDER BY created_at DESC', [ownerUid,status])
    : await pool.query('SELECT * FROM jerry_security_approvals WHERE owner_uid=$1 ORDER BY created_at DESC', [ownerUid]);
  return result.rows.map((row) => mapRow(row)!);
}

export async function getSharedApproval(id: string, ownerUid: string): Promise<SharedApproval | null> {
  await ensureSchema();
  const result = await pool.query('SELECT * FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2', [id,ownerUid]);
  return mapRow(result.rows[0]);
}

export async function decideSharedApproval(id: string, decision: 'approved'|'rejected', actorUid: string): Promise<SharedApproval | null> {
  return transaction(async (client) => {
    const cutoff = new Date(Date.now() - TTL_MS);
    const result = await client.query(
      `UPDATE jerry_security_approvals SET status=$1,decided_at=now(),decided_by=$2
       WHERE id=$3 AND owner_uid=$2 AND status='pending' AND created_at >= $4 RETURNING *`,
      [decision,actorUid,id,cutoff]);
    if (!result.rows[0]) return null;
    const approvalRow = result.rows[0];
    const approvalScope = approvalRow.scope_json as Record<string, unknown> | null;
    if (approvalScope?.kind === 'jerry_task_execution') {
      const taskId = String(approvalScope.taskId ?? '');
      const tenantId = String(approvalScope.tenantId ?? '');
      if (!taskId || !tenantId || approvalScope.ownerUid !== actorUid ||
          typeof approvalScope.taskDefinitionSha256 !== 'string') {
        throw new Error('Task approval scope is malformed; decision was rolled back.');
      }
      const lockedTask = await client.query(
        'SELECT task_json FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2 FOR UPDATE',
        [taskId,tenantId],
      );
      const rawTask = lockedTask.rows[0]?.task_json;
      const task = typeof rawTask === 'string' ? JSON.parse(rawTask) : rawTask;
      if (!task || task.authorizationId !== id || task.status !== 'waiting_for_approval' ||
          task.archivedAt !== null || !Number.isInteger(task.version)) {
        throw new Error('Linked task no longer matches this approval; decision was rolled back.');
      }
      const now = new Date();
      const nextStatus = decision === 'approved' ? 'queued' : 'rejected';
      const nextTask = {
        ...task, status: nextStatus, version: task.version + 1,
        updatedAt: now.toISOString(), updatedBy: task.createdBy,
      };
      const changed = await client.query(
        `UPDATE jerry_tasks SET status=$3,version=$4,task_json=$5::jsonb,updated_at=$6
         WHERE task_id=$1 AND tenant_id=$2 AND version=$7 AND status='waiting_for_approval'
         RETURNING task_id`,
        [taskId,tenantId,nextStatus,nextTask.version,JSON.stringify(nextTask),now,task.version],
      );
      if (changed.rowCount !== 1) throw new Error('Linked task changed during owner decision; decision was rolled back.');
      await client.query(
        `INSERT INTO jerry_task_transition_audit
         (tenant_id,task_id,task_version,actor_id,action,from_status,to_status,occurred_at,reason)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [tenantId,taskId,nextTask.version,task.updatedBy?.id ?? task.createdBy?.id,
          decision === 'approved' ? 'task.owner_approved' : 'task.owner_rejected',
          task.status,nextStatus,now,'Owner decision applied atomically with approval record'],
      );
    }
    await audit(client, actorUid, actorUid, 'approval.decided', { id, decision, decidedAt: approvalRow.decided_at });
    return mapRow(approvalRow);
  });
}

/**
 * Revoke an approved owner authorization before it is consumed. A reservation
 * may exist on a queued or claimed execution; it is deliberately retained
 * until that execution's guarded pre-start cancellation releases it. The
 * execution-start transaction and this update serialize on the approval row:
 * whichever commits first determines whether execution began or revocation won.
 */
export async function revokeSharedApproval(id: string, actorUid: string): Promise<SharedApproval | null> {
  const ownerUid = actorUid.trim();
  if (!ownerUid || ownerUid.length > 256 || !id.trim() || id.length > 256) {
    throw new Error('A valid owner and approval ID are required for revocation.');
  }
  return transaction(async (client) => {
    const result = await client.query(
      `UPDATE jerry_security_approvals
       SET status='rejected',decided_at=clock_timestamp(),decided_by=$2
       WHERE id=$1 AND owner_uid=$2 AND status='approved' AND consumed_at IS NULL
       RETURNING *`,
      [id,ownerUid],
    );
    if (!result.rows[0]) return null;
    const approvalRow = result.rows[0];
    const approvalScope = approvalRow.scope_json as Record<string, unknown> | null;
    if (approvalScope?.kind === 'jerry_task_execution') {
      const taskId = String(approvalScope.taskId ?? '');
      const tenantId = String(approvalScope.tenantId ?? '');
      if (!taskId || !tenantId || approvalScope.ownerUid !== ownerUid) {
        throw new Error('Revoked task approval scope is malformed; revocation was rolled back.');
      }
      const lockedTask = await client.query(
        'SELECT task_json FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2 FOR UPDATE',
        [taskId,tenantId],
      );
      const rawTask = lockedTask.rows[0]?.task_json;
      const task = typeof rawTask === 'string' ? JSON.parse(rawTask) : rawTask;
      if (!task || task.authorizationId !== id || task.status !== 'queued' ||
          task.archivedAt !== null || !Number.isInteger(task.version)) {
        throw new Error('Linked queued task no longer matches this approval; revocation was rolled back.');
      }
      const now = new Date();
      const nextTask = {
        ...task,status:'rejected',version:task.version+1,
        updatedAt:now.toISOString(),updatedBy:task.createdBy,
      };
      const changedTask = await client.query(
        `UPDATE jerry_tasks SET status='rejected',version=$3,task_json=$4::jsonb,updated_at=$5
         WHERE task_id=$1 AND tenant_id=$2 AND version=$6 AND status='queued'
         RETURNING task_id`,
        [taskId,tenantId,nextTask.version,JSON.stringify(nextTask),now,task.version],
      );
      if (changedTask.rowCount !== 1) {
        throw new Error('Linked task changed during owner revocation; revocation was rolled back.');
      }
      await client.query(
        `INSERT INTO jerry_task_transition_audit
         (tenant_id,task_id,task_version,actor_id,action,from_status,to_status,occurred_at,reason)
         VALUES($1,$2,$3,$4,'task.owner_approval_revoked','queued','rejected',$5,$6)`,
        [tenantId,taskId,nextTask.version,task.updatedBy?.id ?? task.createdBy?.id,
          now,'Owner revoked the unconsumed execution approval'],
      );
    }
    await audit(client,ownerUid,ownerUid,'approval.revoked',{
      id, reservationId:approvalRow.reservation_id ?? null,
      revokedAt:approvalRow.decided_at,
      executionAuthorizationInvalidated:true,
    });
    return mapRow(approvalRow);
  });
}

export async function reserveSharedApproval(
  id: string, action: SharedHighImpactAction, ownerUid: string, reservationId: string,
  expectedScope?: Record<string, unknown>,
): Promise<SharedApproval | null> {
  return withSharedExecutionLease(async () => transaction(async (client) => {
    const control = await client.query('SELECT stopped FROM jerry_execution_control WHERE id=1');
    if (control.rows[0]?.stopped !== false) throw new Error('Shared emergency stop is active or unavailable.');
    const cutoff = new Date(Date.now() - TTL_MS);
    const result = await client.query(
      `UPDATE jerry_security_approvals SET reservation_id=$1,reserved_at=now()
       WHERE id=$2 AND owner_uid=$3 AND action=$4 AND status='approved' AND consumed_at IS NULL
       AND (created_at >= $5 OR reservation_id=$1)
       AND ($6::text IS NULL OR scope_hash=$6)
       AND (reservation_id IS NULL OR reservation_id=$1)
       RETURNING *`,
      [reservationId,id,ownerUid,action,cutoff,scopeHash(expectedScope) ?? null]);
    if (!result.rows[0]) return null;
    await audit(client, ownerUid, ownerUid, 'approval.reserved', { id, action, reservationId });
    return mapRow(result.rows[0]);
  }));
}

export async function finalizeSharedApprovalReservation(id: string, ownerUid: string, reservationId: string): Promise<SharedApproval | null> {
  return transaction(async (client) => {
    const result = await client.query(
      `UPDATE jerry_security_approvals SET consumed_at=now(),reservation_id=NULL,reserved_at=NULL
       WHERE id=$1 AND owner_uid=$2 AND status='approved' AND consumed_at IS NULL AND reservation_id=$3 RETURNING *`,
      [id,ownerUid,reservationId]);
    if (!result.rows[0]) return null;
    await audit(client, ownerUid, ownerUid, 'approval.consumed', { id, reservationId, consumedAt: result.rows[0].consumed_at });
    return mapRow(result.rows[0]);
  });
}

/**
 * Release an exact, still-unconsumed reservation inside the caller's
 * transaction. Execution cancellation and approval release must commit or
 * roll back together; callers must not release before proving their own
 * guarded state transition succeeded.
 */
export async function releaseSharedApprovalReservationInTransaction(
  client: PoolClient,
  id: string,
  ownerUid: string,
  reservationId: string,
): Promise<boolean> {
  await ensureSchema(client);
  const result = await client.query(
    `UPDATE jerry_security_approvals SET reservation_id=NULL,reserved_at=NULL
     WHERE id=$1 AND owner_uid=$2 AND consumed_at IS NULL AND reservation_id=$3
     RETURNING id`,
    [id,ownerUid,reservationId],
  );
  if (!result.rows[0]) return false;
  await audit(client,ownerUid,ownerUid,'approval.reservation_released',{id,reservationId});
  return true;
}

export async function releaseSharedApprovalReservation(id: string, ownerUid: string, reservationId: string): Promise<boolean> {
  return transaction(client => releaseSharedApprovalReservationInTransaction(client,id,ownerUid,reservationId));
}

export async function consumeSharedApproval(
  id: string, action: SharedHighImpactAction, ownerUid: string, expectedScope?: Record<string, unknown>,
): Promise<SharedApproval | null> {
  return withSharedExecutionLease(async () => transaction(async (client) => {
    const cutoff = new Date(Date.now() - TTL_MS);
    const result = await client.query(
      `UPDATE jerry_security_approvals SET consumed_at=now()
       WHERE id=$1 AND owner_uid=$2 AND action=$3 AND status='approved' AND consumed_at IS NULL
       AND reservation_id IS NULL AND created_at >= $4 AND ($5::text IS NULL OR scope_hash=$5)
       RETURNING *`,
      [id,ownerUid,action,cutoff,scopeHash(expectedScope) ?? null]);
    if (!result.rows[0]) return null;
    await audit(client, ownerUid, ownerUid, 'approval.consumed', { id, action, consumedAt: result.rows[0].consumed_at });
    return mapRow(result.rows[0]);
  }));
}


export interface SharedSecuritySnapshot {
  version: 1;
  approvals: Array<Record<string, unknown>>;
  contacts: Array<Record<string, unknown>>;
  audit: Array<Record<string, unknown>>;
  legacyAuditArchive?: Array<Record<string, unknown>>;
}

export async function exportSharedSecuritySnapshot(ownerUid: string): Promise<SharedSecuritySnapshot> {
  await ensureSchema();
  const [approvals, contacts, auditRows, legacyAudit] = await Promise.all([
    pool.query(`SELECT id,action,summary,amount_usd AS "amountUsd",scope_json AS "scopeJson",scope_hash AS "scopeHash",
      status,created_at AS "createdAt",decided_at AS "decidedAt",decided_by AS "decidedBy",
      consumed_at AS "consumedAt" FROM jerry_security_approvals WHERE owner_uid=$1 ORDER BY created_at`, [ownerUid]),
    pool.query(`SELECT id,name,email,purpose,status,created_at AS "createdAt",updated_at AS "updatedAt"
      FROM jerry_security_approved_contacts WHERE owner_uid=$1 ORDER BY created_at`, [ownerUid]),
    pool.query(`SELECT seq,actor_uid AS "actorUid",event,details,created_at AS "createdAt",
      previous_hash AS "previousHash",entry_hash AS "entryHash"
      FROM jerry_security_audit WHERE owner_uid=$1 ORDER BY seq`, [ownerUid]),
    pool.query('SELECT source_entry AS "sourceEntry" FROM jerry_security_legacy_audit_archive WHERE owner_uid=$1 ORDER BY id',[ownerUid]),
  ]);
  return { version: 1, approvals: approvals.rows, contacts: contacts.rows, audit: auditRows.rows,
    legacyAuditArchive: legacyAudit.rows.map(row => row.sourceEntry) };
}

/**
 * Restores contact and audit history under the same transaction as consuming
 * the exact restore approval. Historical approvals are imported as inert:
 * pending approvals become rejected and every imported approved approval is
 * marked consumed, preventing backup restore from reviving spending authority.
 */
export async function restoreSharedSecuritySnapshot(
  snapshot: SharedSecuritySnapshot, ownerUid: string, approvalId: string,
): Promise<void> {
  await transaction(async (client) => {
    const expectedScope = scopeHash({ operation: 'security_backup_restore' });
    const consumed = await client.query(
      `UPDATE jerry_security_approvals SET consumed_at=now()
       WHERE id=$1 AND owner_uid=$2 AND action='high_impact_change' AND status='approved'
       AND consumed_at IS NULL AND reservation_id IS NULL AND created_at >= $3 AND scope_hash=$4
       RETURNING id`,
      [approvalId, ownerUid, new Date(Date.now()-TTL_MS), expectedScope]);
    if (consumed.rowCount !== 1) throw new Error('A fresh approved high-impact restore authorization is required.');
    await audit(client, ownerUid, ownerUid, 'approval.consumed', { id: approvalId, operation: 'security_backup_restore' });

    await client.query('DELETE FROM jerry_security_approved_contacts WHERE owner_uid=$1', [ownerUid]);
    await client.query('DELETE FROM jerry_security_audit WHERE owner_uid=$1', [ownerUid]);
    await client.query('DELETE FROM jerry_security_legacy_audit_archive WHERE owner_uid=$1', [ownerUid]);
    await client.query("UPDATE jerry_security_approvals SET status=CASE WHEN status='pending' THEN 'rejected' ELSE status END, consumed_at=CASE WHEN status='approved' THEN COALESCE(consumed_at,now()) ELSE consumed_at END, reservation_id=NULL, reserved_at=NULL WHERE owner_uid=$1 AND consumed_at IS NULL", [ownerUid]);
    for (const contact of snapshot.contacts) {
      await client.query(
        `INSERT INTO jerry_security_approved_contacts(id,owner_uid,name,email,purpose,status,created_at,updated_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [String(contact.id),ownerUid,String(contact.name),String(contact.email),String(contact.purpose),
          contact.status === 'active' ? 'active' : 'revoked',contact.createdAt,contact.updatedAt]);
    }
    for (const entry of [...(snapshot.legacyAuditArchive ?? []), ...snapshot.audit]) {
      await client.query('INSERT INTO jerry_security_legacy_audit_archive(owner_uid,source_entry) VALUES($1,$2::jsonb)',
        [ownerUid, JSON.stringify(entry)]);
    }
    for (const item of snapshot.approvals) {
      const originalStatus = item.status;
      const importedStatus = originalStatus === 'pending' ? 'rejected'
        : originalStatus === 'approved' || originalStatus === 'rejected' ? originalStatus : 'rejected';
      const consumedAt = importedStatus === 'approved' ? (item.consumedAt ? new Date(String(item.consumedAt)) : new Date()) : null;
      await client.query(
        `INSERT INTO jerry_security_approvals(id,owner_uid,action,summary,amount_usd,scope_json,scope_hash,status,
          created_at,decided_at,decided_by,consumed_at,reservation_id,reserved_at)
         VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,NULL,NULL)
         ON CONFLICT(id) DO NOTHING`,
        [String(item.id),ownerUid,String(item.action),String(item.summary),item.amountUsd ?? null,
          item.scopeJson ? JSON.stringify(item.scopeJson) : item.scope ? JSON.stringify(item.scope) : null,
          String(item.scopeHash ?? ''),importedStatus,item.createdAt,item.decidedAt ?? null,
          item.decidedBy ?? null,consumedAt]);
    }
    await appendSharedSecurityAudit(client, ownerUid, ownerUid, 'security.backup.restored',
      { approvalId, approvalCount: snapshot.approvals.length, contactCount: snapshot.contacts.length },
      new Date(), undefined, undefined);
  });
}

export interface SharedSecurityAuditEntry {
  seq: number; actorUid: string; event: string; details: unknown; createdAt: string;
  previousHash: string; entryHash: string;
}
async function appendSharedSecurityAudit(
  client: PoolClient, ownerUid: string, actorUid: string, event: string, details: unknown,
  createdAt = new Date(), suppliedPrevious?: string, suppliedHash?: string,
): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`jerry-security-audit:${ownerUid}`]);
  const previous = await client.query('SELECT entry_hash FROM jerry_security_audit WHERE owner_uid=$1 ORDER BY seq DESC LIMIT 1',[ownerUid]);
  const previousHash = suppliedPrevious ?? String(previous.rows[0]?.entry_hash ?? 'GENESIS');
  const canonicalDetails = canonicalize(details);
  const entryHash = suppliedHash ?? sha256(`${previousHash}\n${createdAt.toISOString()}\n${actorUid}\n${event}\n${JSON.stringify(canonicalDetails)}`);
  await client.query(
    `INSERT INTO jerry_security_audit(owner_uid,actor_uid,event,details,created_at,previous_hash,entry_hash)
     VALUES($1,$2,$3,$4,$5,$6,$7)`,
    [ownerUid,actorUid,event,JSON.stringify(canonicalDetails),createdAt,previousHash,entryHash]);
}
export async function listSharedSecurityAudit(ownerUid: string, limit = 100): Promise<SharedSecurityAuditEntry[]> {
  await ensureSchema();
  const safeLimit = Math.min(500,Math.max(1,Math.floor(limit)));
  const result = await pool.query(
    `SELECT seq,actor_uid AS "actorUid",event,details,created_at AS "createdAt",
      previous_hash AS "previousHash",entry_hash AS "entryHash"
     FROM jerry_security_audit WHERE owner_uid=$1 ORDER BY seq DESC LIMIT $2`,[ownerUid,safeLimit]);
  return result.rows;
}
export async function verifySharedSecurityAudit(ownerUid: string): Promise<{valid:boolean;count:number}> {
  await ensureSchema();
  const result = await pool.query(
    'SELECT actor_uid AS "actorUid",event,details,created_at AS "createdAt",previous_hash AS "previousHash",entry_hash AS "entryHash" FROM jerry_security_audit WHERE owner_uid=$1 ORDER BY seq',[ownerUid]);
  let previous = 'GENESIS';
  for (const row of result.rows) {
    const expected = sha256(`${previous}\n${new Date(row.createdAt).toISOString()}\n${row.actorUid}\n${row.event}\n${JSON.stringify(canonicalize(row.details))}`);
    if (row.previousHash !== previous || row.entryHash !== expected) return {valid:false,count:result.rows.length};
    previous = row.entryHash;
  }
  return {valid:true,count:result.rows.length};
}
export async function appendSharedSecurityAuditInTransaction(
  client: PoolClient, ownerUid: string, event: string, details: unknown,
): Promise<void> {
  const normalizedOwnerUid = ownerUid.trim();
  if (!normalizedOwnerUid || normalizedOwnerUid.length > 256) {
    throw new Error('A valid owner identity is required for the security audit.');
  }
  await ensureSchema(client);
  await appendSharedSecurityAudit(client,normalizedOwnerUid,normalizedOwnerUid,event,details);
}

export async function auditSharedSecurityEvent(ownerUid: string, event: string, details: unknown): Promise<void> {
  await transaction(async client => appendSharedSecurityAudit(client,ownerUid,ownerUid,event,details));
}

export interface SharedApprovedContact { id:string; name:string; email:string; purpose:string; status:'active'|'revoked'; createdAt:string; updatedAt:string; }
export async function createSharedContact(input:{name:string;email:string;purpose:string;ownerUid:string}):Promise<SharedApprovedContact>{
  return transaction(async client=>{
    const id=randomUUID(), createdAt=new Date();
    const result=await client.query("INSERT INTO jerry_security_approved_contacts(id,owner_uid,name,email,purpose,status,created_at,updated_at) VALUES($1,$2,$3,$4,$5,'active',$6,$6) RETURNING id,name,email,purpose,status,created_at AS \"createdAt\",updated_at AS \"updatedAt\"",[id,input.ownerUid,input.name.trim().slice(0,120),input.email.trim().toLowerCase().slice(0,254),input.purpose.trim().slice(0,500),createdAt]);
    await appendSharedSecurityAudit(client,input.ownerUid,input.ownerUid,'approved_contact.created',{id,email:input.email.trim().toLowerCase()});
    return result.rows[0];
  });
}
export async function listSharedContacts(ownerUid:string):Promise<SharedApprovedContact[]>{
  await ensureSchema();
  const r=await pool.query('SELECT id,name,email,purpose,status,created_at AS "createdAt",updated_at AS "updatedAt" FROM jerry_security_approved_contacts WHERE owner_uid=$1 ORDER BY created_at DESC',[ownerUid]);
  return r.rows;
}
export async function setSharedContactStatus(id:string,status:'active'|'revoked',ownerUid:string):Promise<SharedApprovedContact|null>{
  return transaction(async client=>{
    const r=await client.query('UPDATE jerry_security_approved_contacts SET status=$1,updated_at=now() WHERE id=$2 AND owner_uid=$3 RETURNING id,name,email,purpose,status,created_at AS "createdAt",updated_at AS "updatedAt"',[status,id,ownerUid]);
    if(!r.rows[0])return null;
    await appendSharedSecurityAudit(client,ownerUid,ownerUid,'approved_contact.status_changed',{id,status});
    return r.rows[0];
  });
}

/**
 * Consume an exact reserved approval inside a caller-owned transaction.
 * The caller must already hold the shared execution-control lease and must
 * roll back the transaction if its corresponding execution transition fails.
 */
export async function consumeReservedApprovalInTransaction(
  client: PoolClient,
  input: {
    id: string;
    ownerUid: string;
    action: SharedHighImpactAction;
    reservationId: string;
    scopeHash: string;
    expectedScope: Record<string, unknown>;
  },
): Promise<boolean> {
  const result = await client.query(
    `UPDATE jerry_security_approvals
     SET consumed_at=clock_timestamp(),reservation_id=NULL,reserved_at=NULL
     WHERE id=$1 AND owner_uid=$2 AND action=$3 AND status='approved'
       AND consumed_at IS NULL AND reservation_id=$4 AND scope_hash=$5
       AND scope_json=$6::jsonb
       AND created_at >= clock_timestamp()-interval '15 minutes'
     RETURNING id`,
    [input.id,input.ownerUid,input.action,input.reservationId,input.scopeHash,
      JSON.stringify(canonicalize(input.expectedScope))],
  );
  if (result.rowCount !== 1) return false;
  await audit(client,input.ownerUid,input.ownerUid,'approval.consumed',{
    id: input.id, reservationId: input.reservationId, consumedAt: new Date().toISOString(),
    executionStart: true,
  });
  return true;
}
