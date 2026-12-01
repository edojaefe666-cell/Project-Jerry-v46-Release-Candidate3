export type GscCompetitorSalesModel = 'direct_digital' | 'affiliate' | 'reseller' | 'dropshipping';

export interface GscCompetitorOfferObservation {
  id: string;
  competitorName: string;
  offerName: string;
  countryCode: string;
  currency: string;
  priceMinor: number;
  salesModel: GscCompetitorSalesModel;
  sourceUrl: string;
  observedAt: string;
  availability: 'available' | 'unavailable' | 'unknown';
  /** Commission in basis points: 2500 = 25%. Only applicable when publicly stated. */
  commissionBasisPoints?: number;
  /** Supplier/affiliate payout threshold in minor currency units, if publicly stated. */
  payoutThresholdMinor?: number;
  /** Explicitly sourced country eligibility; empty means not established. */
  eligibleCountryCodes: readonly string[];
  /** Publicly documented terms, summarized without inferring missing terms. */
  termsSummary?: string;
}

export type GscCompetitorChangeKind =
  | 'price_increased'
  | 'price_decreased'
  | 'commission_changed'
  | 'availability_changed'
  | 'terms_changed'
  | 'eligibility_changed';

export interface GscCompetitorChange {
  key: string;
  kind: GscCompetitorChangeKind;
  before: string | number | readonly string[];
  after: string | number | readonly string[];
  observedAt: string;
  sourceUrl: string;
}

export interface GscCompetitorAssessment {
  observation: GscCompetitorOfferObservation;
  disposition: 'usable_with_caveat' | 'needs_review' | 'blocked';
  reasons: readonly string[];
}

const COUNTRY = /^[A-Z]{2}$/;
const CURRENCY = /^[A-Z]{3}$/;
const MODELS: readonly GscCompetitorSalesModel[] = [
  'direct_digital', 'affiliate', 'reseller', 'dropshipping'
];

function competitorKey(item: GscCompetitorOfferObservation): string {
  return [item.competitorName, item.offerName, item.countryCode, item.currency]
    .map(value => value.trim().toLocaleLowerCase('en-US')).join('|');
}

function safeSourceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Validate a public observation; this records evidence, not a verified commercial relationship. */
export function validateGscCompetitorObservation(
  item: GscCompetitorOfferObservation,
  now = Date.now()
): void {
  if (!item || !item.id?.trim() || !item.competitorName?.trim() || !item.offerName?.trim()) {
    throw new Error('Competitor, offer and observation IDs are required.');
  }
  if (!COUNTRY.test(item.countryCode) || !CURRENCY.test(item.currency) ||
      !MODELS.includes(item.salesModel)) {
    throw new Error('Country, currency or sales model is invalid.');
  }
  if (!Number.isSafeInteger(item.priceMinor) || item.priceMinor < 0 ||
      !['available', 'unavailable', 'unknown'].includes(item.availability)) {
    throw new Error('Price or availability is invalid.');
  }
  if (!safeSourceUrl(item.sourceUrl)) throw new Error('Competitor evidence must use a safe HTTPS source URL.');
  const observed = Date.parse(item.observedAt);
  if (!Number.isFinite(observed) || observed > now) throw new Error('Observation timestamp is invalid or in the future.');
  if (item.commissionBasisPoints !== undefined &&
      (!Number.isInteger(item.commissionBasisPoints) || item.commissionBasisPoints < 0 ||
       item.commissionBasisPoints > 10000)) {
    throw new Error('Commission must be between 0 and 10000 basis points.');
  }
  if (item.payoutThresholdMinor !== undefined &&
      (!Number.isSafeInteger(item.payoutThresholdMinor) || item.payoutThresholdMinor < 0)) {
    throw new Error('Payout threshold must be a non-negative integer minor-unit amount.');
  }
  if (!Array.isArray(item.eligibleCountryCodes) ||
      item.eligibleCountryCodes.some(code => !COUNTRY.test(code))) {
    throw new Error('Eligibility must contain uppercase two-letter country codes.');
  }
  if (item.termsSummary !== undefined &&
      (typeof item.termsSummary !== 'string' || item.termsSummary.length > 4000)) {
    throw new Error('Terms summary must be text of at most 4000 characters.');
  }
}

/** Conservative assessment: unestablished eligibility and incomplete terms always require review. */
export function assessGscCompetitorObservation(
  item: GscCompetitorOfferObservation,
  now = Date.now(),
  maxAgeHours = 24 * 14
): GscCompetitorAssessment {
  validateGscCompetitorObservation(item, now);
  if (!Number.isFinite(maxAgeHours) || maxAgeHours < 0) throw new Error('Freshness window is invalid.');
  const reasons: string[] = [];
  const ageHours = (now - Date.parse(item.observedAt)) / 3_600_000;
  let disposition: GscCompetitorAssessment['disposition'] = 'usable_with_caveat';
  if (ageHours > maxAgeHours) {
    disposition = 'needs_review';
    reasons.push('Public observation is older than the configured freshness window.');
  }
  if (item.eligibleCountryCodes.length === 0 || !item.eligibleCountryCodes.includes(item.countryCode)) {
    disposition = 'needs_review';
    reasons.push('Eligibility for this country has not been established by the observation.');
  }
  if (item.availability !== 'available') {
    disposition = item.availability === 'unavailable' ? 'blocked' : 'needs_review';
    reasons.push('Offer availability is not confirmed as available.');
  }
  if (item.salesModel !== 'direct_digital' && item.termsSummary?.trim() === undefined) {
    disposition = 'needs_review';
    reasons.push('Affiliate, reseller or supplier terms are not documented.');
  }
  if (reasons.length === 0) reasons.push('Recent public observation; independently verify terms before any decision.');
  return { observation: item, disposition, reasons };
}

/** Compare successive observations. A detected change is a research alert, never an execution trigger. */
export function detectGscCompetitorChanges(
  previous: readonly GscCompetitorOfferObservation[],
  current: readonly GscCompetitorOfferObservation[],
  now = Date.now()
): GscCompetitorChange[] {
  const prior = new Map<string, GscCompetitorOfferObservation>();
  for (const item of previous) {
    validateGscCompetitorObservation(item, now);
    prior.set(competitorKey(item), item);
  }
  const changes: GscCompetitorChange[] = [];
  for (const item of current) {
    validateGscCompetitorObservation(item, now);
    const key = competitorKey(item);
    const before = prior.get(key);
    if (!before) continue;
    const add = (kind: GscCompetitorChangeKind, oldValue: GscCompetitorChange['before'],
      newValue: GscCompetitorChange['after']) =>
      changes.push({ key, kind, before: oldValue, after: newValue,
        observedAt: item.observedAt, sourceUrl: item.sourceUrl });
    if (item.priceMinor !== before.priceMinor) {
      add(item.priceMinor > before.priceMinor ? 'price_increased' : 'price_decreased',
        before.priceMinor, item.priceMinor);
    }
    if (item.commissionBasisPoints !== before.commissionBasisPoints) {
      add('commission_changed', before.commissionBasisPoints ?? -1, item.commissionBasisPoints ?? -1);
    }
    if (item.availability !== before.availability) add('availability_changed', before.availability, item.availability);
    if ((item.termsSummary ?? '') !== (before.termsSummary ?? '')) {
      add('terms_changed', before.termsSummary ?? '', item.termsSummary ?? '');
    }
    const oldEligibility = [...before.eligibleCountryCodes].sort();
    const newEligibility = [...item.eligibleCountryCodes].sort();
    if (JSON.stringify(oldEligibility) !== JSON.stringify(newEligibility)) {
      add('eligibility_changed', oldEligibility, newEligibility);
    }
  }
  return changes;
}
