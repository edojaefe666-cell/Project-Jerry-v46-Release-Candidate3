export type SponsorFitStatus = 'blocked' | 'needs_verification' | 'qualified_for_owner_review';

export interface SponsorFitEvidence {
  /** True only after a human or trusted verification adapter checked the official programme page. */
  officialSourceVerified: boolean;
  officialSourceUrl: string;
  sourceCheckedAt?: string;
  applicantEligibility: 'confirmed_eligible' | 'confirmed_ineligible' | 'unknown';
  geography: 'united_states' | 'nigeria' | 'worldwide' | 'not_eligible' | 'unknown';
  stageEligibility: 'confirmed_eligible' | 'confirmed_ineligible' | 'unknown';
  strategicFit: 'strong' | 'moderate' | 'weak' | 'unknown';
  benefitRelevance: 'cash' | 'cloud_or_technical_credits' | 'pilot_or_distribution' | 'other_in_kind' | 'none' | 'unknown';
  deadline: 'open' | 'within_30_days' | 'within_90_days' | 'expired' | 'not_published' | 'unknown';
  upfrontFees: 'none_confirmed' | 'required' | 'unknown';
}

export interface SponsorFitAssessment {
  score: number;
  status: SponsorFitStatus;
  breakdown: Record<string, number>;
  blockers: string[];
  verificationNeeded: string[];
  rationale: string[];
}

/**
 * Conservative, deterministic ranking. Unverified/model-generated claims never
 * count as verified facts; callers must populate evidence from checked sources.
 */
export function scoreSponsorFit(input: SponsorFitEvidence, now = new Date()): SponsorFitAssessment {
  const breakdown = {
    applicantEligibility: input.applicantEligibility === 'confirmed_eligible' ? 25 : 0,
    geography: input.geography === 'united_states' || input.geography === 'nigeria' || input.geography === 'worldwide' ? 15 : 0,
    stageEligibility: input.stageEligibility === 'confirmed_eligible' ? 10 : 0,
    strategicFit: input.strategicFit === 'strong' ? 15 : input.strategicFit === 'moderate' ? 9 : 0,
    benefitRelevance: input.benefitRelevance === 'cash' ? 10 :
      input.benefitRelevance === 'cloud_or_technical_credits' || input.benefitRelevance === 'pilot_or_distribution' ? 9 :
      input.benefitRelevance === 'other_in_kind' ? 5 : 0,
    deadline: input.deadline === 'open' ? 10 : input.deadline === 'within_30_days' ? 9 :
      input.deadline === 'within_90_days' ? 7 : input.deadline === 'not_published' ? 2 : 0,
    feeSafety: input.upfrontFees === 'none_confirmed' ? 10 : 0,
    sourceQuality: input.officialSourceVerified && /^https:\/\//i.test(input.officialSourceUrl) ? 5 : 0,
  };
  const score = Object.values(breakdown).reduce((total, value) => total + value, 0);
  const blockers: string[] = [];
  const verificationNeeded: string[] = [];
  if (input.applicantEligibility === 'confirmed_ineligible') blockers.push('Applicant eligibility is confirmed ineligible.');
  else if (input.applicantEligibility === 'unknown') verificationNeeded.push('Confirm applicant eligibility from official programme terms.');
  if (input.geography === 'not_eligible') blockers.push('Jerry is outside the programme geography.');
  else if (input.geography === 'unknown') verificationNeeded.push('Confirm country eligibility and operating-location requirements.');
  if (input.stageEligibility === 'confirmed_ineligible') blockers.push('Project stage or revenue status is ineligible.');
  else if (input.stageEligibility === 'unknown') verificationNeeded.push('Confirm stage, revenue and entity requirements.');
  if (input.strategicFit === 'unknown') verificationNeeded.push('Assess sponsor objectives against Jerry’s demonstrated capabilities.');
  if (input.strategicFit === 'weak') blockers.push('The documented strategic fit is weak.');
  if (input.benefitRelevance === 'unknown') verificationNeeded.push('Verify the actual benefit package and obligations.');
  if (input.benefitRelevance === 'none') blockers.push('No relevant sponsor benefit is documented.');
  if (input.deadline === 'expired') blockers.push('The published application deadline has expired.');
  else if (input.deadline === 'unknown' || input.deadline === 'not_published') verificationNeeded.push('Confirm whether applications are currently open and any closing date.');
  if (input.upfrontFees === 'required') blockers.push('A required upfront fee conflicts with Jerry’s no-pay-to-apply policy.');
  else if (input.upfrontFees === 'unknown') verificationNeeded.push('Verify all application, participation and matching fees.');
  if (!input.officialSourceVerified || !/^https:\/\//i.test(input.officialSourceUrl)) {
    verificationNeeded.push('Independently verify the official HTTPS programme source.');
  }
  if (!input.sourceCheckedAt) verificationNeeded.push('Record when the official programme source was last checked.');
  if (input.sourceCheckedAt && !Number.isFinite(Date.parse(input.sourceCheckedAt))) {
    verificationNeeded.push('Replace the invalid source-check timestamp.');
  }
  if (input.sourceCheckedAt && Number.isFinite(Date.parse(input.sourceCheckedAt)) && Date.parse(input.sourceCheckedAt) > now.getTime()) {
    verificationNeeded.push('The source-check timestamp cannot be in the future.');
  }
  if (input.sourceCheckedAt && Number.isFinite(Date.parse(input.sourceCheckedAt)) && now.getTime() - Date.parse(input.sourceCheckedAt) > 30 * 24 * 60 * 60 * 1000) {
    verificationNeeded.push('Refresh official programme evidence; the source check is older than 30 days.');
  }
  if (score < 75 && verificationNeeded.length === 0) verificationNeeded.push('Evidence-backed score is below the 75-point owner-review threshold.');
  const status: SponsorFitStatus = blockers.length ? 'blocked' :
    verificationNeeded.length || score < 75 ? 'needs_verification' : 'qualified_for_owner_review';
  const rationale = [
    `Evidence-backed fit score: ${score}/100.`,
    'A high score is a prioritization aid, not an award probability or guarantee.',
    'Only independently verified programme facts contribute to eligibility, geography, stage, fee and source points.',
  ];
  return { score, status, breakdown, blockers, verificationNeeded: [...new Set(verificationNeeded)], rationale };
}
