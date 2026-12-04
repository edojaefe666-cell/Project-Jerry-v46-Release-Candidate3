import test from 'node:test';
import assert from 'node:assert/strict';
import { assessSeoPublishingVaultRotationReconciliation, assessSeoPublishingVaultRotationRetry } from './seoPublishingVaultRotationAudit.ts';

const valid = {
  expectedRecordCount: 3,
  processedCount: 3,
  verifiedCount: 3,
  totalRecordCount: 3,
  targetVersionRecordCount: 3,
};

test('accepts a complete vault only when every record is independently on target key', () => {
  assert.deepEqual(assessSeoPublishingVaultRotationReconciliation(valid), {
    complete: true, reasonCode: 'verified',
  });
});

test('rejects a changed vault record count', () => {
  assert.equal(assessSeoPublishingVaultRotationReconciliation({
    ...valid, totalRecordCount: 2,
  }).reasonCode, 'record_count_changed');
});

test('rejects incomplete processed or verified totals', () => {
  assert.equal(assessSeoPublishingVaultRotationReconciliation({
    ...valid, verifiedCount: 2,
  }).reasonCode, 'incomplete_processing');
});

test('rejects records remaining on another key version', () => {
  assert.equal(assessSeoPublishingVaultRotationReconciliation({
    ...valid, targetVersionRecordCount: 2,
  }).reasonCode, 'wrong_key_version');
});

test('rejects malformed and unsafe counts', () => {
  assert.equal(assessSeoPublishingVaultRotationReconciliation({
    ...valid, processedCount: -1,
  }).reasonCode, 'invalid_counts');
});


const retryBase = {
  status: 'running' as const,
  updatedAtMs: 1_000,
  nowMs: 200_000,
  targetKeyVersion: 4,
  availableKeyVersions: [2, 3, 4],
};

test('allows an interrupted rotation only with its original target key available', () => {
  assert.deepEqual(assessSeoPublishingVaultRotationRetry(retryBase), {
    eligible: true, reasonCode: 'eligible', targetKeyVersion: 4,
  });
});

test('does not silently substitute a newer active key during recovery', () => {
  assert.equal(assessSeoPublishingVaultRotationRetry({
    ...retryBase, targetKeyVersion: 4, availableKeyVersions: [2, 3, 5],
  }).reasonCode, 'target_key_unavailable');
});

test('does not authorize a retry before the interruption threshold', () => {
  assert.equal(assessSeoPublishingVaultRotationRetry({
    ...retryBase, nowMs: 100_000,
  }).reasonCode, 'not_interrupted');
});

test('never retries completed or failed rotations through the generic resume path', () => {
  assert.equal(assessSeoPublishingVaultRotationRetry({
    ...retryBase, status: 'completed',
  }).reasonCode, 'already_completed');
  assert.equal(assessSeoPublishingVaultRotationRetry({
    ...retryBase, status: 'failed',
  }).reasonCode, 'not_resumable');
});

test('rejects invalid retry metadata', () => {
  assert.equal(assessSeoPublishingVaultRotationRetry({
    ...retryBase, targetKeyVersion: -1,
  }).reasonCode, 'invalid_retry_metadata');
});


import { isSeoPublishingVaultRotationRecoveryConfirmation } from './seoPublishingVaultRotationAudit.ts';

test('accepts only the exact owner recovery confirmation and no extra fields', () => {
  assert.equal(isSeoPublishingVaultRotationRecoveryConfirmation({
    confirmation: 'AUTHORIZE_VAULT_ROTATION_RESUME',
  }), true);
  assert.equal(isSeoPublishingVaultRotationRecoveryConfirmation({
    confirmation: 'AUTHORIZE_VAULT_ROTATION_RESUME',
    targetKeyVersion: 9,
  }), false);
  assert.equal(isSeoPublishingVaultRotationRecoveryConfirmation({
    confirmation: 'authorize_vault_rotation_resume',
  }), false);
  assert.equal(isSeoPublishingVaultRotationRecoveryConfirmation(null), false);
  assert.equal(isSeoPublishingVaultRotationRecoveryConfirmation([]), false);
});


test('allows recovery at the exact idle boundary and rejects future-dated checkpoints', () => {
  assert.equal(assessSeoPublishingVaultRotationRetry({
    ...retryBase, updatedAtMs: 80_000, nowMs: 200_000,
  }).eligible, true);
  assert.equal(assessSeoPublishingVaultRotationRetry({
    ...retryBase, updatedAtMs: 200_001, nowMs: 200_000,
  }).reasonCode, 'not_interrupted');
});

test('rejects recovery when keyring metadata contains an invalid version', () => {
  assert.equal(assessSeoPublishingVaultRotationRetry({
    ...retryBase, availableKeyVersions: [2, 0, 4],
  }).reasonCode, 'invalid_retry_metadata');
});
