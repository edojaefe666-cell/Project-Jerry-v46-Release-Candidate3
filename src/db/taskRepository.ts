import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';
import { withSharedExecutionLease } from './executionControl.ts';
import type { Task, TaskStatus, UUID } from '../lib/orchestration/model.ts';
import { assertDependencyGraphAcyclic, OrchestratorError, type TaskRepository } from '../lib/orchestration/orchestrator.ts';

function digestTask(task: Task): string {
  // Exclude generated identity/timestamps so an exact client retry with the
  // same idempotency key hashes to the same request even after a lost response.
  const {
    id, createdAt, updatedAt, createdBy, updatedBy, correlationId, causationId,
    ...request
  } = task;
  return createHash('sha256').update(JSON.stringify(request), 'utf8').digest('hex');
}

function decodeTask(value: unknown): Task {
  const task = typeof value === 'string' ? JSON.parse(value) : value;
  if (!task || typeof task !== 'object' || (task as Task).entityType !== 'task') {
    throw new Error('Persisted Jerry task record is invalid.');
  }
  return task as Task;
}

async function rollback(client: PoolClient): Promise<void> {
  try { await client.query('ROLLBACK'); } catch { /* preserve the original failure */ }
}

/** PostgreSQL implementation of the canonical task repository. Every read/write is tenant-scoped. */
export class PostgresTaskRepository implements TaskRepository {
  constructor(private readonly pool: Pool = createPool()) {}

  async create(task: Task): Promise<Task> {
    if (task.entityType !== 'task' || task.version !== 1 || !task.idempotencyKey.trim()) {
      throw new Error('A new Jerry task must be a version-one task with an idempotency key.');
    }
    const client = await this.pool.connect();
    const requestSha256 = digestTask(task);
    try {
      await client.query('BEGIN');
      const inserted = await client.query(
        `INSERT INTO jerry_tasks
         (task_id,tenant_id,business_id,status,version,idempotency_key,request_sha256,task_json,created_at,updated_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10)
         ON CONFLICT (tenant_id,idempotency_key) DO NOTHING
         RETURNING task_json`,
        [task.id, task.tenantId, task.businessId, task.status, task.version,
          task.idempotencyKey, requestSha256, JSON.stringify(task), task.createdAt, task.updatedAt],
      );
      if (inserted.rowCount) {
        await client.query(
          `INSERT INTO jerry_task_transition_audit
           (tenant_id,task_id,task_version,actor_id,action,from_status,to_status,occurred_at,reason)
           VALUES($1,$2,1,$3,'task.created','__created__',$4,$5,NULL)`,
          [task.tenantId, task.id, task.createdBy.id, task.status, task.createdAt],
        );
        await client.query('COMMIT');
        return decodeTask(inserted.rows[0].task_json);
      }
      const existing = await client.query(
        'SELECT request_sha256,task_json FROM jerry_tasks WHERE tenant_id=$1 AND idempotency_key=$2',
        [task.tenantId, task.idempotencyKey],
      );
      if (!existing.rowCount || existing.rows[0].request_sha256 !== requestSha256) {
        throw new Error('Jerry task idempotency key was reused with a different payload.');
      }
      await client.query('COMMIT');
      return decodeTask(existing.rows[0].task_json);
    } catch (error) {
      await rollback(client);
      throw error;
    } finally {
      client.release();
    }
  }

  async get(taskId: UUID, tenantId: UUID): Promise<Task | null> {
    const result = await this.pool.query(
      'SELECT task_json FROM jerry_tasks WHERE task_id=$1 AND tenant_id=$2',
      [taskId, tenantId],
    );
    return result.rows[0] ? decodeTask(result.rows[0].task_json) : null;
  }

  async list(tenantId: UUID, limit = 50): Promise<Task[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new Error('Jerry task list limit must be an integer between 1 and 100.');
    }
    const result = await this.pool.query(
      'SELECT task_json FROM jerry_tasks WHERE tenant_id=$1 ORDER BY updated_at DESC, created_at DESC LIMIT $2',
      [tenantId, limit],
    );
    return result.rows.map((row) => decodeTask(row.task_json));
  }

  /** Atomically update the task version and append its immutable transition record. */
  async commitTransition(
    task: Task,
    expectedVersion: number,
    auditRecord: {
      taskId: UUID; actorId: string; action: string; from: TaskStatus; to: TaskStatus;
      at: string; reason?: string;
    },
  ): Promise<boolean> {
    if (task.entityType !== 'task' || task.version !== expectedVersion + 1 ||
        auditRecord.taskId !== task.id || auditRecord.to !== task.status) {
      throw new Error('Jerry task transition payload is internally inconsistent.');
    }
    const persist = async (): Promise<boolean> => {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const updated = await client.query(
          `UPDATE jerry_tasks
           SET business_id=$3,status=$4,version=$5,task_json=$6::jsonb,updated_at=$7
           WHERE task_id=$1 AND tenant_id=$2 AND version=$8 AND status=$9
           RETURNING task_id`,
          [task.id, task.tenantId, task.businessId, task.status, task.version,
            JSON.stringify(task), task.updatedAt, expectedVersion, auditRecord.from],
        );
        if (!updated.rowCount) {
          await client.query('ROLLBACK');
          return false;
        }
        await client.query(
          `INSERT INTO jerry_task_transition_audit
           (tenant_id,task_id,task_version,actor_id,action,from_status,to_status,occurred_at,reason)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [task.tenantId, task.id, task.version, auditRecord.actorId, auditRecord.action,
            auditRecord.from, auditRecord.to, auditRecord.at, auditRecord.reason ?? null],
        );
        await client.query('COMMIT');
        return true;
      } catch (error) {
        await rollback(client);
        throw error;
      } finally {
        client.release();
      }
    };

    // Queue admission and dispatch-state changes must observe the owner stop latch.
    // A real worker must acquire its own lease for the full external side effect too.
    if (auditRecord.to === 'queued' || auditRecord.to === 'executing') {
      return withSharedExecutionLease(() => persist());
    }
    return persist();
  }

  /** Atomically replace prerequisites while preserving tenant isolation and DAG invariants. */
  async setDependencies(taskId: UUID, tenantId: UUID, dependencyTaskIds: UUID[], expectedVersion: number, actorId: string): Promise<Task> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // Lock every task in the tenant to serialize graph edits and prevent write-skew cycles.
      const rows = await client.query(
        'SELECT task_json FROM jerry_tasks WHERE tenant_id=$1 ORDER BY task_id FOR UPDATE',
        [tenantId],
      );
      const tasks = rows.rows.map((row) => decodeTask(row.task_json));
      const current = tasks.find((task) => task.id === taskId);
      if (!current) throw new OrchestratorError('TASK_NOT_FOUND', 'Task not found.');
      if (current.version !== expectedVersion) throw new OrchestratorError('CONCURRENT_MODIFICATION', 'Task changed; refresh before editing dependencies.', true);
      if (!Array.isArray(dependencyTaskIds) || dependencyTaskIds.length > 50 ||
          dependencyTaskIds.some((id) => typeof id !== 'string') ||
          new Set(dependencyTaskIds).size !== dependencyTaskIds.length) {
        throw new OrchestratorError('INVALID_DEPENDENCIES', 'Provide up to 50 unique prerequisite task IDs.');
      }
      const graph = tasks.flatMap((task) => {
        const ids = task.id === taskId ? dependencyTaskIds : task.dependencyTaskIds;
        return ids.map((dependsOnTaskId) => ({ taskId: task.id, dependsOnTaskId, type: 'finish_to_start' as const }));
      });
      assertDependencyGraphAcyclic(tasks.map((task) => task.id), graph);
      const now = new Date().toISOString();
      const updated: Task = {
        ...current,
        dependencyTaskIds: [...dependencyTaskIds].sort(),
        version: current.version + 1,
        updatedAt: now as Task['updatedAt'],
        updatedBy: { kind: 'owner', id: tenantId },
      };
      const result = await client.query(
        'UPDATE jerry_tasks SET version=$3,task_json=$4::jsonb,updated_at=$5 WHERE tenant_id=$1 AND task_id=$2 AND version=$6 RETURNING task_id',
        [tenantId, taskId, updated.version, JSON.stringify(updated), now, expectedVersion],
      );
      if (!result.rowCount) throw new OrchestratorError('CONCURRENT_MODIFICATION', 'Task changed; refresh before editing dependencies.', true);
      await client.query('DELETE FROM jerry_task_dependencies WHERE tenant_id=$1 AND task_id=$2', [tenantId, taskId]);
      for (const dependsOnTaskId of updated.dependencyTaskIds) {
        await client.query(
          "INSERT INTO jerry_task_dependencies (tenant_id,task_id,depends_on_task_id,dependency_type) VALUES($1,$2,$3,'finish_to_start')",
          [tenantId, taskId, dependsOnTaskId],
        );
      }
      await client.query(
        "INSERT INTO jerry_task_transition_audit (tenant_id,task_id,task_version,actor_id,action,from_status,to_status,occurred_at,reason) VALUES($1,$2,$3,$4,'task.dependencies.updated',$5,$5,$6,'Owner updated prerequisites; no execution was started.')",
        [tenantId, taskId, updated.version, actorId, current.status, now],
      );
      await client.query('COMMIT');
      return updated;
    } catch (error) {
      await rollback(client);
      throw error;
    } finally {
      client.release();
    }
  }

}
