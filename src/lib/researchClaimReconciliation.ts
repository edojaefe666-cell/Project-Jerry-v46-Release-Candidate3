import { createHash } from 'node:crypto';

/**
 * Conservative cross-source assertion reconciliation.
 *
 * This module compares explicitly structured assertions whose source URL and
 * verbatim quotation are present in the retrieved-source manifest. It never
 * infers missing dimensions or silently converts unlike units.
 */
export interface ReconciliationSource {
  url: string;
  content: string;
}

export interface ResearchAssertion {
  id: string;
  sourceUrl: string;
  evidenceQuote: string;
  metricKey: string;
  direction: 'increase' | 'decrease' | 'unchanged' | 'level';
  unit: string;
  period: string;
  population: string;
  /** Optional reported value, expressed in the declared unit. */
  numericValue?: number;
}

export type AssertionPairStatus =
  | 'contradiction_candidate'
  | 'value_disagreement_candidate'
  | 'directionally_consistent'
  | 'not_comparable';

export interface AssertionPairReview {
  leftAssertionId: string;
  rightAssertionId: string;
  status: AssertionPairStatus;
  reason: string;
  /** Stable across regenerated model assertion IDs when source pair and declared scope remain unchanged. */
  identityFingerprint?: string;
}

export interface ResearchReconciliationResult {
  acceptedAssertionIds: string[];
  rejectedAssertionIds: string[];
  comparisons: AssertionPairReview[];
  unresolvedCount: number;
  disclaimer: string;
}

function normalizedKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Only unambiguous spelling aliases are collapsed; no dimensional conversion occurs. */
function canonicalUnit(value: string): string {
  const unit = normalizedKey(value).replace(/\s+/g, ' ');
  const aliases: Record<string, string> = {
    '%': 'percent',
    pct: 'percent',
    percentage: 'percent',
    percentages: 'percent',
    'percentage point': 'percentage point',
    'percentage points': 'percentage point',
    pp: 'percentage point',
    'usd': 'usd',
    'us dollar': 'usd',
    'us dollars': 'usd',
  };
  return aliases[unit] ?? unit;
}

function safeSourceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
  } catch {
    return false;
  }
}

function publisherHost(value: string): string | null {
  try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ''); }
  catch { return null; }
}

function samePublisherFamily(a: string, b: string): boolean {
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

function quoteContainsNumericValue(quote: string, value: number): boolean {
  // Deliberately conservative: only ordinary decimal tokens are recognized.
  const tokens = quote.match(/(?:^|[^a-z0-9.,-])(-?\d+(?:\.\d+)?)(?=$|[^a-z0-9.,-])/gi) ?? [];
  return tokens.some(token => Number(token.trim()) === value);
}

function quoteContainsUnit(quote: string, declaredUnit: string): boolean {
  const unit = canonicalUnit(declaredUnit);
  if (unit === 'percent') return /(?:%|\b(?:percent(?:age)?|pct)\b(?!\s+points?\b))/i.test(quote);
  if (unit === 'percentage point') return /(?:\bpercentage\s+points?\b|\bpp\b)/i.test(quote);
  if (unit === 'usd') return /(?:\$|\busd\b|\bus dollars?\b)/i.test(quote);
  const escaped = unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp('(?:^|[^a-z0-9])' + escaped + '(?:$|[^a-z0-9])', 'i').test(quote);
}
function materiallyDifferent(a: number, b: number): boolean {
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  return Math.abs(a - b) > scale * 1e-9;
}

/**
 * Scope mismatch is not a contradiction. Numeric differences are only surfaced
 * as candidates when metric, canonical unit, period and population all match.
 */
export function reconcileResearchAssertions(
  assertions: readonly ResearchAssertion[],
  sources: readonly ReconciliationSource[],
): ResearchReconciliationResult {
  if (!Array.isArray(assertions) || assertions.length < 1 || assertions.length > 100) {
    throw new Error('Reconciliation requires 1–100 assertions.');
  }
  if (!Array.isArray(sources) || sources.length < 1 || sources.length > 100) {
    throw new Error('Reconciliation requires 1–100 retrieved sources.');
  }
  const sourceByUrl = new Map<string, ReconciliationSource>();
  for (const source of sources) {
    if (!source || typeof source.url !== 'string' || !safeSourceUrl(source.url) ||
        typeof source.content !== 'string' || source.content.length > 100_000) continue;
    sourceByUrl.set(source.url, source);
  }

  const accepted: ResearchAssertion[] = [];
  const rejectedAssertionIds: string[] = [];
  const seenIds = new Set<string>();
  for (const assertion of assertions) {
    const valid = assertion && typeof assertion.id === 'string' && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(assertion.id) &&
      !seenIds.has(assertion.id) &&
      typeof assertion.sourceUrl === 'string' && safeSourceUrl(assertion.sourceUrl) &&
      typeof assertion.evidenceQuote === 'string' && assertion.evidenceQuote.trim().length >= 12 &&
      assertion.evidenceQuote.length <= 1_000 &&
      typeof assertion.metricKey === 'string' && normalizedKey(assertion.metricKey).length > 0 &&
      normalizedKey(assertion.metricKey).length <= 120 &&
      ['increase', 'decrease', 'unchanged', 'level'].includes(assertion.direction) &&
      typeof assertion.unit === 'string' && canonicalUnit(assertion.unit).length > 0 &&
      canonicalUnit(assertion.unit).length <= 40 &&
      typeof assertion.evidenceQuote === 'string' && quoteContainsUnit(assertion.evidenceQuote, assertion.unit) &&
      typeof assertion.period === 'string' && normalizedKey(assertion.period).length > 0 &&
      normalizedKey(assertion.period).length <= 120 &&
      typeof assertion.population === 'string' && normalizedKey(assertion.population).length > 0 &&
      normalizedKey(assertion.population).length <= 120 &&
      (assertion.numericValue === undefined ||
        (typeof assertion.numericValue === 'number' && Number.isFinite(assertion.numericValue) &&
          Math.abs(assertion.numericValue) <= 1e15 &&
          typeof assertion.evidenceQuote === 'string' &&
          quoteContainsNumericValue(assertion.evidenceQuote, assertion.numericValue)));
    const source = valid ? sourceByUrl.get(assertion.sourceUrl) : undefined;
    const quote = valid ? assertion.evidenceQuote.trim() : '';
    const quoteStart = source && quote ? source.content.indexOf(quote) : -1;
    if (!valid || !source || quoteStart < 0 || source.content.indexOf(quote, quoteStart + 1) !== -1) {
      if (assertion && typeof assertion.id === 'string' && assertion.id.length <= 80) rejectedAssertionIds.push(assertion.id);
      continue;
    }
    seenIds.add(assertion.id);
    accepted.push({ ...assertion, evidenceQuote: quote });
  }

  const comparisons: AssertionPairReview[] = [];
  for (let i = 0; i < accepted.length; i++) {
    for (let j = i + 1; j < accepted.length; j++) {
      const left = accepted[i], right = accepted[j];
      const sourcePair = [left.sourceUrl, right.sourceUrl].map(value => {
        const url = new URL(value);
        url.hash = '';
        return url.toString();
      }).sort();
      const identityFingerprint = createHash('sha256').update([
        normalizedKey(left.metricKey),
        canonicalUnit(left.unit),
        normalizedKey(left.period),
        normalizedKey(left.population),
        ...sourcePair,
      ].join('\n')).digest('hex');
      const sameScope = normalizedKey(left.metricKey) === normalizedKey(right.metricKey) &&
        canonicalUnit(left.unit) === canonicalUnit(right.unit) &&
        normalizedKey(left.period) === normalizedKey(right.period) &&
        normalizedKey(left.population) === normalizedKey(right.population);
      if (!sameScope) {
        comparisons.push({
          leftAssertionId: left.id, rightAssertionId: right.id, identityFingerprint, status: 'not_comparable',
          reason: 'Metric, canonical unit, period, or population differs; no conversion or scope equivalence is inferred.',
        });
        continue;
      }
      const leftHost = publisherHost(left.sourceUrl), rightHost = publisherHost(right.sourceUrl);
      if (!leftHost || !rightHost || samePublisherFamily(leftHost, rightHost)) {
        comparisons.push({
          leftAssertionId: left.id, rightAssertionId: right.id, identityFingerprint, status: 'not_comparable',
          reason: 'The assertions do not come from distinct publisher host families.',
        });
        continue;
      }
      const opposing = (left.direction === 'increase' && right.direction === 'decrease') ||
        (left.direction === 'decrease' && right.direction === 'increase');
      if (opposing) {
        comparisons.push({
          leftAssertionId: left.id, rightAssertionId: right.id, identityFingerprint, status: 'contradiction_candidate',
          reason: 'Opposing directions share the same declared metric, canonical unit, period, and population; inspect both quotations and source context.',
        });
      } else if (left.numericValue !== undefined && right.numericValue !== undefined &&
          materiallyDifferent(left.numericValue, right.numericValue)) {
        comparisons.push({
          leftAssertionId: left.id, rightAssertionId: right.id, identityFingerprint, status: 'value_disagreement_candidate',
          reason: 'Reported numeric values differ within the declared matching scope; definitions, methodology, rounding, and source context require human review.',
        });
      } else {
        comparisons.push({
          leftAssertionId: left.id, rightAssertionId: right.id, identityFingerprint, status: 'directionally_consistent',
          reason: 'Directions are not explicitly opposed and no material numeric disagreement was supplied within the declared matching scope.',
        });
      }
    }
  }
  const unresolvedCount = comparisons.filter(item =>
    item.status === 'contradiction_candidate' || item.status === 'value_disagreement_candidate' ||
    item.status === 'not_comparable').length;
  return {
    acceptedAssertionIds: accepted.map(item => item.id),
    rejectedAssertionIds: [...new Set(rejectedAssertionIds)],
    comparisons,
    unresolvedCount,
    disclaimer: 'Structured assertion triage only. Unit aliases are limited to unambiguous spelling variants; no dimensional conversion, semantic entailment, or source authenticity is proven. Model-supplied dimensions, directions, and numeric values are not independently proven by quotation presence. Review full source context, definitions, methodology, and reporting periods. No contradiction is automatically resolved and no probability or factual guarantee is produced.',
  };
}
