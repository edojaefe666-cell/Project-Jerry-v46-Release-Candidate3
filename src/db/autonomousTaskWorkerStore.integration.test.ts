import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { recoverStaleTaskExecutions, startTaskExecution } from './users.ts';
import { upsertIncomeOpportunity } from './incomeOpportunityStore.ts';
import { appendIncomeOpportunityQualificationCandidate } from './incomeOpportunityQualificationStore.ts';
import type { PersistedIncomeOpportunityQualificationCandidate } from '../lib/incomeOpportunityQualificationCandidate.ts';
import {
  claimNextWorkspaceAuditTask,
  completeClaimedWorkspaceAuditTask,
  executeWorkspaceAudit,
  failClaimedWorkspaceAuditTask,
  getOwnerTaskExecutionStatus,
  readWorkspaceForClaimedTask,
  runNextWorkspaceAuditTask,
  runNextIncomeOpportunityReviewTask,
  runNextSalesFollowUpDraftTask,
  readOwnerGscCommercialPipelineSnapshot,
  verifyWorkspaceAudit,
} from './autonomousTaskWorkerStore.ts';

const enabled=process.env.JERRY_TASK_EXECUTION_TEST_DATABASE==='1';
const databaseName=process.env.SQL_DB_NAME??'';

function task(id:string) {
  return {
    id,goalId:'goal-worker-test',title:'Audit Jerry workspace',description:'Read-only audit of the current owner workspace.',
    category:'operations',executionKind:'workspace_audit',status:'queued',idempotencyKey:`task-${id}`,
    attempts:0,lastCheckpoint:'created',requiresApproval:false,financialImpactUsd:0,
    expectedRevenueUsd:0,backgroundEligible:true,updatedAt:new Date().toISOString(),
  };
}

test('durable task queue claims atomically, retries safely, verifies independently and fences stale STOP epochs',{
  skip:!enabled?'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for disposable PostgreSQL only.':false,
},async()=>{
  assert.notEqual(process.env.NODE_ENV,'production');
  assert.ok(process.env.SQL_HOST&&process.env.SQL_USER&&/test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');
  const pool=createPool();
  const suffix=randomUUID();
  const ownerUid=`worker-owner-${suffix}`;
  const email=`${suffix}@worker.invalid`;
  const ids={success:`task-success-${suffix}`,retry:`task-retry-${suffix}`,exhausted:`task-exhausted-${suffix}`,race:`task-race-${suffix}`,stale:`task-stale-${suffix}`,changed:`task-changed-${suffix}`,commercial:`task-commercial-${suffix}`};
  try {
    const user=await pool.query('INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id',[ownerUid,email]);
    const ownerId=Number(user.rows[0].id);
    const state={
      goals:[{id:'goal-worker-test',title:'Worker test goal'}],
      approvals:[],
      tasks:[task(ids.success),task(ids.retry),task(ids.exhausted),task(ids.race),task(ids.stale),task(ids.changed),task(ids.commercial)],
    };
    await pool.query('INSERT INTO workspaces(user_id,state_json) VALUES($1,$2::jsonb)',[ownerId,JSON.stringify(state)]);
    await pool.query(
      `INSERT INTO jerry_gsc_prospects
        (owner_uid,prospect_id,source_type,source_reference,source_observed_at,evidence_summary,
         confidence_score,country_code,customer_segment,buyer_problem,stage)
       VALUES
        ($1,$2,'public_web','https://example.invalid/prospect-a',now(),'Public evidence indicates a recurring workflow problem.',80,'US','Small agencies','Manual reporting creates recurring delivery delays.','researched'),
        ($1,$3,'referral','referral:worker-fixture',now(),'Referral evidence confirms a recurring operations problem.',90,'NG','Small businesses','Manual customer follow-up causes missed renewals.','qualified')`,
      [ownerUid,`prospect-a-${suffix}`,`prospect-b-${suffix}`],
    );
    await pool.query(
      `INSERT INTO jerry_gsc_prospects
        (owner_uid,prospect_id,source_type,source_reference,source_observed_at,evidence_summary,
         confidence_score,country_code,customer_segment,buyer_problem)
       VALUES ($1,$2,'public_web','https://example.invalid/foreign-prospect',now(),
         'A different owner''s prospect must never appear in this audit.',70,'GB','Other owner',
         'This separate owner''s customer workflow is unrelated.')`,
      [`foreign-owner-${suffix}`,`foreign-prospect-${suffix}`],
    );

    const start=async(taskId:string,key:string)=>startTaskExecution(ownerUid,email,taskId,key);
    const started=await start(ids.success,`exec-key-success-${suffix}`);
    assert.equal(started.status,'running');
    // A legacy heartbeat sweep must never interrupt an execution that has a durable queue row.
    await pool.query(
      `UPDATE task_executions SET updated_at=now()-interval '1 hour' WHERE user_id=$1 AND execution_id=$2`,
      [ownerId,started.executionId],
    );
    const legacyRecovery=await recoverStaleTaskExecutions(ownerUid,email,1_000);
    assert.equal(legacyRecovery.recoveredCount,0);
    const protectedExecution=await pool.query(
      `SELECT e.status,q.status AS queue_status FROM task_executions e
         JOIN jerry_task_execution_queue q ON q.owner_id=e.user_id AND q.execution_id=e.execution_id
        WHERE e.user_id=$1 AND e.execution_id=$2`,
      [ownerId,started.executionId],
    );
    assert.deepEqual([protectedExecution.rows[0]?.status,protectedExecution.rows[0]?.queue_status],['running','queued']);
    const queued=await pool.query(
      'SELECT status,execution_kind,stop_epoch FROM jerry_task_execution_queue WHERE owner_id=$1 AND execution_id=$2',
      [ownerId,started.executionId],
    );
    assert.deepEqual([queued.rows[0]?.status,queued.rows[0]?.execution_kind],['queued','workspace_audit']);
    const enqueued=await pool.query(
      'SELECT event_type FROM jerry_task_execution_queue_events WHERE owner_id=$1 AND execution_id=$2 ORDER BY event_id',
      [ownerId,started.executionId],
    );
    assert.deepEqual(enqueued.rows.map(x=>x.event_type),['enqueued']);
    assert.equal(await runNextWorkspaceAuditTask(`worker-success-${suffix}`),true);
    const completed=await pool.query(
      `SELECT q.status,q.verification_json->>'status' AS verification_status,e.status AS execution_status
         FROM jerry_task_execution_queue q JOIN task_executions e
           ON e.user_id=q.owner_id AND e.execution_id=q.execution_id
        WHERE q.owner_id=$1 AND q.execution_id=$2`,
      [ownerId,started.executionId],
    );
    assert.deepEqual([completed.rows[0]?.status,completed.rows[0]?.verification_status,completed.rows[0]?.execution_status],
      ['completed','passed','completed']);
    const completedWorkspace=await pool.query('SELECT state_json FROM workspaces WHERE user_id=$1',[ownerId]);
    const completedState=completedWorkspace.rows[0]?.state_json as {tasks?:Array<{id?:string;status?:string}>};
    assert.equal(completedState.tasks?.find(x=>x.id===ids.success)?.status,'completed');
    const ownerStatus=await getOwnerTaskExecutionStatus(ownerUid,started.executionId);
    assert.equal(ownerStatus?.queue_status,'completed');
    assert.equal((ownerStatus?.verification_json as Record<string,unknown>)?.status,'passed');
    const commercial=(ownerStatus?.result_json as {commercialPipeline?:{prospects?:{total:number;researched:number;qualified:number};customers?:{total:number};orders?:{total:number}}})?.commercialPipeline;
    assert.deepEqual(commercial?.prospects,{total:2,researched:1,qualified:1,engaged:0,opportunity:0,converted:0,disqualified:0,suppressed:0,permissionUnknown:2});
    assert.equal(commercial?.customers?.total,0);
    assert.equal(commercial?.orders?.total,0);
    assert.deepEqual((ownerStatus?.events as Array<{event_type:string}>)?.map(x=>x.event_type),
      ['enqueued','claimed','heartbeat','heartbeat','verified','completed']);
    assert.equal(await getOwnerTaskExecutionStatus(`not-${ownerUid}`,started.executionId),null);
    assert.equal(await runNextWorkspaceAuditTask(`worker-empty-${suffix}`),false);

    const retryStarted=await start(ids.retry,`exec-key-retry-${suffix}`);
    const retryClaim=await claimNextWorkspaceAuditTask(`worker-retry-first-${suffix}`);
    assert.equal(retryClaim?.executionId,retryStarted.executionId);
    await failClaimedWorkspaceAuditTask(retryClaim!,new Error('transient read timeout'),true);
    await pool.query(
      'UPDATE jerry_task_execution_queue SET available_at=now() WHERE owner_id=$1 AND execution_id=$2',
      [ownerId,retryStarted.executionId],
    );
    assert.equal(await runNextWorkspaceAuditTask(`worker-retry-second-${suffix}`),true);
    const retryResult=await pool.query(
      'SELECT status,attempt_count FROM jerry_task_execution_queue WHERE owner_id=$1 AND execution_id=$2',
      [ownerId,retryStarted.executionId],
    );
    assert.deepEqual([retryResult.rows[0]?.status,Number(retryResult.rows[0]?.attempt_count)],['completed',2]);
    const retryEvents=await pool.query(
      'SELECT event_type FROM jerry_task_execution_queue_events WHERE owner_id=$1 AND execution_id=$2 ORDER BY event_id',
      [ownerId,retryStarted.executionId],
    );
    assert.deepEqual(retryEvents.rows.map(x=>x.event_type),
      ['enqueued','claimed','retry_scheduled','claimed','heartbeat','heartbeat','verified','completed']);

    const exhaustedStarted=await start(ids.exhausted,`exec-key-exhausted-${suffix}`);
    const exhaustedClaim=await claimNextWorkspaceAuditTask(`worker-exhausted-first-${suffix}`);
    assert.equal(exhaustedClaim?.executionId,exhaustedStarted.executionId);
    await pool.query(
      `UPDATE jerry_task_execution_queue
          SET attempt_count=max_attempts,lease_expires_at=now()-interval '1 second'
        WHERE owner_id=$1 AND execution_id=$2`,
      [ownerId,exhaustedStarted.executionId],
    );
    assert.equal(await claimNextWorkspaceAuditTask(`worker-exhausted-sweeper-${suffix}`),null);
    const exhaustedResult=await pool.query(
      `SELECT q.status,e.status AS execution_status,q.last_error
         FROM jerry_task_execution_queue q JOIN task_executions e
           ON e.user_id=q.owner_id AND e.execution_id=q.execution_id
        WHERE q.owner_id=$1 AND q.execution_id=$2`,
      [ownerId,exhaustedStarted.executionId],
    );
    assert.deepEqual(
      [exhaustedResult.rows[0]?.status,exhaustedResult.rows[0]?.execution_status,exhaustedResult.rows[0]?.last_error],
      ['failed','interrupted','worker_lease_expired_after_retry_limit'],
    );
    const exhaustedEvents=await pool.query(
      'SELECT event_type FROM jerry_task_execution_queue_events WHERE owner_id=$1 AND execution_id=$2 ORDER BY event_id',
      [ownerId,exhaustedStarted.executionId],
    );
    assert.deepEqual(exhaustedEvents.rows.map(x=>x.event_type),['enqueued','claimed','failed']);

    const raceStarted=await start(ids.race,`exec-key-race-${suffix}`);
    const claims=await Promise.all([
      claimNextWorkspaceAuditTask(`worker-race-a-${suffix}`),
      claimNextWorkspaceAuditTask(`worker-race-b-${suffix}`),
    ]);
    const winner=claims.filter(Boolean);
    assert.equal(winner.length,1,'FOR UPDATE SKIP LOCKED must permit one worker claim.');
    assert.equal(winner[0]!.executionId,raceStarted.executionId);
    await pool.query(
      `UPDATE jerry_task_execution_queue SET lease_expires_at=now()-interval '1 second'
        WHERE owner_id=$1 AND execution_id=$2`,[ownerId,raceStarted.executionId]);
    const reclaimed=await claimNextWorkspaceAuditTask(`worker-reclaim-${suffix}`);
    assert.equal(reclaimed?.executionId,raceStarted.executionId);
    assert.equal(reclaimed?.attemptCount,2);
    const snapshot=await readWorkspaceForClaimedTask(reclaimed!);
    const result=executeWorkspaceAudit(snapshot,reclaimed!.taskId,reclaimed!.executionId);
    result.commercialPipeline=await readOwnerGscCommercialPipelineSnapshot(ownerUid);
    const verification=verifyWorkspaceAudit(snapshot,result,reclaimed!.taskId,reclaimed!.executionId);
    assert.ok(verification);
    await completeClaimedWorkspaceAuditTask(reclaimed!,result,verification!);

    // A workspace mutation after the audit snapshot must invalidate completion at commit time.
    const changedStarted=await start(ids.changed,`exec-key-changed-${suffix}`);
    const changedClaim=await claimNextWorkspaceAuditTask(`worker-changed-${suffix}`);
    assert.equal(changedClaim?.executionId,changedStarted.executionId);
    const oldSnapshot=await readWorkspaceForClaimedTask(changedClaim!);
    const oldResult=executeWorkspaceAudit(oldSnapshot,changedClaim!.taskId,changedClaim!.executionId);
    oldResult.commercialPipeline=await readOwnerGscCommercialPipelineSnapshot(ownerUid);
    const oldVerification=verifyWorkspaceAudit(oldSnapshot,oldResult,changedClaim!.taskId,changedClaim!.executionId);
    assert.ok(oldVerification);
    await pool.query(
      `UPDATE workspaces SET state_json=jsonb_set(state_json,'{goals}',(state_json->'goals') || $2::jsonb),updated_at=now()
        WHERE user_id=$1`,
      [ownerId,JSON.stringify([{id:'goal-added-after-audit'}])],
    );
    await assert.rejects(
      completeClaimedWorkspaceAuditTask(changedClaim!,oldResult,oldVerification!),
      /WORKER_VERIFICATION_STALE_OR_FORGED/,
    );
    const notCompleted=await pool.query(
      `SELECT q.status,e.status AS execution_status FROM jerry_task_execution_queue q
         JOIN task_executions e ON e.user_id=q.owner_id AND e.execution_id=q.execution_id
        WHERE q.owner_id=$1 AND q.execution_id=$2`,
      [ownerId,changedStarted.executionId],
    );
    assert.deepEqual([notCompleted.rows[0]?.status,notCompleted.rows[0]?.execution_status],['claimed','running']);
    await failClaimedWorkspaceAuditTask(changedClaim!,new Error('workspace changed during verification test'),false);

    const commercialStarted=await start(ids.commercial,`exec-key-commercial-${suffix}`);
    const commercialClaim=await claimNextWorkspaceAuditTask(`worker-commercial-${suffix}`);
    assert.equal(commercialClaim?.executionId,commercialStarted.executionId);
    const commercialWorkspace=await readWorkspaceForClaimedTask(commercialClaim!);
    const commercialResult=executeWorkspaceAudit(commercialWorkspace,commercialClaim!.taskId,commercialClaim!.executionId);
    commercialResult.commercialPipeline=await readOwnerGscCommercialPipelineSnapshot(ownerUid);
    const commercialVerification=verifyWorkspaceAudit(commercialWorkspace,commercialResult,commercialClaim!.taskId,commercialClaim!.executionId);
    assert.ok(commercialVerification);
    await pool.query(
      "UPDATE jerry_gsc_prospects SET stage='qualified',updated_at=now() WHERE owner_uid=$1 AND prospect_id=$2",
      [ownerUid,`prospect-a-${suffix}`],
    );
    await assert.rejects(
      completeClaimedWorkspaceAuditTask(commercialClaim!,commercialResult,commercialVerification!),
      /WORKER_COMMERCIAL_EVIDENCE_STALE/,
    );
    await failClaimedWorkspaceAuditTask(commercialClaim!,new Error('GSC pipeline changed during verification test'),false);

    const staleStarted=await start(ids.stale,`exec-key-stale-${suffix}`);
    await pool.query(
      'UPDATE jerry_task_execution_queue SET stop_epoch=stop_epoch+1000 WHERE owner_id=$1 AND execution_id=$2',
      [ownerId,staleStarted.executionId]);
    assert.equal(await claimNextWorkspaceAuditTask(`worker-stop-${suffix}`),null);
    const stale=await pool.query(
      `SELECT q.status,e.status AS execution_status
         FROM jerry_task_execution_queue q JOIN task_executions e
           ON e.user_id=q.owner_id AND e.execution_id=q.execution_id
        WHERE q.owner_id=$1 AND q.execution_id=$2`,
      [ownerId,staleStarted.executionId],
    );
    assert.deepEqual([stale.rows[0]?.status,stale.rows[0]?.execution_status],['blocked','interrupted']);
    const staleEvents=await pool.query(
      'SELECT event_type FROM jerry_task_execution_queue_events WHERE owner_id=$1 AND execution_id=$2 ORDER BY event_id',
      [ownerId,staleStarted.executionId],
    );
    assert.deepEqual(staleEvents.rows.map(x=>x.event_type),['enqueued','blocked']);
  } finally {
    // Queue and audit events are append-only. The uniquely scoped fixture is retained only in disposable CI.
    // Shared test pool remains open for the following income-review integration test.

  }
});



test('sales follow-up worker persists and verifies an owner-review draft without contacting the prospect', {
  skip: !enabled ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `sales-draft-owner-${suffix}`;
  const email = `${suffix}@sales-draft.invalid`;
  const taskId = `sales-draft-task-${suffix}`;
  const prospectId = `sales-draft-prospect-${suffix}`;
  try {
    await pool.query('INSERT INTO users(uid,email) VALUES($1,$2)', [ownerUid, email]);
    await pool.query(
      `INSERT INTO jerry_gsc_prospects
        (owner_uid,prospect_id,source_type,source_reference,source_observed_at,evidence_summary,
         confidence_score,country_code,customer_segment,buyer_problem,stage,
         contact_permission_status,suppressed)
       VALUES($1,$2,'public_web',$3,now(),
         'The public source describes a manual enquiry and booking process.',
         80,'US','Small agencies','Manual client intake delays customer onboarding.',
         'researched','unknown',false)`,
      [ownerUid, prospectId, `https://example.invalid/sales-draft/${suffix}`],
    );
    await pool.query(
      'INSERT INTO workspaces(user_id,state_json) SELECT id,$2::jsonb FROM users WHERE uid=$1',
      [ownerUid, JSON.stringify({
        goals: [],
        approvals: [],
        tasks: [{
          id: taskId,
          goalId: 'sales-draft-goal',
          title: 'Prepare an owner-reviewed sales follow-up draft',
          description: 'Prepare a factual draft from retained prospect evidence; do not contact anyone.',
          category: 'operations',
          executionKind: 'sales_follow_up_draft',
          salesFollowUpProspectId: prospectId,
          salesFollowUpBusinessName: 'Northstar Bookkeeping',
          status: 'queued',
          idempotencyKey: `sales-draft-${suffix}`,
          attempts: 0,
          lastCheckpoint: 'created',
          requiresApproval: false,
          financialImpactUsd: 0,
          expectedRevenueUsd: 0,
          backgroundEligible: true,
          updatedAt: new Date().toISOString(),
        }],
      })],
    );
    const started = await startTaskExecution(ownerUid, email, taskId, `sales-draft-key-${suffix}`);
    assert.equal(started.status, 'running');
    assert.equal(await runNextSalesFollowUpDraftTask(`sales-draft-worker-${suffix}`), true);
    const completed = await pool.query(
      `SELECT q.status AS queue_status,q.execution_kind,
              q.result_json->>'draftId' AS result_draft_id,
              q.verification_json->>'status' AS verification_status,
              e.status AS execution_status,e.result_json AS execution_result
         FROM jerry_task_execution_queue q
         JOIN task_executions e ON e.user_id=q.owner_id AND e.execution_id=q.execution_id
        WHERE q.owner_id=(SELECT id FROM users WHERE uid=$1) AND q.execution_id=$2`,
      [ownerUid, started.executionId],
    );
    assert.deepEqual([
      completed.rows[0]?.queue_status,
      completed.rows[0]?.execution_kind,
      completed.rows[0]?.verification_status,
      completed.rows[0]?.execution_status,
    ], ['completed', 'sales_follow_up_draft', 'passed', 'completed']);
    assert.ok(completed.rows[0]?.result_draft_id);
    const executionResult = completed.rows[0]?.execution_result as {
      salesFollowUpDraft?: { sendAllowed?: boolean; contactAttempted?: boolean };
      projectedRevenueUsd?: number;
    };
    assert.equal(executionResult.salesFollowUpDraft?.sendAllowed, false);
    assert.equal(executionResult.salesFollowUpDraft?.contactAttempted, false);
    assert.equal(executionResult.projectedRevenueUsd, 0);
    const drafts = await pool.query(
      `SELECT review_status,permission_status FROM jerry_gsc_sales_follow_up_drafts
        WHERE owner_uid=$1 AND prospect_id=$2`,
      [ownerUid, prospectId],
    );
    assert.deepEqual([drafts.rows[0]?.review_status, drafts.rows[0]?.permission_status], ['pending', 'unknown']);
    const events = await pool.query(
      `SELECT event_type FROM jerry_gsc_sales_follow_up_draft_events
        WHERE owner_uid=$1 ORDER BY created_at,event_id`,
      [ownerUid],
    );
    assert.deepEqual(events.rows.map(row => row.event_type), ['created']);
    const workspace = await pool.query(
      'SELECT state_json FROM workspaces WHERE user_id=(SELECT id FROM users WHERE uid=$1)',
      [ownerUid],
    );
    const task = (workspace.rows[0]?.state_json as { tasks: Array<Record<string, unknown>> }).tasks
      .find(candidate => candidate.id === taskId);
    assert.equal(task?.status, 'completed');
    assert.equal(task?.projectedRevenueUsd, 0);
    assert.equal(JSON.parse(String(task?.deliverableOutput)).status, 'pending_owner_review');
  } finally {
    // createPool() returns the shared integration-test pool; keep it open for the following test.
  }
});

test('income opportunity review worker claims only zero-spend tasks and completes as pending owner review', {
  skip: !enabled ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `income-review-owner-${suffix}`;
  const email = `${suffix}@income-review.invalid`;
  const taskId = `income-review-task-${suffix}`;
  const sourceUrl = `https://example.org/income-review/${suffix}`;
  const capturedAt = new Date().toISOString();
  const digest = 'c'.repeat(64);
  try {
    await pool.query('INSERT INTO users(uid,email) VALUES($1,$2)', [ownerUid, email]);
    const opportunity = await upsertIncomeOpportunity({
      uid: ownerUid,
      channel: 'paid_research_and_evaluation',
      sourceUrl,
      operatorName: 'Example research provider',
      listingTitle: 'Remote evaluation opportunity',
    });
    const captureId = randomUUID();
    await pool.query(
      `INSERT INTO jerry_income_opportunity_source_captures
        (capture_id,owner_uid,opportunity_id,requested_url,final_url,content_sha256,captured_at,capture_json)
       VALUES($1,$2,$3,$4,$4,$5,$6,$7::jsonb)`,
      [captureId, ownerUid, opportunity.opportunityId, sourceUrl, digest, capturedAt,
       JSON.stringify({ sourceTrust: 'unknown', claimVerification: 'not_performed' })],
    );
    const qualification = {
      schemaVersion: 1,
      candidate: {
        title: 'Remote evaluation project',
        channel: 'paid_research_and_evaluation',
        sourceUrl,
        sourceTitle: 'Official opportunity listing',
        sourceTrust: 'unknown',
        discoveredAt: capturedAt,
        eligibleCountries: ['Worldwide'],
        evidence: ['The retained official listing describes a remote evaluation opportunity.'],
        payoutTermsKnown: false,
        applicationOrContactRequired: true,
      },
      sourceCapture: { captureId, contentSha256: digest, capturedAt, finalUrl: sourceUrl },
      applicantCountryEvidence: {
        countryCode: 'NG', source: 'owner_declared', ownerUid, declaredAt: capturedAt,
      },
      verification: { sourceTrust: 'unknown', claims: 'not_verified', status: 'pending_owner_review' },
    } satisfies PersistedIncomeOpportunityQualificationCandidate;
    await appendIncomeOpportunityQualificationCandidate({
      uid: ownerUid,
      opportunityId: opportunity.opportunityId,
      candidateIndex: 0,
      qualification,
    });
    await pool.query(
      'INSERT INTO workspaces(user_id,state_json) SELECT id,$2::jsonb FROM users WHERE uid=$1',
      [ownerUid, JSON.stringify({
        goals: [],
        approvals: [],
        tasks: [{
          id: taskId,
          goalId: 'income-review-goal',
          title: 'Review retained income opportunity evidence',
          description: 'Assess persisted evidence and prepare an owner-review summary only.',
          category: 'operations',
          executionKind: 'income_opportunity_review',
          incomeOpportunityId: opportunity.opportunityId,
          status: 'queued',
          idempotencyKey: `income-review-${suffix}`,
          attempts: 0,
          lastCheckpoint: 'created',
          requiresApproval: false,
          financialImpactUsd: 0,
          expectedRevenueUsd: 0,
          backgroundEligible: true,
          updatedAt: capturedAt,
        }],
      })],
    );
    const started = await startTaskExecution(ownerUid, email, taskId, `income-review-key-${suffix}`);
    assert.equal(started.status, 'running');
    assert.equal(await runNextIncomeOpportunityReviewTask(`income-review-worker-${suffix}`), true);
    const completed = await pool.query(
      `SELECT q.status AS queue_status,q.execution_kind,
              q.result_json->>'opportunityId' AS result_opportunity_id,
              q.verification_json->>'status' AS verification_status,
              e.status AS execution_status,e.result_json AS execution_result
         FROM jerry_task_execution_queue q
         JOIN task_executions e ON e.user_id=q.owner_id AND e.execution_id=q.execution_id
        WHERE q.owner_id=(SELECT id FROM users WHERE uid=$1) AND q.execution_id=$2`,
      [ownerUid, started.executionId],
    );
    assert.deepEqual([
      completed.rows[0]?.queue_status,
      completed.rows[0]?.execution_kind,
      completed.rows[0]?.result_opportunity_id,
      completed.rows[0]?.verification_status,
      completed.rows[0]?.execution_status,
    ], ['completed', 'income_opportunity_review', opportunity.opportunityId, 'passed', 'completed']);
    const workspace = await pool.query(
      'SELECT state_json FROM workspaces WHERE user_id=(SELECT id FROM users WHERE uid=$1)',
      [ownerUid],
    );
    const task = (workspace.rows[0]?.state_json as { tasks: Array<Record<string, unknown>> }).tasks
      .find(candidate => candidate.id === taskId);
    assert.equal(task?.status, 'completed');
    assert.equal(task?.projectedRevenueUsd, 0);
    assert.equal(JSON.parse(String(task?.deliverableOutput)).status, 'pending_owner_review');
    assert.equal(JSON.parse(String(task?.deliverableOutput)).opportunityId, opportunity.opportunityId);
  } finally {
    await pool.end();
  }
});
