import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIncomeOpportunityReviewTaskContext, executeWorkspaceAudit, verifyWorkspaceAudit } from './autonomousTaskWorkerStore.ts';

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


test('income opportunity review task context binds owner, task, execution and explicit opportunity identity', () => {
  const item = {
    ownerId: 17, ownerUid: 'owner-17', queueId: 'queue-1', executionId: 'execution-1',
    taskId: 'task-review-1', requestHash: 'a'.repeat(64), stopEpoch: 4,
    attemptCount: 1, maxAttempts: 3, leaseOwner: 'worker-1',
  };
  const workspace = {
    tasks: [{
      id: 'task-review-1', status: 'running', executionKind: 'income_opportunity_review',
      category: 'operations', backgroundEligible: true, requiresApproval: false,
      financialImpactUsd: 0, expectedRevenueUsd: 0, incomeOpportunityId: 'opportunity-17',
    }],
  };
  assert.deepEqual(buildIncomeOpportunityReviewTaskContext(item, workspace), {
    ownerUid: 'owner-17', taskId: 'task-review-1', executionId: 'execution-1',
    opportunityId: 'opportunity-17',
  });
});

test('income opportunity review task context rejects non-running, wrong-kind and unsafe tasks', () => {
  const item = {
    ownerId: 17, ownerUid: 'owner-17', queueId: 'queue-1', executionId: 'execution-1',
    taskId: 'task-review-1', requestHash: 'a'.repeat(64), stopEpoch: 4,
    attemptCount: 1, maxAttempts: 3, leaseOwner: 'worker-1',
  };
  const task = {
    id: 'task-review-1', status: 'running', executionKind: 'income_opportunity_review',
    category: 'operations', backgroundEligible: true, requiresApproval: false,
    financialImpactUsd: 0, expectedRevenueUsd: 0, incomeOpportunityId: 'opportunity-17',
  };
  assert.throws(() => buildIncomeOpportunityReviewTaskContext(item, { tasks: [{ ...task, status: 'queued' }] }), /TASK_NOT_RUNNING/);
  assert.throws(() => buildIncomeOpportunityReviewTaskContext(item, { tasks: [{ ...task, executionKind: 'workspace_audit' }] }), /TASK_POLICY_INVALID/);
  assert.throws(() => buildIncomeOpportunityReviewTaskContext(item, { tasks: [{ ...task, financialImpactUsd: 1 }] }), /TASK_POLICY_INVALID/);
  assert.throws(() => buildIncomeOpportunityReviewTaskContext(item, { tasks: [{ ...task, incomeOpportunityId: '  ' }] }), /income opportunity ID/);
});
