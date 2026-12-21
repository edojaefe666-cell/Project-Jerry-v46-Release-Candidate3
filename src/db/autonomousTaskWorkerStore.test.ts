import test from 'node:test';
import assert from 'node:assert/strict';
import { executeWorkspaceAudit, verifyWorkspaceAudit } from './autonomousTaskWorkerStore.ts';

const snapshot={
  goals:[{id:'goal-1'}],
  approvals:[{id:'approval-1',decision:'pending'}],
  tasks:[
    {id:'task-1',status:'running'},
    {id:'task-2',status:'completed',deliverableOutput:'verified output'},
    {id:'task-3',status:'awaiting_approval'},
  ],
};

test('workspace audit executor performs deterministic read-only work and independent verifier passes',()=>{
  const result=executeWorkspaceAudit(snapshot,'task-1','execution-1');
  assert.deepEqual(result.taskCounts,{total:3,queued:0,running:1,interrupted:0,awaitingApproval:1,completed:1});
  assert.equal(result.goalCount,1);
  assert.equal(result.pendingApprovalCount,1);
  assert.ok(result.findingCodes.includes('running_task_requires_execution_or_recovery'));
  const verified=verifyWorkspaceAudit(snapshot,result,'task-1','execution-1');
  assert.equal(verified?.status,'passed');
  assert.equal(verified?.verifierId,'workspace-audit-verifier-v1');
  assert.equal(verified?.criteriaResults.length,5);
});

test('independent verifier rejects changed workspace evidence, mismatched execution and missing task',()=>{
  const result=executeWorkspaceAudit(snapshot,'task-1','execution-1');
  const changed={...snapshot,tasks:[...snapshot.tasks,{id:'task-4',status:'queued'}]};
  assert.equal(verifyWorkspaceAudit(changed,result,'task-1','execution-1'),null);
  assert.equal(verifyWorkspaceAudit(snapshot,result,'task-1','execution-2'),null);
  assert.equal(verifyWorkspaceAudit(snapshot,result,'missing-task','execution-1'),null);
});

test('executor refuses a missing or non-running exact task',()=>{
  assert.throws(()=>executeWorkspaceAudit(snapshot,'missing-task','execution-1'),/TASK_NOT_RUNNING/);
  assert.throws(()=>executeWorkspaceAudit({...snapshot,tasks:[{id:'task-1',status:'queued'}]},'task-1','execution-1'),/TASK_NOT_RUNNING/);
});
