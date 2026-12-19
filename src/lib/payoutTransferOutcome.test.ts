import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyFlutterwaveTransferStatus, classifyPayoutSubmissionFailure } from './payoutTransferOutcome.ts';

test('provider SUCCESSFUL is recorded as provider success, not paid ledger completion', () => {
  assert.equal(classifyFlutterwaveTransferStatus('SUCCESSFUL'), 'successful');
});
test('provider FAILED is separately classified for evidence-backed reservation release', () => {
  assert.equal(classifyFlutterwaveTransferStatus('FAILED'), 'failed');
});
test('NEW and PENDING remain submitted rather than being reported as paid', () => {
  assert.equal(classifyFlutterwaveTransferStatus('NEW'), 'submitted');
  assert.equal(classifyFlutterwaveTransferStatus('PENDING'), 'submitted');
});
test('unknown provider states require manual review', () => {
  assert.equal(classifyFlutterwaveTransferStatus('UNKNOWN'), 'review');
});

test('beneficiary preflight failures require review without pretending a transfer POST may have happened', () => {
  assert.equal(classifyPayoutSubmissionFailure({ submissionMayHaveStarted: false }), 'review');
});
test('a transfer POST failure remains ambiguous until provider reference reconciliation', () => {
  assert.equal(classifyPayoutSubmissionFailure({ submissionMayHaveStarted: true }), 'ambiguous');
});
