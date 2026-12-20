import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateWorkforceDispatchAdmission,
  type WorkforceDispatchAdmissionInput,
} from './workforceDispatchAdmission.ts';

const valid: WorkforceDispatchAdmissionInput = {
  taskOwnerId: 7,
  authenticatedOwnerId: 7,
  taskStatus: 'queued',
  agentOwnerId: 7,
  agentStatus: 'available',
  agentExecutionMode: 'execution',
  requiredCapabilityId: 'research.verify',
  verifiedCapabilityIds: ['research.verify'],
  approvalRequired: true,
  approvalConsumed: true,
  emergencyStopEngaged: false,
  admittedExecutionEpoch: 4,
  currentExecutionEpoch: 4,
  adapterVerified: true,
};

test('admits only when owner, task, agent, capability, approval, STOP epoch and adapter all pass', () => {
  assert.deepEqual(evaluateWorkforceDispatchAdmission(valid), {
    admitted: true,
    executionEpoch: 4,
  });
});

const denied: Array<[string, Partial<WorkforceDispatchAdmissionInput>, string]> = [
  ['cross-owner task', { taskOwnerId: 8 }, 'owner_mismatch'],
  ['cross-owner agent', { agentOwnerId: 8 }, 'owner_mismatch'],
  ['unapproved task state', { taskStatus: 'awaiting_approval' }, 'task_not_queued'],
  ['paused agent', { agentStatus: 'paused' }, 'agent_unavailable'],
  ['advisory-only agent', { agentExecutionMode: 'advisory' }, 'agent_not_executable'],
  ['missing verified capability', { verifiedCapabilityIds: [] }, 'capability_unverified'],
  ['unconsumed approval', { approvalConsumed: false }, 'approval_not_consumed'],
  ['emergency stop', { emergencyStopEngaged: true }, 'emergency_stop_engaged'],
  ['stale stop epoch', { currentExecutionEpoch: 5 }, 'execution_epoch_stale'],
  ['unverified adapter', { adapterVerified: false }, 'adapter_unverified'],
];

for (const [label, patch, code] of denied) {
  test(`denies dispatch for ${label}`, () => {
    assert.deepEqual(evaluateWorkforceDispatchAdmission({ ...valid, ...patch }), {
      admitted: false,
      code,
    });
  });
}

test('requires approval consumption only when the task is approval-gated', () => {
  const result = evaluateWorkforceDispatchAdmission({
    ...valid,
    approvalRequired: false,
    approvalConsumed: false,
  });
  assert.deepEqual(result, { admitted: true, executionEpoch: 4 });
});

test('rejects malformed owner and epoch identifiers', () => {
  assert.deepEqual(evaluateWorkforceDispatchAdmission({ ...valid, authenticatedOwnerId: Number.NaN }), {
    admitted: false, code: 'owner_mismatch',
  });
  assert.deepEqual(evaluateWorkforceDispatchAdmission({ ...valid, admittedExecutionEpoch: 0 }), {
    admitted: false, code: 'execution_epoch_stale',
  });
});
