import type { IncomeOpportunityCandidate } from './incomeOpportunityChannels.ts';

/**
 * Source-bound hand-off into the existing GSC catalog. The source remains
 * explicitly unverified; this function only prepares an owner-authorized draft.
 */
export interface ConfirmedIncomeOpportunityReview {
  reviewEventId: string;
  ownerUid: string;
  opportunityId: string;
  captureId: string;
  sourceSha256: string;
  candidateIndex: number;
  decision: 'confirmed_by_owner';
  reviewerUid: string;
  reviewedAt: string;
}

export interface IncomeOpportunityOfferDraftAuthorization {
  ownerUid: string;
  opportunityId: string;
  captureId: string;
  sourceSha256: string;
  candidateIndex: number;
  action: 'create_commerce_offer_draft';
  approvalRef: string;
  approvedByUid: string;
  approvedAt: string;
  offerTitle: string;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  eligibleCountries: string[];
  termsVersion: string;
  termsText: string;
  brand: 'personal' | 'company';
  salesModel: 'direct_digital' | 'affiliate' | 'reseller' | 'dropshipping';
  offerId: string;
}

export interface IncomeOpportunityCommerceOfferDraft {
  id: string;
  brand: 'personal' | 'company';
  offerType: 'digital_product' | 'productized_service';
  salesModel: 'direct_digital' | 'affiliate' | 'reseller' | 'dropshipping';
  title: string;
  status: 'draft';
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  eligibleCountries: string[];
  termsVersion: string;
  termsText: string;
  sourceOpportunityId: string;
  sourceCaptureId: string;
  sourceSha256: string;
  sourceCandidateIndex: number;
  sourceTrust: 'unknown';
  sourceClaimsVerified: false;
  draftCreationApprovalRef: string;
  draftCreatedByUid: string;
  draftCreatedAt: string;
}

export interface IncomeOpportunityCommerceHandoff {
  ownerUid: string;
  opportunityId: string;
  candidateIndex: number;
  offer: IncomeOpportunityCommerceOfferDraft;
  sideEffects: {
    offerApproved: false;
    buyerContacted: false;
    orderCreated: false;
    checkoutStarted: false;
    paymentRequested: false;
    revenueRecognized: false;
  };
}

function required(value: unknown, label: string, max = 256): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max ||
      /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(label + '_INVALID');
  }
  return value.trim();
}

function validIso(value: string, label: string): string {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString() !== value) {
    throw new Error(label + '_INVALID');
  }
  return value;
}

/**
 * A confirmed claim review is not promoted into automated/source verification.
 * The owner separately authorizes the exact draft-creation action and supplies
 * the buyer-facing product/service details. No approval or payment is implied.
 */
export function buildIncomeOpportunityCommerceOfferDraft(input: {
  authenticatedOwnerUid: string;
  opportunityId: string;
  captureId: string;
  sourceSha256: string;
  candidateIndex: number;
  candidate: IncomeOpportunityCandidate;
  review: ConfirmedIncomeOpportunityReview;
  authorization: IncomeOpportunityOfferDraftAuthorization;
}): IncomeOpportunityCommerceHandoff {
  const ownerUid = required(input.authenticatedOwnerUid, 'OWNER_UID');
  const opportunityId = required(input.opportunityId, 'OPPORTUNITY_ID');
  const captureId = required(input.captureId, 'CAPTURE_ID');
  const sourceSha256 = required(input.sourceSha256, 'SOURCE_SHA256', 64);
  if (!/^[a-f0-9]{64}$/.test(sourceSha256)) throw new Error('SOURCE_SHA256_INVALID');
  if (!Number.isInteger(input.candidateIndex) || input.candidateIndex < 0 || input.candidateIndex >= 500) {
    throw new Error('CANDIDATE_INDEX_INVALID');
  }

  const review = input.review;
  if (review.decision !== 'confirmed_by_owner' ||
      review.ownerUid !== ownerUid || review.reviewerUid !== ownerUid ||
      review.opportunityId !== opportunityId || review.captureId !== captureId ||
      review.sourceSha256 !== sourceSha256 || review.candidateIndex !== input.candidateIndex) {
    throw new Error('OWNER_SOURCE_REVIEW_REQUIRED');
  }
  required(review.reviewEventId, 'REVIEW_EVENT_ID');
  validIso(review.reviewedAt, 'OWNER_REVIEWED_AT');

  const auth = input.authorization;
  if (auth.action !== 'create_commerce_offer_draft' ||
      auth.ownerUid !== ownerUid || auth.approvedByUid !== ownerUid ||
      auth.opportunityId !== opportunityId || auth.captureId !== captureId ||
      auth.sourceSha256 !== sourceSha256 || auth.candidateIndex !== input.candidateIndex) {
    throw new Error('ACTION_SPECIFIC_OWNER_APPROVAL_REQUIRED');
  }
  const approvalRef = required(auth.approvalRef, 'OWNER_APPROVAL_REF');
  const offerId = required(auth.offerId, 'OFFER_ID', 128);
  validIso(auth.approvedAt, 'OWNER_APPROVED_AT');

  const candidate = input.candidate;
  if (candidate.channel !== 'productized_service' &&
      candidate.channel !== 'digital_product_and_licensing') {
    throw new Error('INCOME_CHANNEL_NOT_SUPPORTED_BY_COMMERCE_CATALOG');
  }
  if (candidate.sourceTrust !== 'unknown' || candidate.payoutTermsKnown !== false ||
      !Array.isArray(candidate.evidence) || candidate.evidence.length < 1 ||
      candidate.evidence.length > 20) {
    throw new Error('SOURCE_EVIDENCE_STATE_INVALID');
  }
  if (candidate.channel === 'productized_service' && auth.salesModel !== 'direct_digital') {
    throw new Error('PRODUCTIZED_SERVICE_REQUIRES_DIRECT_SALES_MODEL');
  }
  if (!/^[1-9][0-9]*$/.test(auth.amountMinorUnits) ||
      !Number.isSafeInteger(Number(auth.amountMinorUnits))) {
    throw new Error('OFFER_PRICE_INVALID');
  }
  if (!Array.isArray(auth.eligibleCountries) || auth.eligibleCountries.length === 0 ||
      auth.eligibleCountries.length > 100 ||
      auth.eligibleCountries.some(country => !/^[A-Z]{2}$/.test(country)) ||
      new Set(auth.eligibleCountries).size !== auth.eligibleCountries.length) {
    throw new Error('OFFER_COUNTRY_ALLOWLIST_INVALID');
  }
  const termsVersion = required(auth.termsVersion, 'TERMS_VERSION', 80);
  const termsText = required(auth.termsText, 'TERMS_TEXT', 20000);
  if (termsText.length < 20) throw new Error('BUYER_TERMS_REQUIRED');
  if (auth.currency !== 'USD' && auth.currency !== 'NGN') throw new Error('OFFER_CURRENCY_INVALID');

  return {
    ownerUid,
    opportunityId,
    candidateIndex: input.candidateIndex,
    offer: {
      id: offerId,
      brand: auth.brand,
      offerType: candidate.channel === 'productized_service' ? 'productized_service' : 'digital_product',
      salesModel: auth.salesModel,
      title: required(auth.offerTitle, 'OFFER_TITLE', 200),
      status: 'draft',
      amountMinorUnits: auth.amountMinorUnits,
      currency: auth.currency,
      eligibleCountries: [...auth.eligibleCountries],
      termsVersion,
      termsText,
      sourceOpportunityId: opportunityId,
      sourceCaptureId: captureId,
      sourceSha256,
      sourceCandidateIndex: input.candidateIndex,
      sourceTrust: 'unknown',
      sourceClaimsVerified: false,
      draftCreationApprovalRef: approvalRef,
      draftCreatedByUid: ownerUid,
      draftCreatedAt: auth.approvedAt,
    },
    sideEffects: {
      offerApproved: false,
      buyerContacted: false,
      orderCreated: false,
      checkoutStarted: false,
      paymentRequested: false,
      revenueRecognized: false,
    },
  };
}
