import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { startTaskExecution } from './users.ts';
import {
  claimNextWorkspaceAuditTask,
  completeClaimedWorkspaceAuditTask,
  completeClaimedBrainAnalysisTask,
  executeWorkspaceAudit,
  failClaimedWorkspaceAuditTask,
  getOwnerTaskExecutionStatus,
  readWorkspaceForClaimedTask,
  runNextWorkspaceAuditTask,
  readOwnerGscCommercialPipelineSnapshot,
  verifyWorkspaceAudit,
} from './autonomousTaskWorkerStore.ts';
import { executeBrainAnalysis, verifyBrainAnalysis } from '../lib/brainAnalysisExecutor.ts';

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
  const ids={success:`task-success-${suffix}`,retry:`task-retry-${suffix}`,race:`task-race-${suffix}`,stale:`task-stale-${suffix}`,changed:`task-changed-${suffix}`,commercial:`task-commercial-${suffix}`,brain:`task-brain-${suffix}`};
  try {
    const user=await pool.query('INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id',[ownerUid,email]);
    const ownerId=Number(user.rows[0].id);
    const state={
      goals:[{id:'goal-worker-test',title:'Worker test goal'}],
      approvals:[],
      tasks:[task(ids.success),task(ids.retry),task(ids.race),task(ids.stale),task(ids.changed),task(ids.commercial),{
        ...task(ids.brain),title:'Prepare a safe execution plan',description:'Create a structured plan for the next owner-authorized engineering milestone.',executionKind:'brain_analysis',
      }],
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

    const brainStarted=await start(ids.brain,`exec-key-brain-${suffix}`);
    const brainClaim=await claimNextWorkspaceAuditTask(`worker-brain-${suffix}`);
    assert.equal(brainClaim?.executionId,brainStarted.executionId);
    assert.equal(brainClaim?.executionKind,'brain_analysis');
    const brainWorkspace=await readWorkspaceForClaimedTask(brainClaim!);
    const brainTask=(brainWorkspace.tasks as Array<Record<string,unknown>>).find(item=>item.id===ids.brain)!;
    const brainTitle=String(brainTask.title);
    const brainResult=await executeBrainAnalysis({
      ownerUid,taskId:ids.brain,executionId:brainStarted.executionId,
      title:brainTitle,description:String(brainTask.description),
    },{
      generate:async()=>({
        text:`## Objective\n${brainTitle}\n\n## Recommended plan\nBreak the objective into small, reversible steps. Confirm required access and dependencies before work begins.\n\n## Dependencies and risks\nIdentify missing inputs, authorization gates, operational risks and rollback requirements before any action.\n\n## Acceptance criteria\nDefine observable outcomes, measurable checks and explicit evidence required for each criterion.\n\n## Verification plan\nRun independent checks, preserve their outputs, compare results with the acceptance criteria and report unresolved failures honestly.`,
        provider:'local',model:'integration-test',
      }),
    });
    const brainVerification=verifyBrainAnalysis(brainWorkspace,brainResult,ids.brain,brainStarted.executionId);
    assert.ok(brainVerification);
    await completeClaimedBrainAnalysisTask(brainClaim!,brainResult,brainVerification!);
    const brainStatus=await getOwnerTaskExecutionStatus(ownerUid,brainStarted.executionId);
    assert.equal(brainStatus?.queue_status,'completed');
    assert.equal(brainStatus?.execution_status,'completed');
  } finally {
    // Queue and audit events are append-only. The uniquely scoped fixture is retained only in disposable CI.
    await pool.end();
  }
});
