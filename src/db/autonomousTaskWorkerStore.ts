import type { PoolClient } from 'pg';
import { createPool } from './index.ts';
import { withSharedExecutionLease } from './executionControl.ts';
import { DURABLE_TASK_WORKER_LEASE_MS } from './durableTaskWorkerPolicy.ts';
import {
  claimDurableTaskQueueItem,
  completeDurableTaskQueueItem,
  failDurableTaskQueueItem,
  lockDurableTaskQueueFailureState,
  processExpiredDurableTaskQueueItems,
  processStaleDurableTaskQueueItems,
  lockDurableTaskQueueLease,
  renewDurableTaskQueueLease,
  scheduleDurableTaskQueueRetry,
  withDurableTaskTransaction,
} from './durableTaskWorkerLifecycle.ts';
import { executeWorkspaceAudit, verifyWorkspaceAudit } from '../lib/workspaceAuditAdapter.ts';
import { createDurableTaskKindRegistry } from './durableTaskKindRegistry.ts';
import { PostgresGscSalesFollowUpDraftRepository } from './gscSalesFollowUpDraftRepository.ts';
import {
  createSalesFollowUpDraftTaskAdapter,
  type SalesFollowUpDraftTaskContext,
  type SalesFollowUpDraftSnapshot,
  type SalesFollowUpDraftTaskResult,
  type SalesFollowUpDraftTaskVerification,
} from '../lib/salesFollowUpDraftTaskAdapter.ts';
import { readIncomeOpportunityQualificationCandidates } from './incomeOpportunityQualificationStore.ts';
import { buildIncomeOpportunityReviewSnapshot } from '../lib/incomeOpportunityQualificationReviewSnapshot.ts';
import {
  createIncomeOpportunityReviewAdapter,
  type IncomeOpportunityReviewContext,
  type IncomeOpportunityReviewResult,
  type IncomeOpportunityReviewVerification,
} from '../lib/incomeOpportunityReviewAdapter.ts';
import type { WorkspaceAuditResult, WorkspaceAuditVerification, GscCommercialPipelineSnapshot } from '../lib/workspaceAuditAdapter.ts';
export type { WorkspaceAuditTaskCounts, WorkspaceAuditResult, WorkspaceAuditVerification, GscCommercialPipelineSnapshot } from '../lib/workspaceAuditAdapter.ts';
export { executeWorkspaceAudit, verifyWorkspaceAudit } from '../lib/workspaceAuditAdapter.ts';

const pool = createPool();

interface WorkspaceAuditCommitEvidence {
  workspace: unknown;
  commercialPipeline: GscCommercialPipelineSnapshot;
}

interface WorkspaceAuditAdapterContext {
  item: ClaimedWorkspaceAuditTask;
  /** Populated only after canonical rows are locked at the completion boundary. */
  commitEvidence?: WorkspaceAuditCommitEvidence;
}

export interface ClaimedWorkspaceAuditTask {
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

function objectState(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Workspace snapshot is not a JSON object.');
  }
  return value as Record<string, unknown>;
}

function stringArray(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    : [];
}

function requiredText(value: unknown, label: string, max = 200): string {
  if (typeof value !== 'string') throw new Error(`A valid ${label} is required.`);
  const result = value.trim();
  if (!result || result.length > max || /[\u0000-\u001f\u007f]/.test(result)) {
    throw new Error(`A valid ${label} is required.`);
  }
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

async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  return withDurableTaskTransaction(pool, work);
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

export async function claimNextWorkspaceAuditTask(
  workerIdInput: string, executionKind: 'workspace_audit' | 'income_opportunity_review' | 'sales_follow_up_draft' = 'workspace_audit',
): Promise<ClaimedWorkspaceAuditTask | null> {
  durableTaskKindRegistry.resolve(executionKind);
  const workerId = requiredText(workerIdInput,'worker identity',160);
  return withSharedExecutionLease(async lease => transaction(async client => {
    await processStaleDurableTaskQueueItems(client, lease.epoch, workerId, async row => {
      const ownerId=Number(row.owner_id);
      const executionId=String(row.execution_id);
      const taskId=String(row.task_id);
      await client.query(
        `UPDATE task_executions SET status='interrupted',checkpoint='Shared STOP epoch changed before worker execution.',updated_at=now()
          WHERE user_id=$1 AND execution_id=$2 AND status='running'`,
        [ownerId,executionId],
      );
      await updateTaskWorkspace(client,ownerId,taskId,'interrupted',
        'Shared STOP epoch changed before worker execution; owner review is required.');
      const owner=await client.query('SELECT uid FROM users WHERE id=$1',[ownerId]);
      await client.query(
        `INSERT INTO task_execution_events
          (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json,created_at)
         VALUES($1,$2,$3,$4,'interrupted','running','interrupted',$5::jsonb,now())`,
        [ownerId,executionId,taskId,String(owner.rows[0]?.uid ?? workerId),
         JSON.stringify({reason:'shared_stop_epoch_changed',previousStopEpoch:Number(row.stop_epoch),currentStopEpoch:lease.epoch})],
      );
    });

    const exhaustedReason='worker_lease_expired_after_retry_limit';
    await processExpiredDurableTaskQueueItems(client,workerId,exhaustedReason,async row => {
      const ownerId=Number(row.owner_id);
      const executionId=String(row.execution_id);
      const taskId=String(row.task_id);
      await client.query(
        `UPDATE task_executions SET status='interrupted',checkpoint=$1,updated_at=now()
          WHERE user_id=$2 AND execution_id=$3 AND status='running'`,
        [exhaustedReason,ownerId,executionId]);
      await updateTaskWorkspace(client,ownerId,taskId,'interrupted',
        'Worker lease expired after the retry limit; reconcile before retrying.');
      await client.query(
        `INSERT INTO task_execution_events
          (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json,created_at)
         VALUES($1,$2,$3,$4,'interrupted','running','interrupted',$5::jsonb,now())`,
        [ownerId,executionId,taskId,String(row.owner_uid),
         JSON.stringify({reason:exhaustedReason,retriesExhausted:true})],
      );
    });

    const claimed = await claimDurableTaskQueueItem(client, {
      executionKind,
      workerId,
      stopEpoch: lease.epoch,
      leaseMilliseconds: DURABLE_TASK_WORKER_LEASE_MS,
    });
    if (!claimed) return null;
    const row = claimed.row;
    return {
      ownerId: Number(row.owner_id),
      queueId: String(row.queue_id),
      executionId: String(row.execution_id),
      ownerUid: String(row.owner_uid),
      taskId: String(row.task_id),
      requestHash: String(row.request_hash),
      stopEpoch: lease.epoch,
      attemptCount: claimed.attemptCount,
      maxAttempts: claimed.maxAttempts,
      leaseOwner: workerId,
    };
  }));
}

const workspaceAuditAdapter = {
  kind: 'workspace_audit',
  async readSnapshot(context: WorkspaceAuditAdapterContext): Promise<Record<string, unknown>> {
    return readWorkspaceForClaimedTask(context.item);
  },
  async execute(
    context: WorkspaceAuditAdapterContext,
    snapshot: Record<string, unknown>,
  ): Promise<WorkspaceAuditResult> {
    return executeWorkspaceAudit(snapshot, context.item.taskId, context.item.executionId);
  },
  async verify(
    context: WorkspaceAuditAdapterContext,
    snapshot: Record<string, unknown>,
    result: WorkspaceAuditResult,
  ): Promise<WorkspaceAuditVerification | null> {
    return verifyWorkspaceAudit(snapshot, result, context.item.taskId, context.item.executionId);
  },
  async verifyAtCommit(
    context: WorkspaceAuditAdapterContext,
    result: WorkspaceAuditResult,
    verification: WorkspaceAuditVerification,
  ): Promise<boolean> {
    const evidence = context.commitEvidence;
    if (!evidence || !result.commercialPipeline ||
        JSON.stringify(evidence.commercialPipeline) !== JSON.stringify(result.commercialPipeline)) {
      return false;
    }
    const independentlyVerified = verifyWorkspaceAudit(
      evidence.workspace, result, context.item.taskId, context.item.executionId,
    );
    return Boolean(
      independentlyVerified &&
      independentlyVerified.evidenceDigest === verification.evidenceDigest &&
      verification.verifierId === 'workspace-audit-verifier-v1' &&
      JSON.stringify(independentlyVerified.criteriaResults) === JSON.stringify(verification.criteriaResults)
    );
  },
};

const incomeOpportunityReviewAdapter = createIncomeOpportunityReviewAdapter(async context => {
  const qualifications = await readIncomeOpportunityQualificationCandidates({
    uid: context.ownerUid,
    opportunityId: context.opportunityId,
  });
  return buildIncomeOpportunityReviewSnapshot({
    authenticatedOwnerUid: context.ownerUid,
    qualifications,
  });
});

function buildSalesFollowUpDraftTaskContext(
  item: ClaimedWorkspaceAuditTask,
  workspaceState: unknown,
  commitClient?: PoolClient,
): SalesFollowUpDraftTaskContext {
  const state = objectState(workspaceState);
  const task = stringArray(state.tasks).find(candidate => candidate.id === item.taskId);
  if (!task || task.status !== 'running' || task.executionKind !== 'sales_follow_up_draft' ||
      task.category !== 'operations' || task.backgroundEligible !== true ||
      task.requiresApproval === true || Number(task.financialImpactUsd ?? 0) !== 0 ||
      Number(task.expectedRevenueUsd ?? task.projectedRevenueUsd ?? 0) !== 0) {
    throw new Error('SALES_DRAFT_TASK_POLICY_INVALID: only an explicit zero-spend owner-review task is supported.');
  }
  return {
    ownerUid: item.ownerUid,
    taskId: item.taskId,
    executionId: item.executionId,
    prospectId: requiredText(task.salesFollowUpProspectId, 'sales follow-up prospect ID', 80),
    businessName: requiredText(task.salesFollowUpBusinessName, 'sales follow-up business name', 160),
    ...(task.salesFollowUpRecipientName === undefined ? {} :
      { recipientName: requiredText(task.salesFollowUpRecipientName, 'sales follow-up recipient name', 100) }),
    ...(commitClient ? { commitClient } : {}),
  };
}

async function readSalesFollowUpDraftSnapshot(
  context: SalesFollowUpDraftTaskContext,
): Promise<SalesFollowUpDraftSnapshot> {
  const client = context.commitClient as PoolClient | undefined;
  const result = await (client ?? pool).query(
    `SELECT prospect_id AS "prospectId",buyer_problem AS "buyerProblem",
       evidence_summary AS "evidenceSummary",contact_permission_status AS "contactPermissionStatus",
       suppressed
      FROM jerry_gsc_prospects WHERE owner_uid=$1 AND prospect_id=$2`,
    [context.ownerUid, context.prospectId],
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error('SALES_DRAFT_PROSPECT_NOT_FOUND: prospect is not owned by the claimed owner.');
  return {
    prospectId: requiredText(row.prospectId, 'prospect ID', 80),
    buyerProblem: requiredText(row.buyerProblem, 'buyer problem evidence', 600),
    evidenceSummary: requiredText(row.evidenceSummary, 'source evidence summary', 800),
    contactPermissionStatus: requiredText(row.contactPermissionStatus, 'contact permission status', 40) as SalesFollowUpDraftSnapshot['contactPermissionStatus'],
    suppressed: row.suppressed === true,
  };
}

const salesFollowUpDraftAdapter = createSalesFollowUpDraftTaskAdapter(
  readSalesFollowUpDraftSnapshot,
  async (context, snapshot) => {
    // Repository re-reads and locks the exact owner-scoped prospect before inserting.
    const repository = new PostgresGscSalesFollowUpDraftRepository(pool, context.ownerUid);
    return repository.createPending({
      prospectId: context.prospectId,
      businessName: context.businessName,
      recipientName: context.recipientName,
      idempotencyKey: `task-${context.executionId}`,
    });
  },
  async context => {
    const client = context.commitClient as PoolClient | undefined;
    const query = client ?? pool;
    const result = await query.query(
      `SELECT draft_id AS id,prospect_id AS "prospectId",subject,body,
         permission_status AS "permissionStatus",review_status AS "reviewStatus",
         evidence_fingerprint AS "evidenceFingerprint"
        FROM jerry_gsc_sales_follow_up_drafts
       WHERE owner_uid=$1 AND idempotency_key=$2`,
      [context.ownerUid, `task-${context.executionId}`],
    );
    return (result.rows[0] as any) ?? null;
  },
);

const durableTaskKindRegistry = createDurableTaskKindRegistry<any>([
  workspaceAuditAdapter,
  incomeOpportunityReviewAdapter,
  salesFollowUpDraftAdapter,
]);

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
    return renewDurableTaskQueueLease(client, item, DURABLE_TASK_WORKER_LEASE_MS);
  }));
}

export async function completeClaimedWorkspaceAuditTask(
  item: ClaimedWorkspaceAuditTask,
  result: WorkspaceAuditResult,
  verification: WorkspaceAuditVerification,
): Promise<void> {
  if(verification.status!=='passed'||verification.criteriaResults.length<5) {
    throw new Error('WORKER_VERIFICATION_REQUIRED: independent verification did not pass.');
  }
  await withSharedExecutionLease(async lease => transaction(async client => {
    if(lease.epoch!==item.stopEpoch) throw new Error('WORKER_STOP_EPOCH_STALE: STOP epoch changed before completion.');
    await lockDurableTaskQueueLease(client, item, lease.epoch);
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
    const currentCommercialPipeline=await readGscCommercialPipelineSnapshot(client,item.ownerUid);
    if (!result.commercialPipeline ||
        JSON.stringify(currentCommercialPipeline) !== JSON.stringify(result.commercialPipeline)) {
      throw new Error('WORKER_COMMERCIAL_EVIDENCE_STALE: owner-scoped commercial evidence changed before completion.');
    }
    const adapterContext: WorkspaceAuditAdapterContext = {
      item,
      commitEvidence: {
        workspace: workspace.rows[0].state_json,
        commercialPipeline: currentCommercialPipeline,
      },
    };
    const adapter = durableTaskKindRegistry.resolve('workspace_audit') as typeof workspaceAuditAdapter;
    if (!await adapter.verifyAtCommit(adapterContext,result,verification)) {
      throw new Error('WORKER_VERIFICATION_STALE_OR_FORGED: completion evidence must be independently recomputed from the locked workspace and owner-scoped commercial snapshot.');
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
    await completeDurableTaskQueueItem(client, item, result, verification);
  }));
}

export async function failClaimedWorkspaceAuditTask(
  item: ClaimedWorkspaceAuditTask, error: unknown, retryable = true,
): Promise<void> {
  const message=(error instanceof Error?error.message:String(error)).slice(0,1000);
  await withSharedExecutionLease(async lease => transaction(async client => {
    if(lease.epoch!==item.stopEpoch) throw new Error('WORKER_STOP_EPOCH_STALE: failure transition belongs to an old STOP epoch.');
    const row=await lockDurableTaskQueueFailureState(client,item.ownerId,item.queueId);
    if(!row||row.status!=='claimed'||row.lease_owner!==item.leaseOwner) return;
    const retryScheduled=await scheduleDurableTaskQueueRetry(
      client,item,message,Number(row.attempt_count),Number(row.max_attempts),retryable,
    );
    if(retryScheduled) return;
    await failDurableTaskQueueItem(client,item,message);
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

  }));
}

export async function runNextWorkspaceAuditTask(workerId: string): Promise<boolean> {
  const item=await claimNextWorkspaceAuditTask(workerId);
  if(!item) return false;
  try {
    if(!await heartbeatClaimedWorkspaceAuditTask(item)) {
      throw new Error('WORKER_LEASE_LOST: worker could not renew its execution lease before reading the workspace.');
    }
    const adapter = durableTaskKindRegistry.resolve('workspace_audit') as typeof workspaceAuditAdapter;
    const adapterContext: WorkspaceAuditAdapterContext = { item };
    const snapshot=await adapter.readSnapshot(adapterContext);
    const result=await adapter.execute(adapterContext,snapshot);
    result.commercialPipeline=await readOwnerGscCommercialPipelineSnapshot(item.ownerUid);
    const verification=await adapter.verify(adapterContext,snapshot,result);
    if(!verification) throw new Error('WORKER_VERIFICATION_FAILED: independent workspace audit verification failed.');
    if(!await heartbeatClaimedWorkspaceAuditTask(item)) {
      throw new Error('WORKER_LEASE_LOST: worker could not renew its execution lease before completion.');
    }
    await completeClaimedWorkspaceAuditTask(item,result,verification);
  } catch(error) {
    await failClaimedWorkspaceAuditTask(item,error,true);
  }
  return true;
}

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


/** Build the exact owner/task/opportunity binding from canonical workspace state. */
export function buildIncomeOpportunityReviewTaskContext(
  item: ClaimedWorkspaceAuditTask,
  workspaceState: unknown,
): IncomeOpportunityReviewContext {
  const state = objectState(workspaceState);
  const task = stringArray(state.tasks).find(candidate => candidate.id === item.taskId);
  if (!task || task.status !== 'running') {
    throw new Error('INCOME_REVIEW_TASK_NOT_RUNNING: exact owner task is not running.');
  }
  if (task.executionKind !== 'income_opportunity_review' ||
      task.category !== 'operations' ||
      task.backgroundEligible !== true ||
      task.requiresApproval === true ||
      Number(task.financialImpactUsd ?? 0) !== 0 ||
      Number(task.expectedRevenueUsd ?? task.projectedRevenueUsd ?? 0) !== 0) {
    throw new Error('INCOME_REVIEW_TASK_POLICY_INVALID: only zero-spend operations review tasks are supported.');
  }
  return {
    ownerUid: item.ownerUid,
    taskId: item.taskId,
    executionId: item.executionId,
    opportunityId: requiredText(task.incomeOpportunityId, 'income opportunity ID', 200),
  };
}

async function readIncomeOpportunityReviewTaskContext(
  item: ClaimedWorkspaceAuditTask,
): Promise<IncomeOpportunityReviewContext> {
  const result = await pool.query('SELECT state_json FROM workspaces WHERE user_id=$1', [item.ownerId]);
  if (result.rows.length !== 1) {
    throw new Error('INCOME_REVIEW_WORKSPACE_MISSING: owner workspace is unavailable.');
  }
  return buildIncomeOpportunityReviewTaskContext(item, result.rows[0].state_json);
}

/** Commit only a freshly re-read deterministic assessment for owner review. */
export async function completeClaimedIncomeOpportunityReviewTask(
  item: ClaimedWorkspaceAuditTask,
  context: IncomeOpportunityReviewContext,
  result: IncomeOpportunityReviewResult,
  verification: IncomeOpportunityReviewVerification,
): Promise<void> {
  if (verification.status !== 'passed' ||
      result.taskId !== item.taskId ||
      result.executionId !== item.executionId ||
      result.ownerUid !== item.ownerUid ||
      result.opportunityId !== context.opportunityId) {
    throw new Error('INCOME_REVIEW_VERIFICATION_REQUIRED: result identity or independent verification is invalid.');
  }
  await withSharedExecutionLease(async lease => transaction(async client => {
    if (lease.epoch !== item.stopEpoch) {
      throw new Error('WORKER_STOP_EPOCH_STALE: STOP epoch changed before income review completion.');
    }
    await lockDurableTaskQueueLease(client, item, lease.epoch);
    const execution = await client.query(
      'SELECT status FROM task_executions WHERE user_id=$1 AND execution_id=$2 FOR UPDATE',
      [item.ownerId, item.executionId],
    );
    if (execution.rows[0]?.status !== 'running') {
      throw new Error('WORKER_EXECUTION_NOT_RUNNING: canonical income review execution cannot be completed.');
    }
    const workspace = await client.query(
      'SELECT state_json FROM workspaces WHERE user_id=$1 FOR UPDATE',
      [item.ownerId],
    );
    if (workspace.rows.length !== 1) {
      throw new Error('WORKER_WORKSPACE_MISSING: canonical owner workspace is unavailable.');
    }
    const canonicalContext = buildIncomeOpportunityReviewTaskContext(item, workspace.rows[0].state_json);
    // Source-capture and qualification append paths lock this same owner/opportunity row.
    // Holding it through commit-time revalidation prevents a newer capture being appended
    // between the canonical evidence read and task completion.
    const opportunityLock = await client.query(
      `SELECT opportunity_id FROM jerry_income_opportunities
        WHERE owner_uid=$1 AND opportunity_id=$2 FOR UPDATE`,
      [item.ownerUid, canonicalContext.opportunityId],
    );
    if (opportunityLock.rowCount !== 1) {
      throw new Error('INCOME_REVIEW_OPPORTUNITY_NOT_FOUND: opportunity is not owned by the claimed owner.');
    }
    const adapter = durableTaskKindRegistry.resolve('income_opportunity_review') as typeof incomeOpportunityReviewAdapter;
    if (!await adapter.verifyAtCommit(canonicalContext, result, verification)) {
      throw new Error('INCOME_REVIEW_EVIDENCE_STALE_OR_FORGED: latest owner-scoped qualification evidence must be re-read and independently verified at commit.');
    }
    const checkpoint = `Income opportunity review ${item.executionId} independently verified; owner review is required.`;
    const output = JSON.stringify({
      status: 'pending_owner_review',
      taskId: result.taskId,
      executionId: result.executionId,
      opportunityId: result.opportunityId,
      capturedAt: result.capturedAt,
      summary: result.summary,
      assessments: result.assessments,
      evidenceDigest: result.evidenceDigest,
      verification: verification.evidenceDigest,
    }, null, 2);
    await updateTaskWorkspace(client, item.ownerId, item.taskId, 'completed', checkpoint, output);
    await client.query(
      `UPDATE task_executions SET status='completed',checkpoint=$1,result_json=$2::jsonb,
          completed_at=now(),updated_at=now()
        WHERE user_id=$3 AND execution_id=$4 AND status='running'`,
      [checkpoint, JSON.stringify({ deliverableOutput: output, projectedRevenueUsd: 0, incomeOpportunityReview: result, verification }), item.ownerId, item.executionId],
    );
    await client.query(
      `INSERT INTO task_execution_events
        (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json,created_at)
       VALUES($1,$2,$3,$4,'completed','running','completed',$5::jsonb,now())`,
      [item.ownerId, item.executionId, item.taskId, item.ownerUid,
       JSON.stringify({ workerId: item.leaseOwner, verificationId: verification.verifierId, evidenceDigest: verification.evidenceDigest, outcome: 'pending_owner_review' })],
    );
    await completeDurableTaskQueueItem(client, item, result, verification);
  }));
}

/** Runs only the registered owner-review adapter; it never applies, contacts or pays. */
export async function runNextIncomeOpportunityReviewTask(workerId: string): Promise<boolean> {
  const item = await claimNextWorkspaceAuditTask(workerId, 'income_opportunity_review');
  if (!item) return false;
  try {
    if (!await heartbeatClaimedWorkspaceAuditTask(item)) {
      throw new Error('WORKER_LEASE_LOST: income review worker could not renew its lease before reading evidence.');
    }
    const context = await readIncomeOpportunityReviewTaskContext(item);
    const adapter = durableTaskKindRegistry.resolve('income_opportunity_review') as typeof incomeOpportunityReviewAdapter;
    const snapshot = await adapter.readSnapshot(context);
    const result = await adapter.execute(context, snapshot);
    const verification = await adapter.verify(context, snapshot, result);
    if (!verification) {
      throw new Error('INCOME_REVIEW_VERIFICATION_FAILED: independent assessment verification failed.');
    }
    if (!await heartbeatClaimedWorkspaceAuditTask(item)) {
      throw new Error('WORKER_LEASE_LOST: income review worker could not renew its lease before completion.');
    }
    await completeClaimedIncomeOpportunityReviewTask(item, context, result, verification);
  } catch (error) {
    await failClaimedWorkspaceAuditTask(item, error, true);
  }
  return true;
}

/** Commit only a persisted owner-review draft whose latest prospect evidence still verifies. */
export async function completeClaimedSalesFollowUpDraftTask(
  item: ClaimedWorkspaceAuditTask,
  context: SalesFollowUpDraftTaskContext,
  result: SalesFollowUpDraftTaskResult,
  verification: SalesFollowUpDraftTaskVerification,
): Promise<void> {
  if (verification.status !== 'passed' || result.ownerUid !== item.ownerUid ||
      result.taskId !== item.taskId || result.executionId !== item.executionId ||
      result.prospectId !== context.prospectId || result.sendAllowed !== false ||
      result.contactAttempted !== false) {
    throw new Error('SALES_DRAFT_VERIFICATION_REQUIRED: result identity or safety boundary is invalid.');
  }
  await withSharedExecutionLease(async lease => transaction(async client => {
    if (lease.epoch !== item.stopEpoch) {
      throw new Error('WORKER_STOP_EPOCH_STALE: STOP epoch changed before sales draft completion.');
    }
    await lockDurableTaskQueueLease(client, item, lease.epoch);
    const execution = await client.query(
      'SELECT status FROM task_executions WHERE user_id=$1 AND execution_id=$2 FOR UPDATE',
      [item.ownerId, item.executionId],
    );
    if (execution.rows[0]?.status !== 'running') {
      throw new Error('WORKER_EXECUTION_NOT_RUNNING: canonical sales draft execution cannot be completed.');
    }
    const workspace = await client.query(
      'SELECT state_json FROM workspaces WHERE user_id=$1 FOR UPDATE',
      [item.ownerId],
    );
    if (workspace.rows.length !== 1) {
      throw new Error('WORKER_WORKSPACE_MISSING: canonical owner workspace is unavailable.');
    }
    const canonicalContext = buildSalesFollowUpDraftTaskContext(item, workspace.rows[0].state_json, client);
    const prospectLock = await client.query(
      'SELECT prospect_id FROM jerry_gsc_prospects WHERE owner_uid=$1 AND prospect_id=$2 FOR UPDATE',
      [item.ownerUid, canonicalContext.prospectId],
    );
    if (prospectLock.rowCount !== 1) {
      throw new Error('SALES_DRAFT_PROSPECT_NOT_FOUND: prospect is not owned by the claimed owner.');
    }
    const adapter = durableTaskKindRegistry.resolve('sales_follow_up_draft') as typeof salesFollowUpDraftAdapter;
    if (!await adapter.verifyAtCommit(canonicalContext, result, verification)) {
      throw new Error('SALES_DRAFT_EVIDENCE_STALE_OR_FORGED: persisted draft and latest owner-scoped prospect evidence must verify at commit.');
    }
    const checkpoint = `Sales follow-up draft ${result.draftId} independently verified; owner review required; sending disabled.`;
    const output = JSON.stringify({
      status: 'pending_owner_review',
      taskId: result.taskId,
      executionId: result.executionId,
      prospectId: result.prospectId,
      draftId: result.draftId,
      subject: result.subject,
      body: result.body,
      permissionStatus: result.permissionStatus,
      evidenceFingerprint: result.evidenceFingerprint,
      verification: verification.evidenceDigest,
      sendAllowed: false,
      contactAttempted: false,
    }, null, 2);
    await updateTaskWorkspace(client, item.ownerId, item.taskId, 'completed', checkpoint, output);
    await client.query(
      `UPDATE task_executions SET status='completed',checkpoint=$1,result_json=$2::jsonb,
          completed_at=now(),updated_at=now()
        WHERE user_id=$3 AND execution_id=$4 AND status='running'`,
      [checkpoint, JSON.stringify({ deliverableOutput: output, projectedRevenueUsd: 0,
        salesFollowUpDraft: result, verification }), item.ownerId, item.executionId],
    );
    await client.query(
      `INSERT INTO task_execution_events
        (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json,created_at)
       VALUES($1,$2,$3,$4,'completed','running','completed',$5::jsonb,now())`,
      [item.ownerId, item.executionId, item.taskId, item.ownerUid,
       JSON.stringify({ workerId: item.leaseOwner, verificationId: verification.verifierId,
         evidenceDigest: verification.evidenceDigest, outcome: 'pending_owner_review',
         sendAllowed: false, contactAttempted: false })],
    );
    await completeDurableTaskQueueItem(client, item, result, verification);
  }));
}

/** Creates one idempotent draft for owner review; this adapter never contacts a prospect. */
export async function runNextSalesFollowUpDraftTask(workerId: string): Promise<boolean> {
  const item = await claimNextWorkspaceAuditTask(workerId, 'sales_follow_up_draft');
  if (!item) return false;
  try {
    if (!await heartbeatClaimedWorkspaceAuditTask(item)) {
      throw new Error('WORKER_LEASE_LOST: sales draft worker could not renew its lease before reading evidence.');
    }
    const workspace = await pool.query('SELECT state_json FROM workspaces WHERE user_id=$1', [item.ownerId]);
    if (workspace.rows.length !== 1) {
      throw new Error('SALES_DRAFT_WORKSPACE_MISSING: owner workspace is unavailable.');
    }
    const context = buildSalesFollowUpDraftTaskContext(item, workspace.rows[0].state_json);
    const adapter = durableTaskKindRegistry.resolve('sales_follow_up_draft') as typeof salesFollowUpDraftAdapter;
    const snapshot = await adapter.readSnapshot(context);
    const result = await adapter.execute(context, snapshot);
    const verification = await adapter.verify(context, snapshot, result);
    if (!verification) {
      throw new Error('SALES_DRAFT_VERIFICATION_FAILED: persisted draft did not match the canonical prospect evidence.');
    }
    if (!await heartbeatClaimedWorkspaceAuditTask(item)) {
      throw new Error('WORKER_LEASE_LOST: sales draft worker could not renew its lease before completion.');
    }
    await completeClaimedSalesFollowUpDraftTask(item, context, result, verification);
  } catch (error) {
    await failClaimedWorkspaceAuditTask(item, error, true);
  }
  return true;
}
