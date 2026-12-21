/**
 * Channel-neutral opportunity intake contract.
 *
 * Search providers are adapters, not sources of truth: every candidate must
 * retain its original source URL and evidence before it can be ranked or
 * converted into an execution task. This module deliberately performs no
 * network requests and grants no permission to contact, submit, or spend.
 */
export const INCOME_OPPORTUNITY_CHANNELS = [
  'freelance_marketplace',
  'remote_employment',
  'contract_and_procurement',
  'open_source_bounty',
  'paid_research_and_evaluation',
  'affiliate_and_referral',
  'digital_product_and_licensing',
  'productized_service',
  'grant_and_accelerator',
  'sponsorship_and_pilot',
] as const;

export type IncomeOpportunityChannel = typeof INCOME_OPPORTUNITY_CHANNELS[number];
export type OpportunitySourceTrust = 'official' | 'marketplace' | 'aggregator' | 'unknown';
export type OpportunityReadiness = 'reject' | 'needs_verification' | 'ready_for_owner_review';

export interface IncomeOpportunityCandidate {
  title: string;
  channel: IncomeOpportunityChannel;
  sourceUrl: string;
  sourceTitle: string;
  sourceTrust: OpportunitySourceTrust;
  discoveredAt: string;
  deadlineAt?: string | null;
  eligibleCountries: string[];
  requiredCountries?: string[];
  upfrontFeeUsd?: number | null;
  estimatedGrossUsd?: number | null;
  estimatedDirectCostUsd?: number | null;
  estimatedHours?: number | null;
  evidence: string[];
  buyerOrProvider?: string;
  payoutTermsKnown: boolean;
  applicationOrContactRequired: boolean;
}

export interface IncomeOpportunityAssessment {
  candidate: IncomeOpportunityCandidate;
  canonicalSourceUrl: string;
  deduplicationKey: string;
  readiness: OpportunityReadiness;
  score: number;
  estimatedNetUsd: number | null;
  estimatedNetHourlyUsd: number | null;
  reasons: string[];
  verificationRequired: string[];
  executionBoundary: 'draft_only' | 'owner_authorization_required' | 'blocked';
}

const MAX_URL_LENGTH = 2048;
const TRACKING_PARAMETERS = new Set([
  'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'referrer',
]);

function canonicalizeHttpsUrl(value: string): string | null {
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (key.toLowerCase().startsWith('utm_') || TRACKING_PARAMETERS.has(key.toLowerCase())) {
        url.searchParams.delete(key);
      }
    }
    url.hostname = url.hostname.toLowerCase();
    url.pathname = url.pathname.replace(/\\/{2,}/g, '/').replace(/\\/$/, '') || '/';
    url.searchParams.sort();
    return url.toString();
  } catch {
    return null;
  }
}

function finiteNonNegative(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** Stable across repeated scans and tracking-query changes. */
export function buildOpportunityDeduplicationKey(
  channel: IncomeOpportunityChannel,
  title: string,
  sourceUrl: string,
): string {
  const canonicalUrl = canonicalizeHttpsUrl(sourceUrl);
  if (!canonicalUrl) throw new Error('Opportunity must have a valid HTTPS source URL.');
  const normalizedTitle = title.trim().toLowerCase().replace(/\\s+/g, ' ');
  if (!normalizedTitle) throw new Error('Opportunity title is required.');
  return [channel, normalizedTitle, canonicalUrl].join('|');
}

/**
 * Conservative triage for candidates from any channel.
 * Estimates are never treated as actual earnings. A zero-fee listing is not
 * proof of legitimacy; official-source and payout checks remain explicit.
 */
export function assessIncomeOpportunity(
  candidate: IncomeOpportunityCandidate,
  options: { applicantCountry: string; now?: Date },
): IncomeOpportunityAssessment {
  const reasons: string[] = [];
  const verificationRequired: string[] = [];
  const canonicalSourceUrl = canonicalizeHttpsUrl(candidate.sourceUrl);
  if (!canonicalSourceUrl) {
    return {
      candidate, canonicalSourceUrl: '', deduplicationKey: '',
      readiness: 'reject', score: 0, estimatedNetUsd: null, estimatedNetHourlyUsd: null,
      reasons: ['A valid HTTPS source URL without embedded credentials is required.'],
      verificationRequired: [], executionBoundary: 'blocked',
    };
  }
  if (!candidate.title.trim() || !candidate.sourceTitle.trim()) reasons.push('A title and source title are required.');
  if (!Number.isFinite(Date.parse(candidate.discoveredAt))) reasons.push('Discovery timestamp is invalid.');
  if (!Array.isArray(candidate.evidence) || candidate.evidence.length === 0) reasons.push('No retained source evidence was supplied.');
  if (candidate.upfrontFeeUsd != null && (!finiteNonNegative(candidate.upfrontFeeUsd) || candidate.upfrontFeeUsd > 0)) {
    reasons.push('Upfront fees are disallowed by the no-pay-to-apply policy.');
  }
  if (candidate.deadlineAt && (!Number.isFinite(Date.parse(candidate.deadlineAt)) ||
      Date.parse(candidate.deadlineAt) < (options.now ?? new Date()).getTime())) {
    reasons.push('Deadline is invalid or has passed.');
  }
  const country = options.applicantCountry.trim().toLowerCase();
  const allowed = candidate.eligibleCountries.map(value => value.trim().toLowerCase());
  if (!country || !allowed.length) verificationRequired.push('Verify applicant-country eligibility from the official terms.');
  else if (!allowed.includes('worldwide') && !allowed.includes(country)) reasons.push('Applicant country is not listed as eligible.');
  if (candidate.requiredCountries?.length && !candidate.requiredCountries.some(value => value.trim().toLowerCase() === country)) {
    reasons.push('The opportunity requires a country or location the applicant does not satisfy.');
  }
  if (candidate.sourceTrust !== 'official') verificationRequired.push('Verify the listing against the official buyer, employer, programme or provider source.');
  if (candidate.upfrontFeeUsd == null) verificationRequired.push('Verify that no application, onboarding, deposit or participation fee is required.');
  if (!candidate.payoutTermsKnown) verificationRequired.push('Verify payout method, thresholds, currency, fees and payment timing.');
  if (!candidate.buyerOrProvider?.trim()) verificationRequired.push('Identify and verify the actual buyer, employer or programme operator.');
  if (candidate.estimatedGrossUsd == null) verificationRequired.push('Establish a source-supported gross compensation or benefit estimate.');
  else if (!finiteNonNegative(candidate.estimatedGrossUsd)) reasons.push('Gross estimate must be a finite non-negative amount.');
  if (candidate.estimatedDirectCostUsd != null && !finiteNonNegative(candidate.estimatedDirectCostUsd)) {
    reasons.push('Direct costs must be a finite non-negative amount.');
  }
  if (candidate.estimatedHours != null && (!Number.isFinite(candidate.estimatedHours) || candidate.estimatedHours <= 0)) {
    reasons.push('Estimated hours must be greater than zero.');
  }

  const estimatedNetUsd = finiteNonNegative(candidate.estimatedGrossUsd) &&
    (candidate.estimatedDirectCostUsd == null || finiteNonNegative(candidate.estimatedDirectCostUsd))
    ? candidate.estimatedGrossUsd - (candidate.estimatedDirectCostUsd ?? 0)
    : null;
  const estimatedNetHourlyUsd = estimatedNetUsd != null && candidate.estimatedHours != null &&
    Number.isFinite(candidate.estimatedHours) && candidate.estimatedHours > 0
    ? estimatedNetUsd / candidate.estimatedHours : null;

  let score = 0;
  if (candidate.sourceTrust === 'official') score += 25;
  else if (candidate.sourceTrust === 'marketplace') score += 12;
  if (candidate.evidence.length > 0) score += 15;
  if (candidate.payoutTermsKnown) score += 15;
  if (allowed.includes('worldwide') || allowed.includes(country)) score += 15;
  if (estimatedNetUsd != null && estimatedNetUsd > 0) score += 15;
  if (candidate.deadlineAt && Date.parse(candidate.deadlineAt) >= (options.now ?? new Date()).getTime()) score += 5;
  if (candidate.upfrontFeeUsd === 0) score += 10;
  score = Math.min(100, score);

  if (reasons.length) {
    return {
      candidate, canonicalSourceUrl,
      deduplicationKey: buildOpportunityDeduplicationKey(candidate.channel, candidate.title, canonicalSourceUrl),
      readiness: 'reject', score, estimatedNetUsd, estimatedNetHourlyUsd,
      reasons, verificationRequired, executionBoundary: 'blocked',
    };
  }
  const readiness: OpportunityReadiness = verificationRequired.length
    ? 'needs_verification' : 'ready_for_owner_review';
  return {
    candidate, canonicalSourceUrl,
    deduplicationKey: buildOpportunityDeduplicationKey(candidate.channel, candidate.title, canonicalSourceUrl),
    readiness, score, estimatedNetUsd, estimatedNetHourlyUsd,
    reasons: ['Score is a triage aid, not a guarantee of earnings or legitimacy.'],
    verificationRequired,
    executionBoundary: candidate.applicationOrContactRequired
      ? 'owner_authorization_required' : 'draft_only',
  };
}

/** Deduplicates one scan without discarding the first occurrence or changing its evidence. */
export function deduplicateIncomeOpportunities<T extends {
  channel: IncomeOpportunityChannel;
  title: string;
  sourceUrl: string;
}>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter(item => {
    const key = buildOpportunityDeduplicationKey(item.channel, item.title, item.sourceUrl);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
