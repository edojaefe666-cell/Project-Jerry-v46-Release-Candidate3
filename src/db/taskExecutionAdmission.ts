import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { createPool } from './index.ts';
import { withSharedExecutionLease } from './executionControl.ts';
import { PostgresTaskRepository } from './taskRepository.ts';
import { appendSharedSecurityAuditInTransaction, releaseSharedApprovalReservation } from './approvalStore.ts';
import { buildTaskExecutionApprovalScope, reserveTaskExecutionApproval } from '../lib/taskExecutionApproval.ts';
import type { Task, UUID } from '../lib/orchestration/model.ts';

/**
 * Create a high-entropy key for one logical execution admission.
 *
 * Generate it once before the first admission request and persist/reuse that
 * exact value if the request must be retried. Never generate a new key for a
 * retry or worker attempt: the durable ledger and provider must see the same
 * key for the same logical operation. This key is an identifier, not approval.
 */
export function createTaskExecutionIdempotencyKey(): string {
  return `jerry_exec_${randomUUID()}`;
}

export type AdmittedTaskExecution = {
  executionId: string;
  tenantId: UUID;
  taskId: UUID;
  approvalId: string;
  idempotencyKey: string;
  stopEpoch: number;
  status: 'admitted' | 'claimed' | 'executing' | 'succeeded' | 'failed' | 'cancelled' | 'interrupted' | 'reconciliation_required';
  reused: boolean;
};

const pool: Pool = createPool();
const ACTIONS = new Set([
  'outgoing_payment', 'bitcoin_transfer', 'purchase', 'subscription',
  'contract', 'financial_commitment', 'confidential_external_share', 'high_impact_change',
]);
const TASK_ACTION: Partial<Record<Task['kind'], string>> = {
  financial: 'financial_commitment',
  investment: 'financial_commitment',
  purchase: 'purchase',
  contract: 'contract',
  external_communication: 'confidential_external_share',
  deployment: 'high_impact_change',
  device_action: 'high_impact_change',
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonicalize(item)]));
  }
  return value;
}
function canonicalJson(value: unknown): string {
  const json = JSON.stringify(canonicalize(value));
  if (json === undefined) throw new Error('Execution payload must be JSON serializable.');
  return json;
}
function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function assertTaskExecutionActionMatches(task: Task, action: string): void {
  const allowed = task.kind === 'financial'
    ? ['outgoing_payment', 'bitcoin_transfer', 'financial_commitment']
    : TASK_ACTION[task.kind] ? [TASK_ACTION[task.kind]] : [];
  if (!ACTIONS.has(action) || !allowed.includes(action)) {
    throw new Error('Requested action does not match the task kind approval policy.');
  }
}

export function assertTaskExecutionAdmissionReady(input: {
  task: Task;
  dependencies: readonly Task[];
  ownerUid: string;
  approvalId: string;
}): void {
  const { task } = input;
  if (!input.ownerUid.trim() || input.ownerUid.length > 256) {
    throw new Error('Authenticated owner identity is required.');
  }
  if (task.status !== 'queued') throw new Error('Only an owner-authorized queued task can be admitted.');
  if (!task.authorizationId || task.authorizationId !== input.approvalId) {
    throw new Error('Task authorization reference must match the exact owner approval.');
  }
  if (!TASK_ACTION[task.kind]) {
    throw new Error('Task kind is not in the explicitly supported high-impact execution registry.');
  }
  const byId = new Map(input.dependencies.map(dependency => [dependency.id, dependency]));
  for (const dependencyId of task.dependencyTaskIds) {
    const dependency = byId.get(dependencyId);
    if (!dependency || dependency.tenantId !== task.tenantId ||
        dependency.status !== 'completed' || !dependency.verificationId) {
      throw new Error('Every task dependency must exist in this tenant and be completed with independent verification.');
    }
  }
  if (!Number.isInteger(task.maxAttempts) || task.maxAttempts < 1 ||
      !Number.isInteger(task.resourceBudget.maxAttempts) || task.resourceBudget.maxAttempts < 1) {
    throw new Error('Task execution attempt limits are invalid.');
  }
}

/**
 * Convert one exact owner-approved queued task into a durable ledger admission.
 * This function never calls a provider. The emergency-stop shared lease covers
 * the final re-read and insert, so a stop cannot race the admission transaction.
 */
export async function admitTaskExecution(input: {
  taskId: UUID;
  tenantId: UUID;
  ownerUid: string;
  action: Parameters<typeof buildTaskExecutionApprovalScope>[0]['action'];
  payload: Record<string, unknown>;
  approvalId: string;
  idempotencyKey: string;
  database?: Pool;
}): Promise<AdmittedTaskExecution> {
  const db = input.database ?? pool;
  const ownerUid = input.ownerUid.trim();
  const idempotencyKey = input.idempotencyKey.trim();
  if (!ownerUid || ownerUid.length > 256 || !idempotencyKey || idempotencyKey.length > 256) {
    throw new Error('Owner identity and bounded idempotency key are required.');
  }
  if (!ACTIONS.has(input.action)) throw new Error('Execution action is not allowlisted.');
  if (!input.payload || Array.isArray(input.payload) || typeof input.payload !== 'object' ||
      Object.keys(input.payload).length === 0) {
    throw new Error('The exact approved action payload is required.');
  }

  const repository = new PostgresTaskRepository(db);
  const initialTask = await repository.get(input.taskId, input.tenantId);
  if (!initialTask) throw new Error('Task was not found in the authenticated owner tenant.');
  if (initialTask.authorizationId !== input.approvalId) {
    throw new Error('Task authorization reference must match the exact owner approval.');
  }
  const expectedScope = buildTaskExecutionApprovalScope({
    task: initialTask, ownerUid, action: input.action, payload: input.payload,
  });
  const payloadSha256 = sha256(canonicalJson(input.payload));
  const taskDefinitionSha256 = String(expectedScope.taskDefinitionSha256);
  const approvalScopeSha256 = sha256(canonicalJson(expectedScope));
  const existingBeforeReserve = await db.query<{
    execution_id: string; task_id: string; owner_uid: string; action: string;
    payload_sha256: string; task_definition_sha256: string; approval_id: string;
    approval_scope_sha256: string; status: AdmittedTaskExecution['status']; stop_epoch: string;
  }>(
    `SELECT execution_id,task_id,owner_uid,action,payload_sha256,task_definition_sha256,
            approval_id,approval_scope_sha256,status,stop_epoch
     FROM jerry_task_executions WHERE tenant_id=$1 AND idempotency_key=$2`,
    [input.tenantId,idempotencyKey],
  );
  if (existingBeforeReserve.rowCount) {
    const row = existingBeforeReserve.rows[0];
    if (row.task_id !== input.taskId || row.owner_uid !== ownerUid || row.action !== input.action ||
        row.payload_sha256 !== payloadSha256 || row.task_definition_sha256 !== taskDefinitionSha256 ||
        row.approval_id !== input.approvalId || row.approval_scope_sha256 !== approvalScopeSha256) {
      throw new Error('Execution idempotency key was reused with a different owner, task, approval or payload.');
    }
    return {
      executionId: row.execution_id, tenantId: input.tenantId, taskId: input.taskId,
      approvalId: input.approvalId, idempotencyKey, stopEpoch: Number(row.stop_epoch),
      status: row.status, reused: true,
    };
  }
  const initialDependencies = await Promise.all(initialTask.dependencyTaskIds.map(id => repository.get(id, input.tenantId)));
  assertTaskExecutionAdmissionReady({
    task: initialTask,
    dependencies: initialDependencies.filter((task): task is Task => task !== null),
    ownerUid,
    approvalId: input.approvalId,
  });
  assertTaskExecutionActionMatches(initialTask, input.action);
  // A reservation belongs to this admission attempt, not merely to the
  // logical idempotency key. Concurrent attempts therefore cannot release one
  // another's reservation if only one wins the durable execution insert.
  // Successful retries find the existing execution before reserving again.
  const reservationId = 'jerry-task-attempt-' + randomUUID();
  const approval = await reserveTaskExecutionApproval({
    approvalId: input.approvalId,
    reservationId,
    ownerUid,
    action: input.action,
    expectedScope,
  });
  if (!approval) throw new Error('A fresh, exact, unconsumed owner approval could not be reserved.');

  try {
    return await withSharedExecutionLease(async lease => {
      const currentTask = await repository.get(input.taskId, input.tenantId);
      if (!currentTask) throw new Error('Task disappeared before execution admission.');
      const dependencies = await Promise.all(currentTask.dependencyTaskIds.map(id => repository.get(id, input.tenantId)));
      assertTaskExecutionAdmissionReady({
        task: currentTask,
        dependencies: dependencies.filter((task): task is Task => task !== null),
        ownerUid,
        approvalId: input.approvalId,
      });
      const currentScope = buildTaskExecutionApprovalScope({
        task: currentTask, ownerUid, action: input.action, payload: input.payload,
      });
      if (canonicalJson(currentScope) !== canonicalJson(expectedScope)) {
        throw new Error('Task definition changed after owner approval; a new exact approval is required.');
      }
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        const owner = await client.query<{ owner_user_id: number }>(
          'SELECT owner_user_id FROM jerry_owner_tenants WHERE tenant_id=$1',
          [input.tenantId],
        );
        if (owner.rowCount !== 1) throw new Error('Authenticated owner tenant mapping is missing or ambiguous.');

        const executionId = randomUUID();
        const inserted = await client.query(
          `INSERT INTO jerry_task_executions
           (execution_id,tenant_id,task_id,owner_user_id,owner_uid,idempotency_key,action,
            payload_sha256,payload_json,task_definition_sha256,approval_id,approval_reservation_id,
            approval_scope_sha256,status,max_attempts,stop_epoch)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,'admitted',$14,$15)
           ON CONFLICT (tenant_id,idempotency_key) DO NOTHING
           RETURNING execution_id,status`,
          [executionId,input.tenantId,input.taskId,owner.rows[0].owner_user_id,ownerUid,
            idempotencyKey,input.action,payloadSha256,canonicalJson(input.payload),taskDefinitionSha256,
            input.approvalId,reservationId,approvalScopeSha256,
            Math.min(currentTask.maxAttempts,currentTask.resourceBudget.maxAttempts),lease.epoch],
        );
        if (inserted.rowCount === 1) {
          const result: AdmittedTaskExecution = {
            executionId: inserted.rows[0].execution_id,
            tenantId: input.tenantId, taskId: input.taskId, approvalId: input.approvalId,
            idempotencyKey, stopEpoch: lease.epoch, status: 'admitted', reused: false,
          };
          await appendSharedSecurityAuditInTransaction(client, ownerUid, 'task.execution_admitted', {
            executionId: result.executionId, tenantId: input.tenantId, taskId: input.taskId,
            approvalId: input.approvalId, action: input.action, idempotencyKey,
            stopEpoch: lease.epoch, reused: false,
            dispatchPerformed: false, externalActionsPerformed: false,
          });
          await client.query('COMMIT');
          return result;
        }

        const existing = await client.query<{
          execution_id: string; task_id: string; owner_uid: string; action: string;
          payload_sha256: string; task_definition_sha256: string; approval_id: string;
          approval_reservation_id: string; approval_scope_sha256: string; status: string; stop_epoch: string;
        }>(
          `SELECT execution_id,task_id,owner_uid,action,payload_sha256,task_definition_sha256,
                  approval_id,approval_reservation_id,approval_scope_sha256,status,stop_epoch
           FROM jerry_task_executions WHERE tenant_id=$1 AND idempotency_key=$2`,
          [input.tenantId,idempotencyKey],
        );
        const row = existing.rows[0];
        if (!row || row.task_id !== input.taskId || row.owner_uid !== ownerUid ||
            row.action !== input.action || row.payload_sha256 !== payloadSha256 ||
            row.task_definition_sha256 !== taskDefinitionSha256 || row.approval_id !== input.approvalId ||
            row.approval_reservation_id !== reservationId || row.approval_scope_sha256 !== approvalScopeSha256) {
          throw new Error('Execution idempotency key was reused with a different owner, task, approval or payload.');
        }
        const result: AdmittedTaskExecution = {
          executionId: row.execution_id, tenantId: input.tenantId, taskId: input.taskId,
          approvalId: input.approvalId, idempotencyKey, stopEpoch: Number(row.stop_epoch),
          status: row.status as AdmittedTaskExecution['status'], reused: true,
        };
        await appendSharedSecurityAuditInTransaction(client, ownerUid, 'task.execution_admission_replayed', {
          executionId: result.executionId, tenantId: input.tenantId, taskId: input.taskId,
          approvalId: input.approvalId, action: input.action, idempotencyKey,
          stopEpoch: result.stopEpoch, reused: true,
          dispatchPerformed: false, externalActionsPerformed: false,
        });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
        throw error;
      } finally {
        client.release();
      }
    }, () => db.connect());
  } catch (error) {
    await releaseSharedApprovalReservation(input.approvalId, ownerUid, reservationId).catch(() => false);
    throw error;
  }
}
