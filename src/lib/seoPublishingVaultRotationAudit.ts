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
