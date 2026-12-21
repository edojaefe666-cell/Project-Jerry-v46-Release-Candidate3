import { apiJson } from './apiClient';

export interface SponsorshipProposalVersion {
  proposal_version: number;
  proposal_text: string;
  proposal_sha256: string;
  source_checked_at: string;
  fit_score: number | null;
  evidence_json: Record<string, unknown>;
  created_at: string;
}
export interface SponsorshipReviewEvent {
  event_id: string;
  event_type: string;
  actor_uid: string;
  proposal_version: number | null;
  evidence_reference: string | null;
  details_json: Record<string, unknown>;
  created_at: string;
}
export interface CreateSponsorshipProposalInput {
  proposalText: string;
  sourceCheckedAt: string;
  fitScore?: number | null;
  evidence?: Record<string, unknown>;
}
export type SponsorshipReviewDecision =
  | 'eligibility_reviewed' | 'owner_approved' | 'owner_rejected';

const base = (opportunityId: string) =>
  `/api/gsc/sponsorship/opportunities/${encodeURIComponent(opportunityId)}`;

export const listSponsorshipProposalVersions = (opportunityId: string) =>
  apiJson<{ versions: SponsorshipProposalVersion[]; submissionAuthorized: false }>(
    `${base(opportunityId)}/proposals`,
  );

export const listSponsorshipReviewHistory = (opportunityId: string) =>
  apiJson<{ events: SponsorshipReviewEvent[]; submissionAuthorized: false }>(
    `${base(opportunityId)}/history`,
  );

export const createSponsorshipProposalVersion = (
  opportunityId: string,
  input: CreateSponsorshipProposalInput,
) => apiJson<{
  version: number;
  sha256: string;
  savedForOwnerReview: true;
  submissionAuthorized: false;
}>(
  `${base(opportunityId)}/proposals`,
  { method: 'POST', body: JSON.stringify(input) },
);

export const appendSponsorshipReviewEvent = (
  opportunityId: string,
  event: {
    eventType: SponsorshipReviewDecision;
    proposalVersion?: number | null;
    evidenceReference?: string | null;
    details?: Record<string, unknown>;
  },
) => apiJson<{ eventId: string; recorded: true; submissionAuthorized: false }>(
  `${base(opportunityId)}/review-events`,
  { method: 'POST', body: JSON.stringify(event) },
);

export interface SponsorshipOpportunity {
  id: string;
  sponsor_name: string;
  program_name: string;
  source_url: string;
  geography: string | null;
  deadline_at: string | null;
  eligibility_status: 'unknown' | 'eligible' | 'ineligible' | 'needs_review';
  status: string;
  amount_minor_units: string | null;
  currency: string | null;
  created_at: string;
}

export interface SponsorshipOfficialSourceEvidence {
  status: 'domain_allowlisted_and_programme_text_matched' | 'domain_allowlisted_content_needs_review';
  requestedUrl: string;
  finalUrl: string;
  hostname: string;
  sponsorNameMatch: boolean;
  programmeNameMatch: boolean;
  pageTitle: string | null;
  contentType: string;
  fetchedAt: string;
  contentSha256: string;
  redirects: number;
  trustBoundary: 'owner_configured_domain_allowlist_and_tls_page_capture';
  claimVerification: 'not_performed';
  eligibilityVerified: false;
  feesVerified: false;
  awardVerified: false;
}
export const verifySponsorshipOfficialSource = (opportunityId: string) =>
  apiJson<{
    evidence: SponsorshipOfficialSourceEvidence;
    eventId: string;
    persisted: true;
    eligibilityVerified: false;
    submissionAuthorized: false;
  }>(`${base(opportunityId)}/verify-source`, { method: 'POST', body: JSON.stringify({}) });

export const listSponsorshipOpportunities = () =>
  apiJson<{ opportunities: SponsorshipOpportunity[]; submissionsEnabled: false }>(
    '/api/gsc/sponsorship/opportunities',
  );

export interface CreateSponsorshipOpportunityInput {
  sponsorName: string;
  programName: string;
  sourceUrl: string;
  geography?: string;
  deadlineAt?: string;
}
export const createSponsorshipOpportunity = (input: CreateSponsorshipOpportunityInput) =>
  apiJson<{ id: string; eligibilityStatus: 'unknown'; status: 'discovered'; applicationSubmitted: false }>(
    '/api/gsc/sponsorship/opportunities',
    { method: 'POST', body: JSON.stringify(input) },
  );

export type SponsorshipClaimDecision = 'confirmed_by_owner' | 'rejected_by_owner' | 'needs_more_evidence';
export const recordSponsorshipClaimReview = (
  opportunityId: string,
  input: {
    sourceEventId: string;
    sourceContentSha256: string;
    candidateIndex: number;
    decision: SponsorshipClaimDecision;
    note?: string;
  },
) => apiJson<{
  eventId: string;
  review: {
    sourceEventId: string;
    sourceContentSha256: string;
    candidateIndex: number;
    category: string;
    excerptSha256: string;
    decision: SponsorshipClaimDecision;
    ownerReviewedAt: string;
    automatedVerification: 'not_verified';
  };
  recorded: true;
  submissionAuthorized: false;
}>(`${base(opportunityId)}/claim-reviews`, {
  method: 'POST', body: JSON.stringify(input),
});
