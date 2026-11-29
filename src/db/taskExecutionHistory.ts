import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';
import { appendSharedSecurityAuditInTransaction } from './approvalStore.ts';

export interface OwnerTaskExecutionHistoryItem {
  executionId: string;
  taskId: string;
  action: string;
  status: string;
  attemptCount: number;
  maxAttempts: number;
  failureCode: string | null;
  externalReference: string | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  attempts: Array<{
    attemptNumber: number;
    status: string;
    workerId: string;
    startedAt: string;
    finishedAt: string | null;
    failureCode: string | null;
  }>;
  events: Array<{
    eventType: string;
    workerId: string;
    createdAt: string;
  }>;
  reviewNotes: Array<{
    noteId: string;
    disposition: 'reviewed' | 'needs_follow_up';
    note: string;
    createdAt: string;
  }>;
}

export async function listOwnerTaskExecutionHistory(
  ownerUid: string,
  limit = 50,
  database: Pool = createPool(),
): Promise<OwnerTaskExecutionHistoryItem[]> {
  const normalizedOwner = ownerUid.trim();
  if (!normalizedOwner || normalizedOwner.length > 256) {
    throw new Error('A valid authenticated owner identity is required.');
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error('Execution history limit must be between 1 and 100.');
  }
  const result = await database.query(
    `SELECT execution.execution_id AS "executionId",
            execution.task_id AS "taskId",
            execution.action,
            execution.status,
            execution.attempt_count AS "attemptCount",
            execution.max_attempts AS "maxAttempts",
            execution.failure_code AS "failureCode",
            execution.external_reference AS "externalReference",
            execution.created_at AS "createdAt",
            execution.updated_at AS "updatedAt",
            execution.started_at AS "startedAt",
            execution.finished_at AS "finishedAt",
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'attemptNumber',attempt.attempt_number,
                'status',attempt.status,
                'workerId',attempt.worker_id,
                'startedAt',attempt.started_at,
                'finishedAt',attempt.finished_at,
                'failureCode',attempt.failure_code
              ) ORDER BY attempt.attempt_number)
              FROM jerry_task_execution_attempts attempt
              WHERE attempt.execution_id=execution.execution_id
                AND attempt.tenant_id=execution.tenant_id
            ),'[]'::jsonb) AS attempts,
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'eventType',event.event_type,
                'workerId',event.worker_id,
                'createdAt',event.created_at
              ) ORDER BY event.created_at,event.event_id)
              FROM jerry_task_execution_events event
              WHERE event.execution_id=execution.execution_id
                AND event.tenant_id=execution.tenant_id
            ),'[]'::jsonb) AS events,
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'noteId',note.note_id,
                'disposition',note.disposition,
                'note',note.note,
                'createdAt',note.created_at
              ) ORDER BY note.created_at,note.note_id)
              FROM jerry_task_execution_review_notes note
              WHERE note.execution_id=execution.execution_id
                AND note.tenant_id=execution.tenant_id
                AND note.owner_uid=execution.owner_uid
            ),'[]'::jsonb) AS "reviewNotes"
       FROM jerry_task_executions execution
       WHERE execution.owner_uid=$1
       ORDER BY execution.created_at DESC,execution.execution_id DESC
       LIMIT $2`,
    [normalizedOwner,limit],
  );
  return result.rows as OwnerTaskExecutionHistoryItem[];
}

/**
 * Append an owner review annotation. This is deliberately not a retry,
 * status transition, approval, or provider action.
 */
export async function addOwnerTaskExecutionReviewNote(input: {
  ownerUid: string;
  executionId: string;
  disposition: 'reviewed' | 'needs_follow_up';
  note: string;
  database?: Pool;
}): Promise<{ noteId: string; executionId: string; disposition: 'reviewed' | 'needs_follow_up'; note: string; createdAt: string }> {
  const ownerUid = input.ownerUid.trim();
  const note = input.note.trim();
  if (!ownerUid || ownerUid.length > 256 ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.executionId) ||
      !['reviewed','needs_follow_up'].includes(input.disposition) ||
      !note || note.length > 2000) {
    throw new Error('Provide a valid execution, review disposition and note (1–2000 characters).');
  }
  const pool = input.database ?? createPool();
  const client: PoolClient = await pool.connect();
  const noteId = randomUUID();
  try {
    await client.query('BEGIN');
    const execution = await client.query(
      `SELECT execution_id,tenant_id,status FROM jerry_task_executions
       WHERE execution_id=$1 AND owner_uid=$2 FOR SHARE`,
      [input.executionId,ownerUid],
    );
    if (execution.rowCount !== 1) throw new Error('Execution history item was not found for this owner.');
    const row = execution.rows[0];
    const created = await client.query(
      `INSERT INTO jerry_task_execution_review_notes
       (note_id,execution_id,tenant_id,owner_uid,disposition,note)
       VALUES($1,$2,$3,$4,$5,$6)
       RETURNING created_at AS "createdAt"`,
      [noteId,input.executionId,row.tenant_id,ownerUid,input.disposition,note],
    );
    await appendSharedSecurityAuditInTransaction(client,ownerUid,'task.execution_owner_reviewed',{
      noteId,
      executionId:input.executionId,
      tenantId:row.tenant_id,
      executionStatusAtReview:row.status,
      disposition:input.disposition,
      note,
      ledgerStatusChanged:false,
      retryAuthorized:false,
      dispatchPerformed:false,
      externalActionsPerformed:false,
    });
    await client.query('COMMIT');
    return {
      noteId,
      executionId:input.executionId,
      disposition:input.disposition,
      note,
      createdAt:new Date(created.rows[0].createdAt).toISOString(),
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
