export type DispatchDenialCode =
  | 'owner_mismatch'
  | 'task_not_queued'
  | 'agent_unavailable'
  | 'agent_not_executable'
  | 'capability_unverified'
  | 'approval_not_consumed'
  | 'emergency_stop_engaged'
  | 'execution_epoch_stale'
  | 'adapter_unverified';

export interface WorkforceDispatchAdmissionInput {
  taskOwnerId: number;
  authenticatedOwnerId: number;
  taskStatus: string;
  agentOwnerId: number;
  agentStatus: string;
  agentExecutionMode: string;
  requiredCapabilityId: string;
  verifiedCapabilityIds: readonly string[];
  approvalRequired: boolean;
  approvalConsumed: boolean;
  emergencyStopEngaged: boolean;
  admittedExecutionEpoch: number;
  currentExecutionEpoch: number;
  adapterVerified: boolean;
}

export type WorkforceDispatchAdmission =
  | { admitted: true; executionEpoch: number }
  | { admitted: false; code: DispatchDenialCode };

/**
 * Pure fail-closed preflight for workforce dispatch.
 *
 * This function does not consume approvals, acquire the shared STOP lease,
 * persist attempts, or invoke an adapter. Callers must perform those actions
 * transactionally and revalidate the epoch at the actual dispatch boundary.
 */
export function evaluateWorkforceDispatchAdmission(
  input: WorkforceDispatchAdmissionInput,
): WorkforceDispatchAdmission {
  if (!Number.isSafeInteger(input.taskOwnerId) ||
      !Number.isSafeInteger(input.authenticatedOwnerId) ||
      input.taskOwnerId !== input.authenticatedOwnerId ||
      input.agentOwnerId !== input.authenticatedOwnerId) {
    return { admitted: false, code: 'owner_mismatch' };
  }
  if (input.taskStatus !== 'queued') {
    return { admitted: false, code: 'task_not_queued' };
  }
  if (input.agentStatus !== 'available') {
    return { admitted: false, code: 'agent_unavailable' };
  }
  if (input.agentExecutionMode !== 'execution') {
    return { admitted: false, code: 'agent_not_executable' };
  }
  if (!input.requiredCapabilityId.trim() ||
      !input.verifiedCapabilityIds.includes(input.requiredCapabilityId)) {
    return { admitted: false, code: 'capability_unverified' };
  }
  if (input.approvalRequired && !input.approvalConsumed) {
    return { admitted: false, code: 'approval_not_consumed' };
  }
  if (input.emergencyStopEngaged) {
    return { admitted: false, code: 'emergency_stop_engaged' };
  }
  if (!Number.isSafeInteger(input.admittedExecutionEpoch) ||
      input.admittedExecutionEpoch < 1 ||
      input.admittedExecutionEpoch !== input.currentExecutionEpoch) {
    return { admitted: false, code: 'execution_epoch_stale' };
  }
  if (!input.adapterVerified) {
    return { admitted: false, code: 'adapter_unverified' };
  }
  return { admitted: true, executionEpoch: input.admittedExecutionEpoch };
}
