import test from 'node:test';
import assert from 'node:assert/strict';
import { assessTrustedReceiptRecovery } from './taskExecutionRecoveryAssessment.ts';

test('settled provider receipt is never retryable',()=>{
  const result=assessTrustedReceiptRecovery('settled');
  assert.equal(result.disposition,'no_retry_provider_reports_settled');
  assert.equal(result.retryPermitted,false);
  assert.equal(result.dispatchPermitted,false);
  assert.equal(result.ledgerTransitionPermitted,false);
});

test('accepted provider receipt remains quarantined pending final evidence',()=>{
  assert.equal(assessTrustedReceiptRecovery('accepted').disposition,'wait_provider_reports_accepted');
});

test('rejected and not-found receipts require owner review, not automatic retry',()=>{
  for(const outcome of ['rejected','not_found'] as const) {
    const result=assessTrustedReceiptRecovery(outcome);
    assert.match(result.disposition,/owner_review/);
    assert.equal(result.retryPermitted,false);
    assert.equal(result.freshOwnerApprovalRequired,true);
  }
});

test('missing trusted receipt remains blocked',()=>{
  const result=assessTrustedReceiptRecovery(null);
  assert.equal(result.disposition,'blocked_no_trusted_receipt');
  assert.equal(result.retryPermitted,false);
  assert.equal(result.dispatchPermitted,false);
});

test('every receipt classification refuses to confirm independent outcome or mutate ledger',()=>{
  for(const outcome of ['settled','accepted','rejected','not_found',null] as const) {
    const result=assessTrustedReceiptRecovery(outcome);
    assert.equal(result.independentOutcomeConfirmed,false);
    assert.equal(result.ledgerTransitionPermitted,false);
    assert.equal(result.dispatchPermitted,false);
  }
});
