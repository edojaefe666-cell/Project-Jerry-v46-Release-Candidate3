import test from 'node:test';
import assert from 'node:assert/strict';
import { assessSeoPublishingVaultRotationReconciliation } from './seoPublishingVaultRotationAudit.ts';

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
