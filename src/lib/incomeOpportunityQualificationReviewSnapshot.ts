import type { IncomeOpportunityCandidate } from './incomeOpportunityChannels';
import type { PersistedIncomeOpportunityQualificationCandidate } from './incomeOpportunityQualificationCandidate';

/** Structural shape consumed by the deterministic review adapter across its draft dependency. */
export interface IncomeOpportunityQualificationReviewSnapshot {
  ownerUid: string;
  applicantCountry: string;
  capturedAt: string;
  candidates: IncomeOpportunityCandidate[];
}

/** Converts persisted owner-declared evidence into a review snapshot; never infers location. */
export function buildIncomeOpportunityReviewSnapshot(input: {
  authenticatedOwnerUid: string;
  qualifications: readonly PersistedIncomeOpportunityQualificationCandidate[];
}): IncomeOpportunityQualificationReviewSnapshot {
  const ownerUid=input.authenticatedOwnerUid.trim();
  if(!ownerUid||ownerUid.length>200) throw new Error('INCOME_REVIEW_OWNER_REQUIRED');
  if(input.qualifications.length===0||input.qualifications.length>500) throw new Error('INCOME_REVIEW_CANDIDATE_COUNT_INVALID');
  const first=input.qualifications[0], countryCode=first.applicantCountryEvidence.countryCode, capture=first.sourceCapture;
  for(const item of input.qualifications){
    if(item.applicantCountryEvidence.ownerUid!==ownerUid||item.applicantCountryEvidence.source!=='owner_declared') throw new Error('INCOME_REVIEW_COUNTRY_OWNER_MISMATCH');
    if(item.applicantCountryEvidence.countryCode!==countryCode) throw new Error('INCOME_REVIEW_COUNTRY_CONFLICT');
    if(item.sourceCapture.captureId!==capture.captureId||item.sourceCapture.contentSha256!==capture.contentSha256||
      item.sourceCapture.capturedAt!==capture.capturedAt||item.sourceCapture.finalUrl!==capture.finalUrl) throw new Error('INCOME_REVIEW_CAPTURE_MISMATCH');
  }
  return {ownerUid,applicantCountry:countryCode,capturedAt:capture.capturedAt,candidates:input.qualifications.map(x=>x.candidate)};
}
