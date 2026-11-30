/**
 * Conservative cross-source assertion reconciliation.
 *
 * This module compares only explicitly structured assertions whose source URL
 * and verbatim quotation are present in the retrieved-source manifest. It does
 * not infer metrics, units, periods, populations, or semantic entailment.
 * Opposing directions are surfaced as review candidates, never auto-resolved.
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
}

export type AssertionPairStatus = 'contradiction_candidate' | 'directionally_consistent' | 'not_comparable';

export interface AssertionPairReview {
  leftAssertionId: string;
  rightAssertionId: string;
  status: AssertionPairStatus;
  reason: string;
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

/**
 * Compare explicit model-proposed structured assertions against exact retrieved
 * quotes. Scope mismatch is not a contradiction: it is reported as incomparable.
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
      typeof assertion.unit === 'string' && normalizedKey(assertion.unit).length > 0 &&
      normalizedKey(assertion.unit).length <= 40 &&
      typeof assertion.period === 'string' && normalizedKey(assertion.period).length > 0 &&
      normalizedKey(assertion.period).length <= 120 &&
      typeof assertion.population === 'string' && normalizedKey(assertion.population).length > 0 &&
      normalizedKey(assertion.population).length <= 120;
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
      const sameScope = normalizedKey(left.metricKey) === normalizedKey(right.metricKey) &&
        normalizedKey(left.unit) === normalizedKey(right.unit) &&
        normalizedKey(left.period) === normalizedKey(right.period) &&
        normalizedKey(left.population) === normalizedKey(right.population);
      if (!sameScope) {
        comparisons.push({
          leftAssertionId: left.id, rightAssertionId: right.id, status: 'not_comparable',
          reason: 'Metric, unit, period, or population differs; these assertions must not be treated as a contradiction.',
        });
        continue;
      }
      const leftHost = publisherHost(left.sourceUrl), rightHost = publisherHost(right.sourceUrl);
      if (!leftHost || !rightHost || samePublisherFamily(leftHost, rightHost)) {
        comparisons.push({
          leftAssertionId: left.id, rightAssertionId: right.id, status: 'not_comparable',
          reason: 'The assertions do not come from distinct publisher host families.',
        });
        continue;
      }
      const opposing = (left.direction === 'increase' && right.direction === 'decrease') ||
        (left.direction === 'decrease' && right.direction === 'increase');
      comparisons.push(opposing ? {
        leftAssertionId: left.id, rightAssertionId: right.id, status: 'contradiction_candidate',
        reason: 'Opposing directions share the same declared metric, unit, period, and population; inspect both quotations and source context.',
      } : {
        leftAssertionId: left.id, rightAssertionId: right.id, status: 'directionally_consistent',
        reason: 'Directions are not explicitly opposed within the declared matching scope.',
      });
    }
  }
  const unresolvedCount = comparisons.filter(item =>
    item.status === 'contradiction_candidate' || item.status === 'not_comparable').length;
  return {
    acceptedAssertionIds: accepted.map(item => item.id),
    rejectedAssertionIds: [...new Set(rejectedAssertionIds)],
    comparisons,
    unresolvedCount,
    disclaimer: 'Structured assertion triage only. Model-supplied dimensions and directions are not independently proven by quotation presence; review full source context. No contradiction is automatically resolved and no probability or factual guarantee is produced.',
  };
}
