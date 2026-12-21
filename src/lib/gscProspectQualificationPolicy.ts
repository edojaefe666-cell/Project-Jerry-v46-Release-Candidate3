export type GscProspectEvidenceStatus = 'fresh' | 'stale' | 'future_dated' | 'invalid_date';
export type GscProspectQualificationDecision = 'qualify_candidate' | 'refresh_evidence' | 'manual_review' | 'already_advanced' | 'suppressed';

export interface GscProspectQualificationInput {
  id: string;
  stage: 'researched' | 'qualified' | 'engaged' | 'opportunity' | 'disqualified';
  sourceObservedAt: string;
  confidenceScore: number;
  customerSegment: string;
  buyerProblem: string;
  contactPermissionStatus: 'unknown' | 'opted_in' | 'opted_out' | 'public_business_contact';
  suppressed: boolean;
}

export interface GscProspectQualificationAssessment {
  prospectId: string;
  evidenceStatus: GscProspectEvidenceStatus;
  evidenceAgeMs: number | null;
  decision: GscProspectQualificationDecision;
  qualificationScore: number;
  contactActionAllowed: false;
  contactPermissionStatus: GscProspectQualificationInput['contactPermissionStatus'];
  reasons: string[];
}

/**
 * Deterministic, read-only prospect triage. It never sends outreach or mutates
 * prospect state. The score is an internal evidence-readiness heuristic, not
 * a prediction of purchase or a substitute for human review.
 */
export function assessGscProspectQualification(
  prospect: GscProspectQualificationInput,
  now = Date.now(),
  maxEvidenceAgeMs = 30 * 24 * 60 * 60 * 1000,
): GscProspectQualificationAssessment {
  if (!prospect || typeof prospect.id !== 'string' || !prospect.id.trim()) {
    throw new Error('A prospect ID is required.');
  }
  if (!Number.isFinite(now) || !Number.isFinite(maxEvidenceAgeMs) || maxEvidenceAgeMs < 0) {
    throw new Error('Assessment clock and evidence freshness window must be valid.');
  }
  if (!Number.isInteger(prospect.confidenceScore) || prospect.confidenceScore < 0 || prospect.confidenceScore > 100) {
    throw new Error('Evidence confidence must be an integer from 0 to 100.');
  }
  if (!prospect.customerSegment?.trim() || !prospect.buyerProblem?.trim()) {
    throw new Error('Customer segment and buyer problem evidence are required.');
  }

  const observed = Date.parse(prospect.sourceObservedAt);
  const evidenceAgeMs = Number.isFinite(observed) ? now - observed : null;
  const evidenceStatus: GscProspectEvidenceStatus = evidenceAgeMs === null
    ? 'invalid_date'
    : evidenceAgeMs < 0 ? 'future_dated'
    : evidenceAgeMs > maxEvidenceAgeMs ? 'stale' : 'fresh';

  const reasons: string[] = [];
  let decision: GscProspectQualificationDecision;
  let qualificationScore = prospect.confidenceScore;

  if (prospect.suppressed || prospect.contactPermissionStatus === 'opted_out') {
    decision = 'suppressed';
    reasons.push('Prospect is suppressed or opted out; no contact action is permitted.');
  } else if (prospect.stage !== 'researched') {
    decision = 'already_advanced';
    reasons.push('Prospect is no longer in the researched stage; assessment will not change its stage.');
  } else if (evidenceStatus !== 'fresh') {
    decision = 'refresh_evidence';
    reasons.push(evidenceStatus === 'stale' ? 'Source evidence is older than the freshness window.'
      : evidenceStatus === 'future_dated' ? 'Source observation timestamp is in the future.'
      : 'Source observation timestamp is invalid.');
    qualificationScore = Math.max(0, qualificationScore - 25);
  } else if (prospect.confidenceScore < 70) {
    decision = 'manual_review';
    reasons.push('Evidence confidence is below the 70-point internal review threshold.');
  } else {
    decision = 'qualify_candidate';
    reasons.push('Evidence is fresh and confidence meets the internal qualification threshold.');
  }

  if (prospect.contactPermissionStatus === 'unknown') {
    reasons.push('Contact permission is unknown; outreach remains blocked.');
  } else if (prospect.contactPermissionStatus === 'public_business_contact') {
    reasons.push('Public business contact classification recorded; this assessment still does not authorize outreach.');
  } else if (prospect.contactPermissionStatus === 'opted_in') {
    reasons.push('Opt-in evidence is recorded; this assessment still does not authorize outreach.');
  }
  return {
    prospectId: prospect.id,
    evidenceStatus,
    evidenceAgeMs,
    decision,
    qualificationScore,
    contactActionAllowed: false,
    contactPermissionStatus: prospect.contactPermissionStatus,
    reasons,
  };
}
