import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { createPool } from './index.ts';
import { getOrCreateUser } from './users.ts';
import { withSharedExecutionLease } from './executionControl.ts';
import { createSharedApproval, consumeReservedApprovalInTransaction, hashSharedApprovalScope } from './approvalStore.ts';

const pool = createPool();

function fingerprint(item: { title: string; description: string; agent_role: string }): string {
  return createHash('sha256')
    .update(JSON.stringify([item.title, item.description, item.agent_role]), 'utf8')
    .digest('hex');
}

function approvalScope(item: { id: string; project_id: string; title: string; description: string; agent_role: string }) {
  return {
    operation: 'engineering_task_release',
    workItemId: item.id,
    projectId: item.project_id,
    taskFingerprint: fingerprint(item),
  };
}

/** Create a short-lived owner decision bound to the task's current immutable content. */
export async function requestEngineeringTaskApproval(uid: string, email: string, workItemId: string) {
  const user = await getOrCreateUser(uid, email);
  if (!user) throw new Error('Authenticated owner record could not be resolved.');
  const selected = await pool.query(
    `SELECT id,project_id,title,description,agent_role,status,approval_required,approval_id
       FROM engineering_work_items WHERE id=$1 AND user_id=$2`,
    [workItemId, user.id],
  );
  const item = selected.rows[0];
  if (!item || !['awaiting_approval', 'interrupted', 'paused'].includes(item.status) || item.approval_required !== true) {
    throw new Error('Only an owner-scoped approval-required task awaiting, paused or interrupted can request release.');
  }
  const scope = approvalScope(item);
  const approval = await createSharedApproval({
    action: 'high_impact_change',
    summary: `Release engineering task: ${String(item.title).slice(0, 180)}`,
    scope,
    ownerUid: uid,
  });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const updated = await client.query(
      `UPDATE engineering_work_items SET status='awaiting_approval',approval_id=$1,updated_at=now()
        WHERE id=$2 AND user_id=$3 AND status IN ('awaiting_approval','interrupted','paused')
          AND approval_required=true AND title=$4 AND description=$5 AND agent_role=$6
          AND approval_id IS NOT DISTINCT FROM $7
        RETURNING id`,
      [approval.id, workItemId, user.id, item.title, item.description, item.agent_role, item.approval_id],
    );
    if (updated.rowCount !== 1) throw new Error('Task changed while its approval request was being created.');
    await client.query(
      `INSERT INTO engineering_audit(id,user_id,project_id,actor,event,details_json,created_at)
       VALUES($1,$2,$3,'owner','work_item.approval_requested',$4::jsonb,now())`,
      [randomUUID(), user.id, item.project_id, JSON.stringify({ workItemId, approvalId: approval.id })],
    );
    await client.query('COMMIT');
    return approval;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Consume the exact owner approval and queue the unchanged task in one database
 * transaction while holding the shared emergency-stop lease. Any failure rolls
 * back both the approval consumption and the task transition.
 */
export async function releaseEngineeringTaskWithApproval(
  uid: string, email: string, workItemId: string, approvalId: string,
) {
  const user = await getOrCreateUser(uid, email);
  if (!user) throw new Error('Authenticated owner record could not be resolved.');
  if (!approvalId || approvalId.length > 128) throw new Error('A valid approval ID is required.');
  return withSharedExecutionLease(async () => {
    const client: PoolClient = await pool.connect();
    try {
      await client.query('BEGIN');
      const selected = await client.query(
        `SELECT wi.id,wi.project_id,wi.title,wi.description,wi.agent_role,wi.status,
                wi.approval_required,wi.approval_id
           FROM engineering_work_items wi
           JOIN engineering_projects p ON p.id=wi.project_id AND p.user_id=wi.user_id
          WHERE wi.id=$1 AND wi.user_id=$2
          FOR UPDATE OF wi`,
        [workItemId, user.id],
      );
      const item = selected.rows[0];
      if (!item || item.status !== 'awaiting_approval' || item.approval_required !== true ||
          item.approval_id !== approvalId) {
        throw new Error('Task is not awaiting this exact owner approval.');
      }
      const scope = approvalScope(item);
      const scopeHash = hashSharedApprovalScope(scope);
      const reservationId = randomUUID();
      const reserved = await client.query(
        `UPDATE jerry_security_approvals
            SET reservation_id=$1,reserved_at=clock_timestamp()
          WHERE id=$2 AND owner_uid=$3 AND action='high_impact_change'
            AND status='approved' AND consumed_at IS NULL AND reservation_id IS NULL
            AND created_at >= clock_timestamp()-interval '15 minutes'
            AND scope_hash=$4
          RETURNING id`,
        [reservationId, approvalId, uid, scopeHash],
      );
      if (reserved.rowCount !== 1) {
        throw new Error('A fresh, approved, unused authorization for this exact task is required.');
      }
      const consumed = await consumeReservedApprovalInTransaction(client, {
        id: approvalId, ownerUid: uid, action: 'high_impact_change', reservationId, scopeHash,
      });
      if (!consumed) throw new Error('The task approval could not be safely consumed.');
      const updated = await client.query(
        `UPDATE engineering_work_items SET status='queued',updated_at=now()
          WHERE id=$1 AND user_id=$2 AND status='awaiting_approval'
            AND approval_required=true AND approval_id=$3
          RETURNING id,status,project_id`,
        [workItemId, user.id, approvalId],
      );
      if (updated.rowCount !== 1) throw new Error('Task state changed before approval release.');
      await client.query(
        `INSERT INTO engineering_audit(id,user_id,project_id,actor,event,details_json,created_at)
         VALUES($1,$2,$3,'owner','work_item.approval_released',$4::jsonb,now())`,
        [randomUUID(), user.id, item.project_id,
          JSON.stringify({ workItemId, approvalId, taskFingerprint: fingerprint(item) })],
      );
      await client.query('COMMIT');
      return { id: workItemId, status: 'queued' as const, approvalId };
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
      throw error;
    } finally {
      client.release();
    }
  });
}
