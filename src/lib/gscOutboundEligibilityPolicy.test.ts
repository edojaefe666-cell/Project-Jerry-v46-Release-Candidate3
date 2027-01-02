import test from 'node:test';
import assert from 'node:assert/strict';
import { assessGscOutboundEligibility } from './gscOutboundEligibilityPolicy.ts';

const base = () => ({
  prospectId: 'prospect-1', offerId: 'offer-1',
  offerStatus: 'approved' as const, ownerApprovalRef: 'owner-offer-approval-1',
  ownerCommercialAuthorizationRef: 'owner-commercial-authorization-1',
  permission: 'public_business_contact' as const,
  permissionEvidenceRef: 'source-contact-page-1',
  suppressed: false, contactEmailPresent: true,
  sourceObservedAt: '2026-12-20T12:00:00.000Z',
  now: Date.parse('2026-12-21T12:00:00.000Z'),
});

test('eligible public business contact passes only the preflight; it does not send or spend', () => {
  const result = assessGscOutboundEligibility(base());
  assert.equal(result.eligible, true);
  assert.equal(result.requiresUnsubscribeMechanism, true);
  assert.equal(result.spendAuthorized, false);
  assert.equal(result.checkoutAuthorized, false);
});

test('opt-outs, suppression and unknown permission always fail closed', () => {
  assert.equal(assessGscOutboundEligibility({...base(), permission:'opted_out'}).eligible, false);
  assert.equal(assessGscOutboundEligibility({...base(), suppressed:true}).eligible, false);
  assert.equal(assessGscOutboundEligibility({...base(), permission:'unknown'}).eligible, false);
});

test('owner approval and owner commercial authorization are independently required', () => {
  assert.equal(assessGscOutboundEligibility({...base(), offerStatus:'draft'}).eligible, false);
  assert.equal(assessGscOutboundEligibility({...base(), ownerApprovalRef:null}).eligible, false);
  assert.equal(assessGscOutboundEligibility({...base(), ownerCommercialAuthorizationRef:null}).eligible, false);
});

test('contact permission evidence, address and fresh source are required', () => {
  assert.equal(assessGscOutboundEligibility({...base(), permissionEvidenceRef:null}).eligible, false);
  assert.equal(assessGscOutboundEligibility({...base(), contactEmailPresent:false}).eligible, false);
  assert.equal(assessGscOutboundEligibility({...base(), sourceObservedAt:'2026-10-01T00:00:00.000Z'}).eligible, false);
  assert.equal(assessGscOutboundEligibility({...base(), sourceObservedAt:'2026-12-22T00:00:00.000Z'}).eligible, false);
});

test('opt-in requires timestamped evidence and duplicate contact attempts are blocked', () => {
  assert.equal(assessGscOutboundEligibility({...base(), permission:'opted_in', permissionRecordedAt:null}).eligible, false);
  assert.equal(assessGscOutboundEligibility({...base(), permission:'opted_in', permissionRecordedAt:'2026-12-20T12:00:00.000Z'}).eligible, true);
  assert.equal(assessGscOutboundEligibility({...base(), permission:'opted_in', permissionRecordedAt:'2026-12-22T12:00:00.000Z'}).eligible, false);
  assert.equal(assessGscOutboundEligibility({...base(), priorContactForOffer:true}).eligible, false);
});
