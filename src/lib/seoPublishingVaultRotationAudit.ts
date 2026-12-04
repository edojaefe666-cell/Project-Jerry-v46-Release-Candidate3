export interface SeoPublishingVaultRotationReconciliationInput {
  expectedRecordCount: number;
  processedCount: number;
  verifiedCount: number;
  totalRecordCount: number;
  targetVersionRecordCount: number;
}

export interface SeoPublishingVaultRotationReconciliation {
  complete: boolean;
  reasonCode: 'verified' | 'invalid_counts' | 'record_count_changed' | 'incomplete_processing' | 'wrong_key_version';
}

/**
 * A rotation is complete only when the independently counted owner vault
 * matches the baseline and every record is on the requested target version.
 */
export function assessSeoPublishingVaultRotationReconciliation(
  input: SeoPublishingVaultRotationReconciliationInput,
): SeoPublishingVaultRotationReconciliation {
  const counts = Object.values(input);
  if (counts.some(value => !Number.isSafeInteger(value) || value < 0) ||
      input.verifiedCount > input.processedCount) {
    return { complete: false, reasonCode: 'invalid_counts' };
  }
  if (input.totalRecordCount !== input.expectedRecordCount) {
    return { complete: false, reasonCode: 'record_count_changed' };
  }
  if (input.processedCount !== input.expectedRecordCount ||
      input.verifiedCount !== input.expectedRecordCount) {
    return { complete: false, reasonCode: 'incomplete_processing' };
  }
  if (input.targetVersionRecordCount !== input.totalRecordCount) {
    return { complete: false, reasonCode: 'wrong_key_version' };
  }
  return { complete: true, reasonCode: 'verified' };
}


export interface SeoPublishingVaultRotationRetryInput {
  status: 'running' | 'completed' | 'failed';
  updatedAtMs: number;
  nowMs: number;
  targetKeyVersion: number;
  availableKeyVersions: number[];
  minimumIdleMs?: number;
}

export interface SeoPublishingVaultRotationRetryAssessment {
  eligible: boolean;
  reasonCode: 'eligible' | 'already_completed' | 'not_resumable' | 'not_interrupted' | 'target_key_unavailable' | 'invalid_retry_metadata';
  targetKeyVersion: number | null;
}

/**
 * Recovery never selects or changes a key version. A running rotation is
 * considered interrupted only after the idle threshold; the exact persisted
 * target key must still be available before a retry can be authorized.
 */
export function assessSeoPublishingVaultRotationRetry(
  input: SeoPublishingVaultRotationRetryInput,
): SeoPublishingVaultRotationRetryAssessment {
  const threshold = input.minimumIdleMs ?? 120_000;
  if (!Number.isSafeInteger(input.updatedAtMs) || !Number.isSafeInteger(input.nowMs) ||
      !Number.isSafeInteger(input.targetKeyVersion) || input.targetKeyVersion < 1 ||
      !Number.isSafeInteger(threshold) || threshold < 1 ||
      !Array.isArray(input.availableKeyVersions) ||
      input.availableKeyVersions.some(version => !Number.isSafeInteger(version) || version < 1)) {
    return { eligible: false, reasonCode: 'invalid_retry_metadata', targetKeyVersion: null };
  }
  if (input.status === 'completed') {
    return { eligible: false, reasonCode: 'already_completed', targetKeyVersion: input.targetKeyVersion };
  }
  if (input.status !== 'running') {
    return { eligible: false, reasonCode: 'not_resumable', targetKeyVersion: input.targetKeyVersion };
  }
  if (input.nowMs < input.updatedAtMs || input.nowMs - input.updatedAtMs < threshold) {
    return { eligible: false, reasonCode: 'not_interrupted', targetKeyVersion: input.targetKeyVersion };
  }
  if (!input.availableKeyVersions.includes(input.targetKeyVersion)) {
    return { eligible: false, reasonCode: 'target_key_unavailable', targetKeyVersion: input.targetKeyVersion };
  }
  return { eligible: true, reasonCode: 'eligible', targetKeyVersion: input.targetKeyVersion };
}


/**
 * Recovery requests accept exactly one explicit confirmation field. Keeping
 * this check pure makes the allowlist independently regression-testable.
 */
export function isSeoPublishingVaultRotationRecoveryConfirmation(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const body = value as Record<string, unknown>;
  return Object.keys(body).length === 1 &&
    body.confirmation === 'AUTHORIZE_VAULT_ROTATION_RESUME';
}
