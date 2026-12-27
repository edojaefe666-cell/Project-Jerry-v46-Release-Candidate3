import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIncomeOpportunityCommerceOfferDraft } from './incomeOpportunityCommerceBridge.ts';
import type { IncomeOpportunityCandidate } from './incomeOpportunityChannels.ts';

const ownerUid = 'owner-test';
const opportunityId = 'opportunity-1';
const captureId = 'capture-1';
const sourceSha256 = 'a'.repeat(64);
const reviewedAt = '2026-12-27T12:00:00.000Z';
const candidate: IncomeOpportunityCandidate = {
  title: 'Website maintenance service',
  channel: 'productized_service',
  sourceUrl: 'https://example.com/services',
  sourceTitle: 'Official services page',
  sourceTrust: 'official',
  discoveredAt: reviewedAt,
  eligibleCountries: ['NG'],
  upfrontFeeUsd: 0,
  estimatedGrossUsd: 500,
  estimatedDirectCostUsd: 50,
  estimatedHours: 5,
  evidence: ['Official service description retained.'],
  buyerOrProvider: 'Example Buyer',
  payoutTermsKnown: true,
  applicationOrContactRequired: true,
};
const review = {
  ownerUid, opportunityId, captureId, sourceSha256, candidateIndex: 0,
  decision: 'confirmed_by_owner' as const, reviewerUid: ownerUid, reviewedAt,
};
const authorization = {
  ownerUid, opportunityId, captureId, sourceSha256, candidateIndex: 0,
  action: 'create_commerce_offer_draft' as const,
  approvalRef: 'owner-approval:offer-draft-1', approvedByUid: ownerUid,
  approvedAt: reviewedAt, amountMinorUnits: '50000', currency: 'NGN' as const,
  eligibleCountries: ['NG'], termsVersion: 'v1',
  termsText: 'Deliver the agreed maintenance service within the stated service period.',
  brand: 'personal' as const, salesModel: 'direct_digital' as const, offerId: 'offer-1',
};
const base = {
  authenticatedOwnerUid: ownerUid, opportunityId, captureId, sourceSha256,
  candidateIndex: 0, candidate, review, authorization,
};

test('creates only a draft offer after source review and action-specific owner approval', () => {
  const result = buildIncomeOpportunityCommerceOfferDraft(base);
  assert.equal(result.offer.status, 'draft');
  assert.equal(result.offer.offerType, 'productized_service');
  assert.equal(result.offer.sourceOpportunityId, opportunityId);
  assert.deepEqual(result.sideEffects, {
    offerApproved: false, buyerContacted: false, orderCreated: false,
    checkoutStarted: false, paymentRequested: false, revenueRecognized: false,
  });
});

test('rejects source confirmation without separate offer-draft authorization', () => {
  assert.throws(() => buildIncomeOpportunityCommerceOfferDraft({
    ...base, authorization: { ...authorization, action: 'approve_offer' as never },
  }), /ACTION_SPECIFIC_OWNER_APPROVAL_REQUIRED/);
});

test('rejects review evidence from another owner or capture', () => {
  assert.throws(() => buildIncomeOpportunityCommerceOfferDraft({
    ...base, review: { ...review, captureId: 'different-capture' },
  }), /OWNER_SOURCE_REVIEW_REQUIRED/);
});

test('rejects non-commercial channels rather than inventing an offer mapping', () => {
  assert.throws(() => buildIncomeOpportunityCommerceOfferDraft({
    ...base, candidate: { ...candidate, channel: 'remote_employment' },
  }), /INCOME_CHANNEL_NOT_SUPPORTED_BY_COMMERCE_CATALOG/);
});

test('rejects unsupported or incomplete buyer terms and price', () => {
  assert.throws(() => buildIncomeOpportunityCommerceOfferDraft({
    ...base, authorization: { ...authorization, amountMinorUnits: '0' },
  }), /OFFER_PRICE_INVALID/);
  assert.throws(() => buildIncomeOpportunityCommerceOfferDraft({
    ...base, authorization: { ...authorization, termsText: 'short' },
  }), /BUYER_TERMS_REQUIRED/);
});

test('rejects mismatched owner authorization and invalid country allowlists', () => {
  assert.throws(() => buildIncomeOpportunityCommerceOfferDraft({
    ...base, authorization: { ...authorization, approvedByUid: 'someone-else' },
  }), /ACTION_SPECIFIC_OWNER_APPROVAL_REQUIRED/);
  assert.throws(() => buildIncomeOpportunityCommerceOfferDraft({
    ...base, authorization: { ...authorization, eligibleCountries: ['NG', 'NG'] },
  }), /OFFER_COUNTRY_ALLOWLIST_INVALID/);
});
