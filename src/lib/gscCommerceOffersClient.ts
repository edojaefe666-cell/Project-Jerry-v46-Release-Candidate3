import { apiJson } from './apiClient';

export type GscOfferStatus = 'draft' | 'pending_owner_approval' | 'approved' | 'paused';
export interface GscCommerceOffer {
  id: string;
  brand: 'personal' | 'company';
  offerType: 'digital_product' | 'software' | 'productized_service';
  salesModel: 'direct_digital' | 'affiliate' | 'reseller' | 'dropshipping';
  title: string;
  status: GscOfferStatus;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  eligibleCountries: string[];
  termsVersion: string;
  termsText?: string | null;
  sourceOpportunityId?: string | null;
  sourceCaptureId?: string | null;
  sourceSha256?: string | null;
  sourceCandidateIndex?: number | null;
  ownerApprovalRef?: string | null;
  approvedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}
export interface GscOfferEvent {
  id: string;
  type: 'created' | 'approved' | 'paused' | 'resumed';
  actorUid: string;
  approvalReference?: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}
export interface CreateGscOfferInput {
  brand: GscCommerceOffer['brand'];
  offerType: GscCommerceOffer['offerType'];
  salesModel: GscCommerceOffer['salesModel'];
  title: string;
  amountMinorUnits: string;
  currency: GscCommerceOffer['currency'];
  eligibleCountries: string[];
  termsVersion: string;
  termsText: string;
}

export interface IncomeOpportunityCommerceReviewItem {
  candidateIndex: number;
  qualification: {
    candidate: {
      title: string;
      channel: string;
      sourceUrl: string;
      sourceTitle: string;
      sourceTrust: 'unknown';
      evidence: string[];
      eligibleCountries: string[];
      estimatedGrossUsd?: number | null;
      estimatedDirectCostUsd?: number | null;
      estimatedHours?: number | null;
      payoutTermsKnown: false;
      applicationOrContactRequired: boolean;
    };
    sourceCapture: { captureId: string; contentSha256: string; capturedAt: string; finalUrl: string };
    applicantCountryEvidence: { countryCode: string; source: 'owner_declared'; ownerUid: string; declaredAt: string };
    verification: { sourceTrust: 'unknown'; claims: 'not_verified'; status: 'pending_owner_review' };
  };
  review: { reviewEventId: string; decision: 'confirmed_by_owner' | 'rejected_by_owner' | 'needs_more_evidence'; reviewedAt: string } | null;
}

export interface IncomeOpportunitySummary {
  opportunity_id: string;
  channel: string;
  canonical_url: string;
  operator_name: string;
  listing_title: string;
  updated_at: string;
}

export const listIncomeCommerceOpportunities = () =>
  apiJson<{ opportunities: IncomeOpportunitySummary[] }>('/api/gsc/income-opportunities');

export const listIncomeCommerceReviewCandidates = (opportunityId: string) =>
  apiJson<{ candidates: IncomeOpportunityCommerceReviewItem[] }>(
    `/api/gsc/income-opportunities/${encodeURIComponent(opportunityId)}/qualification-candidates`,
  );

export const recordIncomeCommerceOwnerReview = (
  opportunityId: string,
  input: { captureId: string; sourceSha256: string; candidateIndex: number; decision: 'confirmed_by_owner' | 'rejected_by_owner' | 'needs_more_evidence'; note?: string },
) => apiJson<{ reviewEventId: string; decision: string; automatedVerification: 'not_verified' }>(
  `/api/gsc/income-opportunities/${encodeURIComponent(opportunityId)}/owner-review`,
  { method: 'POST', body: JSON.stringify(input) },
);

export interface CreateIncomeOpportunityCommerceDraftInput {
  captureId: string;
  sourceSha256: string;
  candidateIndex: number;
  action: 'create_commerce_offer_draft';
  confirmDraftCreation: true;
  offerTitle: string;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  eligibleCountries: string[];
  termsVersion: string;
  termsText: string;
  brand: 'personal' | 'company';
  salesModel: 'direct_digital' | 'affiliate' | 'reseller' | 'dropshipping';
}

export const createIncomeOpportunityCommerceOfferDraft = (
  opportunityId: string,
  input: CreateIncomeOpportunityCommerceDraftInput,
) => apiJson<{
  offer: GscCommerceOffer;
  created: boolean;
  sourceTrust: 'unknown';
  sourceClaimsVerified: false;
  offerApproved: false;
  buyerContacted: false;
  orderCreated: false;
  checkoutStarted: false;
  paymentRequested: false;
  revenueRecognized: false;
}>(
  `/api/gsc/income-opportunities/${encodeURIComponent(opportunityId)}/commerce-offer-draft`,
  { method: 'POST', body: JSON.stringify(input) },
);

export const listGscCommerceOffers = () =>
  apiJson<{ offers: GscCommerceOffer[] }>('/api/gsc/commerce/offers');

export const createGscCommerceOffer = (offer: CreateGscOfferInput) =>
  apiJson<{ offer: Pick<GscCommerceOffer, 'id' | 'status' | 'title' | 'amountMinorUnits' | 'currency'> }>(
    '/api/gsc/commerce/offers',
    { method: 'POST', body: JSON.stringify(offer) },
  );

export const decideGscCommerceOffer = (
  offerId: string,
  action: 'approve' | 'pause' | 'resume',
) => apiJson<{ offerId: string; status: GscOfferStatus; approvalReference: string | null }>(
  `/api/gsc/commerce/offers/${encodeURIComponent(offerId)}/decision`,
  { method: 'POST', body: JSON.stringify({ action }) },
);

export const getGscCommerceOfferHistory = (offerId: string) =>
  apiJson<{ events: GscOfferEvent[] }>(
    `/api/gsc/commerce/offers/${encodeURIComponent(offerId)}/history`,
  );

export interface GscCheckoutReadiness {
  offers: Array<{ status: GscOfferStatus; total: number }>;
  countryEvidenceSources: {
    verifiedProviderProfile: boolean;
    verifiedBillingProfile: boolean;
  };
  countryEvidenceIngestionConfigured: boolean;
  customerCountryStillRequiredAtCheckout: true;
  checkoutEnabled: false;
  reason: string;
}

export const getGscCheckoutReadiness = () =>
  apiJson<GscCheckoutReadiness>('/api/gsc/commerce/checkout-readiness');
