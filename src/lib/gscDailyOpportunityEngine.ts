import { GscEvidence, GscOpportunity, validateGscOpportunity } from './globalSalesCommand.ts';

export type GscComplianceState = 'verified' | 'review_required' | 'blocked';
export type GscOpportunityDisposition = 'qualified' | 'needs_review' | 'blocked';

export interface GscDailyCandidate {
  opportunity: GscOpportunity;
  customerSegment: string;
  countryCode: string;
  compliance: GscComplianceState;
  estimatedRevenueMinor: number;
  estimatedCostMinor: number;
  currency: string;
}

export interface GscRankedOpportunity {
  opportunity: GscOpportunity;
  customerSegment: string;
  countryCode: string;
  disposition: GscOpportunityDisposition;
  /** Feed qualification is never an authorization to execute or publish. */
  executionAuthorized: false;
  score: number;
  estimatedRevenueMinor: number;
  estimatedCostMinor: number;
  estimatedContributionMinor: number;
  currency: string;
  evidenceAgeHours: number;
  reasons: readonly string[];
  deduplicationKey: string;
}

export interface GscDailyFeed {
  generatedAt: string;
  qualified: readonly GscRankedOpportunity[];
  needsReview: readonly GscRankedOpportunity[];
  blocked: readonly GscRankedOpportunity[];
  duplicatesRemoved: number;
}

const ISO_COUNTRY = /^[A-Z]{2}$/;
const ISO_CURRENCY = /^[A-Z]{3}$/;
const MAX_EVIDENCE_AGE_HOURS = 24 * 30;

/** Stable semantic key for suppressing repeated offers in a daily feed. */
export function gscDeduplicationKey(candidate: GscDailyCandidate): string {
  const o = candidate.opportunity;
  return [
    o.title, o.market, o.offerType, o.salesModel, candidate.countryCode,
    candidate.customerSegment
  ].map(value => value.trim().toLocaleLowerCase('en-US').replace(/\s+/g, ' ')).join('|');
}

/**
 * Build a deterministic daily opportunity feed from already-retrieved candidates.
 * This function performs no network access, publishing, customer contact or spending.
 */
export function buildGscDailyOpportunityFeed(
  candidates: readonly GscDailyCandidate[],
  generatedAt = new Date().toISOString()
): GscDailyFeed {
  const now = Date.parse(generatedAt);
  if (!Number.isFinite(now)) throw new Error('Feed generation timestamp must be valid.');
  if (!Array.isArray(candidates)) throw new Error('Candidates must be an array.');

  const seen = new Set<string>();
  const ranked: GscRankedOpportunity[] = [];
  let duplicatesRemoved = 0;

  for (const candidate of candidates) {
    if (!candidate || !candidate.opportunity) throw new Error('Each candidate must include an opportunity.');
    validateGscOpportunity(candidate.opportunity);
    if (typeof candidate.customerSegment !== 'string' || !candidate.customerSegment.trim() ||
        typeof candidate.countryCode !== 'string' || !ISO_COUNTRY.test(candidate.countryCode)) {
      throw new Error('Customer segment and uppercase two-letter country code are required.');
    }
    if (!['verified', 'review_required', 'blocked'].includes(candidate.compliance)) {
      throw new Error('Compliance state must be verified, review_required or blocked.');
    }
    if (typeof candidate.currency !== 'string' || !ISO_CURRENCY.test(candidate.currency) ||
        !Number.isSafeInteger(candidate.estimatedRevenueMinor) || candidate.estimatedRevenueMinor < 0 ||
        !Number.isSafeInteger(candidate.estimatedCostMinor) || candidate.estimatedCostMinor < 0) {
      throw new Error('Economics require a valid currency and non-negative integer minor units.');
    }
    if (candidate.opportunity.currency && candidate.opportunity.currency !== candidate.currency) {
      throw new Error('Opportunity and candidate currencies must match.');
    }

    const key = gscDeduplicationKey(candidate);
    if (seen.has(key)) {
      duplicatesRemoved += 1;
      continue;
    }
    seen.add(key);

    const timestamps = candidate.opportunity.evidence.map((item: GscEvidence): number => Date.parse(item.observedAt));
    if (timestamps.some((timestamp: number) => timestamp > now)) {
      throw new Error('Evidence timestamps cannot be in the future.');
    }
    const newest = Math.max(...timestamps);
    const ageHours = Math.max(0, (now - newest) / 3_600_000);
    const averageConfidence = candidate.opportunity.evidence.reduce((sum: number, item: GscEvidence) => sum + item.confidence, 0) /
      candidate.opportunity.evidence.length;
    const contribution = candidate.estimatedRevenueMinor - candidate.estimatedCostMinor;
    const reasons: string[] = [];
    let disposition: GscOpportunityDisposition = 'qualified';

    if (candidate.compliance === 'blocked') {
      disposition = 'blocked';
      reasons.push('Country, product or channel compliance is blocked; do not promote or execute.');
    } else if (candidate.compliance === 'review_required') {
      disposition = 'needs_review';
      reasons.push('Country, product or channel compliance needs human review.');
    }
    if (ageHours > MAX_EVIDENCE_AGE_HOURS) {
      disposition = disposition === 'blocked' ? 'blocked' : 'needs_review';
      reasons.push('Evidence is older than the 30-day freshness window.');
    }
    if (contribution <= 0) {
      disposition = disposition === 'blocked' ? 'blocked' : 'needs_review';
      reasons.push('Estimated contribution is not positive; validate pricing and costs.');
    }
    if (candidate.opportunity.approvalStatus !== 'approved') {
      reasons.push('Offer is not owner-approved for execution.');
    }
    if (reasons.length === 0) reasons.push('Evidence is recent, economics are positive and compliance is marked verified.');

    const freshness = Math.max(0, 1 - ageHours / MAX_EVIDENCE_AGE_HOURS);
    const marginFactor = candidate.estimatedRevenueMinor > 0
      ? Math.max(0, Math.min(1, contribution / candidate.estimatedRevenueMinor))
      : 0;
    const score = Math.round(100 * freshness * averageConfidence * (0.5 + 0.5 * marginFactor));

    ranked.push({
      opportunity: candidate.opportunity,
      customerSegment: candidate.customerSegment,
      countryCode: candidate.countryCode,
      disposition,
      executionAuthorized: false,
      score,
      estimatedRevenueMinor: candidate.estimatedRevenueMinor,
      estimatedCostMinor: candidate.estimatedCostMinor,
      estimatedContributionMinor: contribution,
      currency: candidate.currency,
      evidenceAgeHours: Math.round(ageHours * 100) / 100,
      reasons,
      deduplicationKey: key
    });
  }

  const order = (a: GscRankedOpportunity, b: GscRankedOpportunity) =>
    b.score - a.score || a.opportunity.id.localeCompare(b.opportunity.id);
  return {
    generatedAt: new Date(now).toISOString(),
    qualified: ranked.filter(item => item.disposition === 'qualified').sort(order),
    needsReview: ranked.filter(item => item.disposition === 'needs_review').sort(order),
    blocked: ranked.filter(item => item.disposition === 'blocked').sort(order),
    duplicatesRemoved
  };
}
