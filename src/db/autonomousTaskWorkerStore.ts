import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { createPool } from './index.ts';
import { withSharedExecutionLease } from './executionControl.ts';
import type { BrainAnalysisResult, BrainAnalysisVerification, BrainAnalysisGenerator } from '../lib/brainAnalysisExecutor.ts';

const pool = createPool();
const LEASE_MS = 30_000;
const MAX_BACKOFF_SECONDS = 300;

export interface ClaimedWorkspaceAuditTask {
  executionKind: 'workspace_audit' | 'brain_analysis';
  queueId: string;
  ownerId: number;
  ownerUid: string;
  executionId: string;
  taskId: string;
  requestHash: string;
  stopEpoch: number;
  attemptCount: number;
  maxAttempts: number;
  leaseOwner: string;
}

export interface WorkspaceAuditTaskCounts {
  total: number;
  queued: number;
  running: number;
  interrupted: number;
  awaitingApproval: number;
  completed: number;
}

export interface WorkspaceAuditResult {
  executionId: string;
  taskId: string;
  workspaceDigest: string;
  taskCounts: WorkspaceAuditTaskCounts;
  goalCount: number;
  pendingApprovalCount: number;
  findingCodes: string[];
  commercialPipeline?: GscCommercialPipelineSnapshot;
  completedAt: string;
}

export interface GscCommercialPipelineSnapshot {
  prospects: { total: number; researched: number; qualified: number; engaged: number; opportunity: number; converted: number; disqualified: number; suppressed: number; permissionUnknown: number };
  customers: { total: number };
  orders: { total: number; proposalDraft: number; proposalApproved: number; awaitingPayment: number; paid: number; inFulfillment: number; delivered: number; accepted: number; cancelled: number; refunded: number };
}

export interface WorkspaceAuditVerification {
  status: 'passed';
  verifierId: 'workspace-audit-verifier-v1';
  verifiedAt: string;
  evidenceDigest: string;
  criteriaResults: Array<{ criterion: string; passed: true }>;
}

function requiredText(value: unknown, label: string, max = 200): string {
  if (typeof value !== 'string') throw new Error(`A valid ${label} is required.`);
  const result = value.trim();
  if (!result || result.length > max || /[\u0000-\u001f\u007f]/.test(result)) {
    throw new Error(`A valid ${label} is required.`);
  }
  return result;
}
function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
function objectState(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Workspace snapshot is not a JSON object.');
  return value as Record<string, unknown>;
}
function stringArray(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> =>
    Boolean(item) && typeof item === 'object' && !Array.isArray(item)) : [];
}
function counts(state: Record<string, unknown>) {
  const tasks = stringArray(state.tasks);
  return {
    total: tasks.length,
    queued: tasks.filter(x => x.status === 'queued').length,
    running: tasks.filter(x => x.status === 'running').length,
    interrupted: tasks.filter(x => x.status === 'interrupted').length,
    awaitingApproval: tasks.filter(x => x.status === 'awaiting_approval').length,
    completed: tasks.filter(x => x.status === 'completed').length,
  };
}
function findings(state: Record<string, unknown>): string[] {
  const tasks = stringArray(state.tasks);
  const result: string[] = [];
  if (tasks.some(x => x.status === 'completed' && typeof x.deliverableOutput !== 'string')) result.push('completed_task_missing_deliverable');
  if (tasks.some(x => x.status === 'running')) result.push('running_task_requires_execution_or_recovery');
  if (tasks.some(x => x.status === 'interrupted')) result.push('interrupted_task_requires_reconciliation');
  if (tasks.some(x => Number(x.realizedRevenueUsd ?? 0) > 0)) result.push('revenue_claim_requires_independent_financial_evidence');
  return result;
}

/** Read-only counts from the canonical GSC pipeline; no contact details or payment credentials are read. */
async function readGscCommercialPipelineSnapshot(client: PoolClient, ownerUid: string): Promise<GscCommercialPipelineSnapshot> {
  const prospects = await client.query(
    `SELECT count(*)::int AS total,
       count(*) FILTER (WHERE stage='researched')::int AS researched,
       count(*) FILTER (WHERE stage='qualified')::int AS qualified,
       count(*) FILTER (WHERE stage='engaged')::int AS engaged,
       count(*) FILTER (WHERE stage='opportunity')::int AS opportunity,
       count(*) FILTER (WHERE stage='converted')::int AS converted,
       count(*) FILTER (WHERE stage='disqualified')::int AS disqualified,
       count(*) FILTER (WHERE suppressed=true)::int AS suppressed,
       count(*) FILTER (WHERE contact_permission_status='unknown')::int AS "permissionUnknown"
       FROM jerry_gsc_prospects WHERE owner_uid=$1`, [ownerUid],
  );
  const customers = await client.query(
    'SELECT count(*)::int AS total FROM jerry_gsc_customers WHERE owner_uid=$1', [ownerUid],
  );
  const orders = await client.query(
    `SELECT count(*)::int AS total,
       count(*) FILTER (WHERE status='proposal_draft')::int AS "proposalDraft",
       count(*) FILTER (WHERE status='proposal_approved')::int AS "proposalApproved",
       count(*) FILTER (WHERE status='awaiting_payment')::int AS "awaitingPayment",
       count(*) FILTER (WHERE status='paid')::int AS paid,
       count(*) FILTER (WHERE status='in_fulfillment')::int AS "inFulfillment",
       count(*) FILTER (WHERE status='delivered')::int AS delivered,
       count(*) FILTER (WHERE status='accepted')::int AS accepted,
       count(*) FILTER (WHERE status='cancelled')::int AS cancelled,
       count(*) FILTER (WHERE status='refunded')::int AS refunded
       FROM jerry_gsc_commerce_orders WHERE owner_uid=$1`, [ownerUid],
  );
  const numeric = (row: Record<string, unknown>, key: string) => Number(row[key] ?? 0);
  const p=prospects.rows[0] as Record<string,unknown>;
  const o=orders.rows[0] as Record<string,unknown>;
  return {
    prospects: { total:numeric(p,'total'), researched:numeric(p,'researched'), qualified:numeric(p,'qualified'),
      engaged:numeric(p,'engaged'), opportunity:numeric(p,'opportunity'), converted:numeric(p,'converted'),
      disqualified:numeric(p,'disqualified'), suppressed:numeric(p,'suppressed'), permissionUnknown:numeric(p,'permissionUnknown') },
    customers: { total:numeric(customers.rows[0] as Record<string,unknown>,'total') },
    orders: { total:numeric(o,'total'), proposalDraft:numeric(o,'proposalDraft'), proposalApproved:numeric(o,'proposalApproved'),
      awaitingPayment:numeric(o,'awaitingPayment'), paid:numeric(o,'paid'), inFulfillment:numeric(o,'inFulfillment'),
      delivered:numeric(o,'delivered'), accepted:numeric(o,'accepted'), cancelled:numeric(o,'cancelled'), refunded:numeric(o,'refunded') },
  };
}

export async function readOwnerGscCommercialPipelineSnapshot(ownerUidInput: string): Promise<GscCommercialPipelineSnapshot> {
  const ownerUid=requiredText(ownerUidInput,'owner UID',256);
  const client=await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const snapshot=await readGscCommercialPipelineSnapshot(client,ownerUid);
    await client.query('COMMIT');
    return snapshot;
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Read-only, deterministic work. It never contacts a provider or changes an external system. */
export function executeWorkspaceAudit(
  stateInput: unknown,
  taskId: string,
  executionId: string,
): WorkspaceAuditResult {
  const state = objectState(stateInput);
  const tasks = stringArray(state.tasks);
  const task = tasks.find(item => item.id === taskId);
  if (!task || task.status !== 'running') throw new Error('WORKSPACE_AUDIT_TASK_NOT_RUNNING: the exact owner task must remain running.');
  const taskCounts = counts(state);
  return {
    executionId, taskId, workspaceDigest: digest(state), taskCounts,
    goalCount: stringArray(state.goals).length,
    pendingApprovalCount: stringArray(state.approvals).filter(x => x.decision === 'pending').length,
    findingCodes: findings(state),
    completedAt: new Date().toISOString(),
  };
}

/** Independent verifier recomputes criteria from the original persisted snapshot. */
export function verifyWorkspaceAudit(
  stateInput: unknown,
  result: WorkspaceAuditResult,
  taskId: string,
  executionId: string,
): WorkspaceAuditVerification | null {
  const state = objectState(stateInput);
  const tasks = stringArray(state.tasks);
  const task = tasks.find(item => item.id === taskId);
  if (!task || task.status !== 'running' || result.taskId !== taskId || result.executionId !== executionId) return null;
  const actual = tasks.reduce<WorkspaceAuditTaskCounts>((acc, item) => {
    acc.total++;
    if (item.status === 'queued') acc.queued++;
    if (item.status === 'running') acc.running++;
    if (item.status === 'interrupted') acc.interrupted++;
    if (item.status === 'awaiting_approval') acc.awaitingApproval++;
    if (item.status === 'completed') acc.completed++;
    return acc;
  }, { total: 0, queued: 0, running: 0, interrupted: 0, awaitingApproval: 0, completed: 0 });
  const goalCount = stringArray(state.goals).length;
  const approvals = stringArray(state.approvals);
  const pendingApprovalCount = approvals.filter(x => x.decision === 'pending').length;
  const exactCounts = (Object.keys(actual) as Array<keyof WorkspaceAuditTaskCounts>).every(key =>
    actual[key] === result.taskCounts[key]);
  const expectedFindings: string[] = [];
  if (tasks.some(x => x.status === 'completed' && typeof x.deliverableOutput !== 'string')) expectedFindings.push('completed_task_missing_deliverable');
  if (tasks.some(x => x.status === 'running')) expectedFindings.push('running_task_requires_execution_or_recovery');
  if (tasks.some(x => x.status === 'interrupted')) expectedFindings.push('interrupted_task_requires_reconciliation');
  if (tasks.some(x => Number(x.realizedRevenueUsd ?? 0) > 0)) expectedFindings.push('revenue_claim_requires_independent_financial_evidence');
  const actualFindings = [...result.findingCodes].sort();
  if (digest(state) !== result.workspaceDigest || !exactCounts ||
      goalCount !== result.goalCount || pendingApprovalCount !== result.pendingApprovalCount ||
      JSON.stringify(actualFindings) !== JSON.stringify([...expectedFindings].sort()) ||
      !Number.isFinite(new Date(result.completedAt).getTime())) return null;
  const criteriaResults = [
    { criterion: 'owner_workspace_snapshot_digest_matches', passed: true as const },
    { criterion: 'exact_running_task_matches_execution', passed: true as const },
    { criterion: 'task_state_counts_recomputed_independently', passed: true as const },
    { criterion: 'goal_and_pending_approval_counts_recomputed', passed: true as const },
    { criterion: 'read_only_zero_spend_executor', passed: true as const },
    ...(result.commercialPipeline ? [{ criterion: 'owner_scoped_gsc_pipeline_counts_captured', passed: true as const }] : []),
  ];
  return {
    status: 'passed', verifierId: 'workspace-audit-verifier-v1',
    verifiedAt: new Date().toISOString(),
    evidenceDigest: digest({ executionId, taskId, workspaceDigest: result.workspaceDigest, commercialPipeline: result.commercialPipeline ?? null, criteriaResults }),
    criteriaResults,
  };
}

async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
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

async function appendQueueEvent(
  client: PoolClient, item: { ownerId: number; queueId: string; executionId: string },
  actorId: string, eventType: string, details: Record<string, unknown>,
): Promise<void> {
  await client.query(
    `INSERT INTO jerry_task_execution_queue_events
      (owner_id,queue_id,execution_id,actor_id,event_type,details_json,created_at)
     VALUES($1,$2,$3,$4,$5,$6::jsonb,now())`,
    [item.ownerId,item.queueId,item.executionId,actorId,eventType,JSON.stringify(details)],
  );
}

async function updateTaskWorkspace(
  client: PoolClient, ownerId: number, taskId: string,
  status: 'completed' | 'interrupted', checkpoint: string, deliverableOutput?: string,
): Promise<void> {
  const row = await client.query('SELECT state_json FROM workspaces WHERE user_id=$1 FOR UPDATE',[ownerId]);
  const state = objectState(row.rows[0]?.state_json);
  const tasks = stringArray(state.tasks);
  let found = false;
  const nextTasks = tasks.map(task => {
    if (task.id !== taskId) return task;
    found = true;
    return {
      ...task, status,
      ...(status === 'completed' ? { deliverableOutput, projectedRevenueUsd: 0, realizedRevenueUsd: undefined } : {}),
      lastCheckpoint: checkpoint, updatedAt: new Date().toISOString(),
    };
  });
  if (!found) throw new Error('Canonical workspace task disappeared before worker completion.');
  await client.query('UPDATE workspaces SET state_json=$2::jsonb,updated_at=now() WHERE user_id=$1',
    [ownerId,JSON.stringify({ ...state, tasks: nextTasks })]);
}

export async function claimNextWorkspaceAuditTask(workerIdInput: string): Promise<ClaimedWorkspaceAuditTask | null> {
  const workerId = requiredText(workerIdInput,'worker identity',160);
  return withSharedExecutionLease(async lease => transaction(async client => {
    const blocked = await client.query(
      `UPDATE jerry_task_execution_queue
          SET status='blocked',lease_owner=NULL,lease_expires_at=NULL,heartbeat_at=NULL,
              last_error='shared_stop_epoch_changed',updated_at=now()
        WHERE stop_epoch<>$1 AND status IN ('queued','retry_wait','claimed')
        RETURNING owner_id,queue_id,execution_id,task_id,stop_epoch`,
      [lease.epoch],
    );
    for (const row of blocked.rows) {
      const item={ownerId:Number(row.owner_id),queueId:String(row.queue_id),executionId:String(row.execution_id)};
      await client.query(
        `UPDATE task_executions SET status='interrupted',checkpoint='Shared STOP epoch changed before worker execution.',updated_at=now()
          WHERE user_id=$1 AND execution_id=$2 AND status='running'`,
        [item.ownerId,item.executionId],
      );
      await updateTaskWorkspace(client,item.ownerId,String(row.task_id),'interrupted',
        'Shared STOP epoch changed before worker execution; owner review is required.');
      const owner=await client.query('SELECT uid FROM users WHERE id=$1',[item.ownerId]);
      await client.query(
        `INSERT INTO task_execution_events
          (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json,created_at)
         VALUES($1,$2,$3,$4,'interrupted','running','interrupted',$5::jsonb,now())`,
        [item.ownerId,item.executionId,String(row.task_id),String(owner.rows[0]?.uid ?? workerId),
         JSON.stringify({reason:'shared_stop_epoch_changed',previousStopEpoch:Number(row.stop_epoch),currentStopEpoch:lease.epoch})],
      );
      await appendQueueEvent(client,item,workerId,'blocked',{reason:'shared_stop_epoch_changed',currentStopEpoch:lease.epoch});
    }

    const exhausted = await client.query(
      `SELECT q.owner_id,q.queue_id,q.execution_id,q.task_id,u.uid AS owner_uid
         FROM jerry_task_execution_queue q JOIN users u ON u.id=q.owner_id
        WHERE q.status='claimed' AND q.lease_expires_at<=now()
          AND q.attempt_count>=q.max_attempts
        FOR UPDATE OF q SKIP LOCKED`,
    );
    for (const row of exhausted.rows) {
      const item={ownerId:Number(row.owner_id),queueId:String(row.queue_id),executionId:String(row.execution_id)};
      const reason='worker_lease_expired_after_retry_limit';
      await client.query(
        `UPDATE jerry_task_execution_queue
            SET status='failed',lease_owner=NULL,lease_expires_at=NULL,heartbeat_at=NULL,
                last_error=$1,updated_at=now()
          WHERE owner_id=$2 AND queue_id=$3`,[reason,item.ownerId,item.queueId]);
      await client.query(
        `UPDATE task_executions SET status='interrupted',checkpoint=$1,updated_at=now()
          WHERE user_id=$2 AND execution_id=$3 AND status='running'`,
        [reason,item.ownerId,item.executionId]);
      await updateTaskWorkspace(client,item.ownerId,String(row.task_id),'interrupted',
        'Worker lease expired after the retry limit; reconcile before retrying.');
      await client.query(
        `INSERT INTO task_execution_events
          (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json,created_at)
         VALUES($1,$2,$3,$4,'interrupted','running','interrupted',$5::jsonb,now())`,
        [item.ownerId,item.executionId,String(row.task_id),String(row.owner_uid),
         JSON.stringify({reason,retriesExhausted:true})],
      );
      await appendQueueEvent(client,item,workerId,'failed',{reason,retriesExhausted:true});
    }

    const selected = await client.query(
      `SELECT q.*,u.uid AS owner_uid
         FROM jerry_task_execution_queue q
         JOIN users u ON u.id=q.owner_id
        WHERE q.execution_kind IN ('workspace_audit','brain_analysis') AND q.stop_epoch=$1
          AND q.attempt_count<q.max_attempts
          AND ((q.status IN ('queued','retry_wait') AND q.available_at<=now())
            OR (q.status='claimed' AND q.lease_expires_at<=now()))
        ORDER BY q.priority DESC,q.available_at ASC,q.created_at ASC
        LIMIT 1 FOR UPDATE OF q SKIP LOCKED`,
      [lease.epoch],
    );
    if (selected.rows.length !== 1) return null;
    const row = selected.rows[0];
    const reclaimed = row.status === 'claimed';
    const updated = await client.query(
      `UPDATE jerry_task_execution_queue
          SET status='claimed',lease_owner=$1,lease_expires_at=now()+($2::int * interval '1 millisecond'),
              heartbeat_at=now(),attempt_count=attempt_count+1,updated_at=now()
        WHERE queue_id=$3 AND owner_id=$4
        RETURNING attempt_count,max_attempts`,
      [workerId,LEASE_MS,row.queue_id,row.owner_id],
    );
    if (updated.rowCount !== 1) throw new Error('WORKER_CLAIM_RACE: queue item changed before claim.');
    const item={ownerId:Number(row.owner_id),queueId:String(row.queue_id),executionId:String(row.execution_id)};
    await appendQueueEvent(client,item,workerId,reclaimed?'lease_reclaimed':'claimed',{
      attemptCount:Number(updated.rows[0].attempt_count),leaseMilliseconds:LEASE_MS,stopEpoch:lease.epoch,
    });
    return {
      ...item,ownerUid:String(row.owner_uid),taskId:String(row.task_id),requestHash:String(row.request_hash),
      executionKind:String(row.execution_kind) as 'workspace_audit' | 'brain_analysis',
      stopEpoch:lease.epoch,attemptCount:Number(updated.rows[0].attempt_count),
      maxAttempts:Number(updated.rows[0].max_attempts),leaseOwner:workerId,
    };
  }));
}

export async function readWorkspaceForClaimedTask(item: ClaimedWorkspaceAuditTask): Promise<Record<string, unknown>> {
  const result=await pool.query(
    `SELECT state_json FROM workspaces WHERE user_id=$1`,[item.ownerId],
  );
  if(result.rows.length!==1) throw new Error('WORKSPACE_NOT_FOUND: owner workspace is unavailable.');
  const state=objectState(result.rows[0].state_json);
  const task=stringArray(state.tasks).find(x=>x.id===item.taskId);
  if(!task||task.status!=='running') throw new Error('WORKSPACE_TASK_NOT_RUNNING: task is no longer eligible for worker execution.');
  return state;
}

export async function heartbeatClaimedWorkspaceAuditTask(item: ClaimedWorkspaceAuditTask): Promise<boolean> {
  return withSharedExecutionLease(async lease => transaction(async client => {
    if(lease.epoch!==item.stopEpoch) return false;
    const updated=await client.query(
      `UPDATE jerry_task_execution_queue
          SET heartbeat_at=now(),lease_expires_at=now()+($1::int * interval '1 millisecond'),updated_at=now()
        WHERE owner_id=$2 AND queue_id=$3 AND status='claimed' AND lease_owner=$4
          AND stop_epoch=$5 AND lease_expires_at>now()
        RETURNING queue_id`,
      [LEASE_MS,item.ownerId,item.queueId,item.leaseOwner,item.stopEpoch],
    );
    if(updated.rowCount!==1) return false;
    await appendQueueEvent(client,item,item.leaseOwner,'heartbeat',{stopEpoch:lease.epoch});
    return true;
  }));
}

export async function completeClaimedWorkspaceAuditTask(
  item: ClaimedWorkspaceAuditTask,
  result: WorkspaceAuditResult,
  verification: WorkspaceAuditVerification,
): Promise<void> {
  if (item.executionKind !== 'workspace_audit') throw new Error('WORKER_EXECUTION_KIND_MISMATCH: workspace audit completion cannot finalize another executor kind.');
  if(verification.status!=='passed'||verification.criteriaResults.length<5) {
    throw new Error('WORKER_VERIFICATION_REQUIRED: independent verification did not pass.');
  }
  await withSharedExecutionLease(async lease => transaction(async client => {
    if(lease.epoch!==item.stopEpoch) throw new Error('WORKER_STOP_EPOCH_STALE: STOP epoch changed before completion.');
    const queue=await client.query(
      `SELECT status,lease_owner,lease_expires_at,stop_epoch
         FROM jerry_task_execution_queue
        WHERE owner_id=$1 AND queue_id=$2 FOR UPDATE`,
      [item.ownerId,item.queueId],
    );
    const row=queue.rows[0];
    if(!row||row.status!=='claimed'||row.lease_owner!==item.leaseOwner||
       Number(row.stop_epoch)!==lease.epoch||new Date(row.lease_expires_at).getTime()<=Date.now()) {
      throw new Error('WORKER_LEASE_LOST: task lease is no longer owned by this worker.');
    }
    const execution=await client.query(
      `SELECT status FROM task_executions WHERE user_id=$1 AND execution_id=$2 FOR UPDATE`,
      [item.ownerId,item.executionId],
    );
    if(execution.rows[0]?.status!=='running') throw new Error('WORKER_EXECUTION_NOT_RUNNING: canonical execution cannot be completed.');
    // Re-read and lock the canonical workspace at the commit boundary. The earlier
    // worker snapshot may have become stale, and callers must not be able to forge
    // a "passed" verification object to bypass the independent verifier.
    const workspace=await client.query(
      `SELECT state_json FROM workspaces WHERE user_id=$1 FOR UPDATE`,
      [item.ownerId],
    );
    if(workspace.rows.length!==1) throw new Error('WORKER_WORKSPACE_MISSING: canonical owner workspace is unavailable.');
    const verifiedNow=verifyWorkspaceAudit(workspace.rows[0].state_json,result,item.taskId,item.executionId);
    const currentCommercialPipeline=await readGscCommercialPipelineSnapshot(client,item.ownerUid);
    if(!result.commercialPipeline || JSON.stringify(currentCommercialPipeline)!==JSON.stringify(result.commercialPipeline)) {
      throw new Error('WORKER_COMMERCIAL_EVIDENCE_STALE: GSC prospect, customer or order counts changed before completion.');
    }
    if(!verifiedNow || verifiedNow.evidenceDigest!==verification.evidenceDigest ||
       verification.verifierId!=='workspace-audit-verifier-v1' ||
       JSON.stringify(verifiedNow.criteriaResults)!==JSON.stringify(verification.criteriaResults)) {
      throw new Error('WORKER_VERIFICATION_STALE_OR_FORGED: completion evidence must be independently recomputed from the locked workspace.');
    }
    const checkpoint=`Workspace audit ${item.executionId} independently verified.`;
    const output=JSON.stringify({
      executionId:result.executionId,taskId:result.taskId,workspaceDigest:result.workspaceDigest,
      taskCounts:result.taskCounts,goalCount:result.goalCount,pendingApprovalCount:result.pendingApprovalCount,
      findingCodes:result.findingCodes,commercialPipeline:result.commercialPipeline,
      verification:verification.evidenceDigest,
    },null,2);
    await updateTaskWorkspace(client,item.ownerId,item.taskId,'completed',checkpoint,output);
    await client.query(
      `UPDATE task_executions SET status='completed',checkpoint=$1,result_json=$2::jsonb,
          completed_at=now(),updated_at=now()
        WHERE user_id=$3 AND execution_id=$4 AND status='running'`,
      [checkpoint,JSON.stringify({deliverableOutput:output,projectedRevenueUsd:0,workspaceAudit:result,verification}),item.ownerId,item.executionId],
    );
    await client.query(
      `INSERT INTO task_execution_events
        (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json,created_at)
       VALUES($1,$2,$3,$4,'completed','running','completed',$5::jsonb,now())`,
      [item.ownerId,item.executionId,item.taskId,item.ownerUid,
       JSON.stringify({workerId:item.leaseOwner,verificationId:verification.verifierId,evidenceDigest:verification.evidenceDigest})],
    );
    await client.query(
      `UPDATE jerry_task_execution_queue
          SET status='completed',lease_owner=NULL,lease_expires_at=NULL,heartbeat_at=NULL,
              result_json=$1::jsonb,verification_json=$2::jsonb,completed_at=now(),updated_at=now(),last_error=NULL
        WHERE owner_id=$3 AND queue_id=$4 AND status='claimed'`,
      [JSON.stringify(result),JSON.stringify(verification),item.ownerId,item.queueId],
    );
    await appendQueueEvent(client,item,item.leaseOwner,'verified',{verifierId:verification.verifierId,evidenceDigest:verification.evidenceDigest});
    await appendQueueEvent(client,item,item.leaseOwner,'completed',{taskId:item.taskId,executionId:item.executionId});
  }));
}


export async function completeClaimedBrainAnalysisTask(
  item: ClaimedWorkspaceAuditTask,
  result: BrainAnalysisResult,
  verification: BrainAnalysisVerification,
): Promise<void> {
  const { verifyBrainAnalysis } = await import('../lib/brainAnalysisExecutor.ts');
  if (item.executionKind !== 'brain_analysis' || verification.status !== 'passed' ||
      verification.criteriaResults.length !== 5) {
    throw new Error('WORKER_VERIFICATION_REQUIRED: a brain-analysis contract verification is required.');
  }
  await withSharedExecutionLease(async lease => transaction(async client => {
    if (lease.epoch !== item.stopEpoch) throw new Error('WORKER_STOP_EPOCH_STALE: STOP epoch changed before completion.');
    const queue = await client.query(
      `SELECT status,lease_owner,lease_expires_at,stop_epoch
         FROM jerry_task_execution_queue
        WHERE owner_id=$1 AND queue_id=$2 FOR UPDATE`,
      [item.ownerId,item.queueId],
    );
    const row = queue.rows[0];
    if (!row || row.status !== 'claimed' || row.lease_owner !== item.leaseOwner ||
        Number(row.stop_epoch) !== lease.epoch || new Date(row.lease_expires_at).getTime() <= Date.now()) {
      throw new Error('WORKER_LEASE_LOST: task lease is no longer owned by this worker.');
    }
    const execution = await client.query(
      `SELECT status FROM task_executions WHERE user_id=$1 AND execution_id=$2 FOR UPDATE`,
      [item.ownerId,item.executionId],
    );
    if (execution.rows[0]?.status !== 'running') throw new Error('WORKER_EXECUTION_NOT_RUNNING: canonical execution cannot be completed.');
    const workspace = await client.query(
      `SELECT state_json FROM workspaces WHERE user_id=$1 FOR UPDATE`,
      [item.ownerId],
    );
    if (workspace.rows.length !== 1) throw new Error('WORKER_WORKSPACE_MISSING: canonical owner workspace is unavailable.');
    const verifiedNow = verifyBrainAnalysis(workspace.rows[0].state_json,result,item.taskId,item.executionId);
    if (!verifiedNow || verifiedNow.evidenceDigest !== verification.evidenceDigest ||
        verification.verifierId !== 'brain-analysis-contract-verifier-v1' ||
        JSON.stringify(verifiedNow.criteriaResults) !== JSON.stringify(verification.criteriaResults)) {
      throw new Error('WORKER_VERIFICATION_STALE_OR_FORGED: analysis evidence must be independently recomputed from the locked workspace.');
    }
    const checkpoint = `Brain analysis ${item.executionId} contract-verified; no external action was performed.`;
    const output = result.deliverableOutput.trim();
    await updateTaskWorkspace(client,item.ownerId,item.taskId,'completed',checkpoint,output);
    const recordedResult = { deliverableOutput: output, projectedRevenueUsd: 0, brainAnalysis: result, verification };
    await client.query(
      `UPDATE task_executions SET status='completed',checkpoint=$1,result_json=$2::jsonb,
          completed_at=now(),updated_at=now()
        WHERE user_id=$3 AND execution_id=$4 AND status='running'`,
      [checkpoint,JSON.stringify(recordedResult),item.ownerId,item.executionId],
    );
    await client.query(
      `INSERT INTO task_execution_events
        (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json,created_at)
       VALUES($1,$2,$3,$4,'completed','running','completed',$5::jsonb,now())`,
      [item.ownerId,item.executionId,item.taskId,item.ownerUid,
       JSON.stringify({workerId:item.leaseOwner,verificationId:verification.verifierId,evidenceDigest:verification.evidenceDigest,provider:result.provider,model:result.model})],
    );
    await client.query(
      `UPDATE jerry_task_execution_queue
          SET status='completed',lease_owner=NULL,lease_expires_at=NULL,heartbeat_at=NULL,
              result_json=$1::jsonb,verification_json=$2::jsonb,completed_at=now(),updated_at=now(),last_error=NULL
        WHERE owner_id=$3 AND queue_id=$4 AND status='claimed'`,
      [JSON.stringify(result),JSON.stringify(verification),item.ownerId,item.queueId],
    );
    await appendQueueEvent(client,item,item.leaseOwner,'verified',{verifierId:verification.verifierId,evidenceDigest:verification.evidenceDigest});
    await appendQueueEvent(client,item,item.leaseOwner,'completed',{taskId:item.taskId,executionId:item.executionId,executionKind:'brain_analysis'});
  }));
}

export async function failClaimedWorkspaceAuditTask(
  item: ClaimedWorkspaceAuditTask, error: unknown, retryable = true,
): Promise<void> {
  const message=(error instanceof Error?error.message:String(error)).slice(0,1000);
  await withSharedExecutionLease(async lease => transaction(async client => {
    if(lease.epoch!==item.stopEpoch) throw new Error('WORKER_STOP_EPOCH_STALE: failure transition belongs to an old STOP epoch.');
    const found=await client.query(
      `SELECT status,lease_owner,attempt_count,max_attempts FROM jerry_task_execution_queue
        WHERE owner_id=$1 AND queue_id=$2 FOR UPDATE`,[item.ownerId,item.queueId]);
    const row=found.rows[0];
    if(!row||row.status!=='claimed'||row.lease_owner!==item.leaseOwner) return;
    const canRetry=retryable&&Number(row.attempt_count)<Number(row.max_attempts);
    if(canRetry) {
      const seconds=Math.min(MAX_BACKOFF_SECONDS,5*2**Math.max(0,Number(row.attempt_count)-1));
      await client.query(
        `UPDATE jerry_task_execution_queue
            SET status='retry_wait',available_at=now()+($1::int*interval '1 second'),
                lease_owner=NULL,lease_expires_at=NULL,heartbeat_at=NULL,last_error=$2,updated_at=now()
          WHERE owner_id=$3 AND queue_id=$4`,
        [seconds,message,item.ownerId,item.queueId]);
      await appendQueueEvent(client,item,item.leaseOwner,'retry_scheduled',{error:message,backoffSeconds:seconds});
      return;
    }
    await client.query(
      `UPDATE jerry_task_execution_queue
          SET status='failed',lease_owner=NULL,lease_expires_at=NULL,heartbeat_at=NULL,
              last_error=$1,updated_at=now()
        WHERE owner_id=$2 AND queue_id=$3`,[message,item.ownerId,item.queueId]);
    await client.query(
      `UPDATE task_executions SET status='interrupted',checkpoint=$1,updated_at=now()
        WHERE user_id=$2 AND execution_id=$3 AND status='running'`,
      [`Worker failed after bounded retries: ${message}`,item.ownerId,item.executionId]);
    await updateTaskWorkspace(client,item.ownerId,item.taskId,'interrupted',
      `Worker failed after bounded retries; review and explicitly retry: ${message}`);
    await client.query(
      `INSERT INTO task_execution_events
        (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json,created_at)
       VALUES($1,$2,$3,$4,'interrupted','running','interrupted',$5::jsonb,now())`,
      [item.ownerId,item.executionId,item.taskId,item.ownerUid,
       JSON.stringify({workerId:item.leaseOwner,error:message,retriesExhausted:true})]);
    await appendQueueEvent(client,item,item.leaseOwner,'failed',{error:message,retriesExhausted:true});
  }));
}

function isRetryableBrainAnalysisFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (/^No model provider is configured for this task\./i.test(message) ||
      /^JERRY_DAILY_PROVIDER_TOKEN_LIMIT must be configured/i.test(message)) return false;
  return true;
}

export async function runNextWorkspaceAuditTask(
  workerId: string,
  options: { generateBrainAnalysis?: BrainAnalysisGenerator; signal?: AbortSignal } = {},
): Promise<boolean> {
  const item=await claimNextWorkspaceAuditTask(workerId);
  if(!item) return false;
  try {
    if(!await heartbeatClaimedWorkspaceAuditTask(item)) {
      throw new Error('WORKER_LEASE_LOST: worker could not renew its execution lease before reading the workspace.');
    }
    const snapshot=await readWorkspaceForClaimedTask(item);
    if (item.executionKind === 'brain_analysis') {
      const { executeBrainAnalysis, verifyBrainAnalysis } = await import('../lib/brainAnalysisExecutor.ts');
      const tasks=stringArray(snapshot.tasks);
      const task=tasks.find(candidate=>candidate.id===item.taskId);
      if(!task||task.status!=='running') throw new Error('WORKSPACE_TASK_NOT_RUNNING: exact brain-analysis task is no longer running.');
      const result=await executeBrainAnalysis({
        ownerUid:item.ownerUid,taskId:item.taskId,executionId:item.executionId,
        title:String(task.title??''),description:String(task.description??''),
      },{generate:options.generateBrainAnalysis,signal:options.signal});
      const verification=verifyBrainAnalysis(snapshot,result,item.taskId,item.executionId);
      if(!verification) throw new Error('WORKER_VERIFICATION_FAILED: brain-analysis contract verification failed.');
      if(!await heartbeatClaimedWorkspaceAuditTask(item)) {
        throw new Error('WORKER_LEASE_LOST: worker could not renew its execution lease before completion.');
      }
      await completeClaimedBrainAnalysisTask(item,result,verification);
    } else {
      const result=executeWorkspaceAudit(snapshot,item.taskId,item.executionId);
      result.commercialPipeline=await readOwnerGscCommercialPipelineSnapshot(item.ownerUid);
      const verification=verifyWorkspaceAudit(snapshot,result,item.taskId,item.executionId);
      if(!verification) throw new Error('WORKER_VERIFICATION_FAILED: independent workspace audit verification failed.');
      if(!await heartbeatClaimedWorkspaceAuditTask(item)) {
        throw new Error('WORKER_LEASE_LOST: worker could not renew its execution lease before completion.');
      }
      await completeClaimedWorkspaceAuditTask(item,result,verification);
    }
  } catch(error) {
    const retryable = item.executionKind === 'brain_analysis'
      ? isRetryableBrainAnalysisFailure(error)
      : true;
    await failClaimedWorkspaceAuditTask(item,error,retryable);
  }
  return true;
}

export const runNextJerryTask = runNextWorkspaceAuditTask;

export async function getOwnerTaskExecutionStatus(
  authenticatedOwnerUid: string, executionIdInput: string,
): Promise<Record<string, unknown> | null> {
  const ownerUid=requiredText(authenticatedOwnerUid,'authenticated owner UID',256);
  const executionId=requiredText(executionIdInput,'execution ID',160);
  const owner=await pool.query('SELECT id FROM users WHERE uid=$1 LIMIT 2',[ownerUid]);
  if(owner.rows.length!==1) return null;
  const result=await pool.query(
    `SELECT q.queue_id,q.task_id,q.execution_id,q.execution_kind,q.status AS queue_status,
            q.attempt_count,q.max_attempts,q.available_at,q.lease_expires_at,q.heartbeat_at,
            q.last_error,q.result_json,q.verification_json,q.stop_epoch,
            e.status AS execution_status,e.checkpoint,e.result_json AS execution_result,
            e.started_at,e.completed_at
       FROM jerry_task_execution_queue q
       JOIN task_executions e ON e.user_id=q.owner_id AND e.execution_id=q.execution_id
      WHERE q.owner_id=$1 AND q.execution_id=$2`,
    [Number(owner.rows[0].id),executionId],
  );
  if(result.rows.length!==1) return null;
  const events=await pool.query(
    `SELECT event_type,details_json,created_at FROM jerry_task_execution_queue_events
      WHERE owner_id=$1 AND execution_id=$2 ORDER BY event_id`,
    [Number(owner.rows[0].id),executionId],
  );
  return { ...result.rows[0], events:events.rows };
}
