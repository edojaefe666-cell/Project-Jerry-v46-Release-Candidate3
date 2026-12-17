import type { ResearchPublisherIdentity } from './researchPublisherRegistry.ts';
export type EvidenceAssessment = 'corroborated' | 'conflicted' | 'insufficient';

export interface ClaimEvidence {
  sourceUrl: string;
  publishedAt: string | null;
  supportsClaim: boolean;
  contradictsClaim: boolean;
  relevance: number;
  /** SHA-256 of normalized retrieved content; identical copies are not independent publishers. */
  contentFingerprint?: string;
  /** Must be resolved from the server-owned publisher registry, never model-supplied. */
  publisherIdentity?: ResearchPublisherIdentity;
}

export interface FactVerificationInput {
  claim: string;
  evidence: readonly ClaimEvidence[];
  asOf?: Date;
  maxAgeDays?: number;
}

export interface ResearchContextEvidence {
  sourceUrl: string;
  evidenceQuote: string;
  contextBefore: string;
  contextAfter: string;
  /** Nearby language cues for human review; these are not semantic verdicts. */
  contextFlags: Array<'nearby_negation' | 'qualification' | 'uncertainty' | 'exception_or_contrast'>;
}

export interface FactVerificationResult {
  /** Cross-source triage metadata; candidates remain unresolved pending human review. */
  reconciliation?: {
    acceptedAssertionIds: string[];
    rejectedAssertionIds: string[];
    comparisons: Array<{ leftAssertionId: string; rightAssertionId: string; identityFingerprint?: string; status: 'contradiction_candidate' | 'value_disagreement_candidate' | 'directionally_consistent' | 'not_comparable'; reason: string }>;
    unresolvedCount: number;
    disclaimer: string;
  };
  /** Bounded verbatim context around unique source quotations; provenance for review, never an additional vote. */
  contextualEvidence: ResearchContextEvidence[];
  claim: string;
  assessment: EvidenceAssessment;
  confidence: 'low' | 'moderate' | 'high';
  supportingSources: string[];
  contradictingSources: string[];
  supportingSourceUrls: string[];
  contradictingSourceUrls: string[];
  independentSourceCount: number;
  staleSourceCount: number;
  reasons: string[];
}

function normalizedHost(value: string): string | null {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return url.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

function samePublisherFamily(left: string, right: string): boolean {
  // Collapse a parent host with its subdomains, but never guess registrable
  // domains across public-suffix boundaries (for example, co.uk).
  return left === right || left.endsWith(`.${right}`) || right.endsWith(`.${left}`);
}

/**
 * Deterministic evidence triage, not an oracle. Model-proposed support labels are
 * treated as untrusted annotations; a claim is never marked corroborated from
 * one publisher or stale/invalid references.
 */
export function verifyResearchClaim(input: FactVerificationInput): FactVerificationResult {
  const claim = input.claim.trim();
  if (!claim || claim.length > 2_000) throw new Error('Claim must contain 1–2000 characters.');
  if (!Array.isArray(input.evidence) || input.evidence.length > 100) {
    throw new Error('Evidence must be an array containing at most 100 records.');
  }
  const asOf = input.asOf ?? new Date();
  if (!(asOf instanceof Date) || Number.isNaN(asOf.getTime())) throw new Error('asOf must be a valid date.');
  if (input.maxAgeDays !== undefined && !Number.isFinite(input.maxAgeDays)) {
    throw new Error('maxAgeDays must be a finite number.');
  }
  const maxAgeDays = Math.min(3_650, Math.max(1, Math.floor(input.maxAgeDays ?? 365)));
  const seen = new Set<string>();
  const contentFingerprints = new Set<string>();
  const publisherHosts = new Set<string>();
  const publisherIdentityKeys = new Set<string>();
  let registryIdentifiedSourceCount = 0;
  const support = new Set<string>();
  const contradiction = new Set<string>();
  const supportUrls = new Set<string>();
  const contradictionUrls = new Set<string>();
  let staleSourceCount = 0;
  let undatedSourceCount = 0;
  const reasons: string[] = [];

  for (const item of input.evidence) {
    if (!item || typeof item.sourceUrl !== 'string' ||
        typeof item.supportsClaim !== 'boolean' || typeof item.contradictsClaim !== 'boolean' ||
        !Number.isFinite(item.relevance) || item.relevance < 0 || item.relevance > 1) continue;
    const host = normalizedHost(item.sourceUrl);
    if (!host || seen.has(item.sourceUrl) || item.supportsClaim === item.contradictsClaim) continue;
    seen.add(item.sourceUrl);
    // Unknown publication dates are not evidence of recency. Keep them out
    // of corroboration/conflict counts rather than silently treating them as current.
    if (item.publishedAt === null) {
      undatedSourceCount++;
      continue;
    }
    let stale = false;
    const publishedAt = parseStrictPublicationDate(item.publishedAt);
    if (publishedAt === null || publishedAt > asOf.getTime()) stale = true;
    else stale = asOf.getTime() - publishedAt > maxAgeDays * 86_400_000;
    if (stale) {
      staleSourceCount++;
      continue;
    }
    if (item.relevance < 0.5) continue;
    if (item.contentFingerprint !== undefined) {
      if (!/^[a-f0-9]{64}$/.test(item.contentFingerprint) || contentFingerprints.has(item.contentFingerprint)) continue;
      contentFingerprints.add(item.contentFingerprint);
    }
    const identity = item.publisherIdentity;
    let identityKey: string | null = null;
    if (identity !== undefined) {
      if (identity.registryVerified !== true || typeof identity.publisherId !== 'string' ||
          !/^[a-z0-9][a-z0-9._-]{1,99}$/i.test(identity.publisherId) ||
          (identity.syndicationGroupId !== null && (typeof identity.syndicationGroupId !== 'string' ||
            !/^[a-z0-9][a-z0-9._-]{1,99}$/i.test(identity.syndicationGroupId)))) continue;
      identityKey = identity.syndicationGroupId
        ? `syndication:${identity.syndicationGroupId}`
        : `publisher:${identity.publisherId}`;
      if (publisherIdentityKeys.has(identityKey)) continue;
    }
    if ([...publisherHosts].some(existing => samePublisherFamily(existing, host))) continue;
    if (identityKey) {
      publisherIdentityKeys.add(identityKey);
      registryIdentifiedSourceCount++;
    }
    publisherHosts.add(host);
    if (item.supportsClaim) { support.add(host); supportUrls.add(item.sourceUrl); }
    if (item.contradictsClaim) { contradiction.add(host); contradictionUrls.add(item.sourceUrl); }
  }

  const overlap = [...support].some(host => contradiction.has(host));
  const hasConflict = overlap || (support.size > 0 && contradiction.size > 0);
  let assessment: EvidenceAssessment = 'insufficient';
  let confidence: FactVerificationResult['confidence'] = 'low';
  if (hasConflict) {
    assessment = 'conflicted';
    reasons.push('Credible retrieved evidence contains both supporting and contradicting signals.');
  } else if (support.size >= 2) {
    assessment = 'corroborated';
    confidence = support.size >= 3 ? 'high' : 'moderate';
    reasons.push('At least two distinct, non-stale publisher domains support the claim.');
  } else {
    reasons.push('Independent, current evidence is insufficient; do not present the claim as verified.');
  }
  if (staleSourceCount) reasons.push(`${staleSourceCount} stale or future-dated source record(s) were excluded.`);
  if (registryIdentifiedSourceCount) reasons.push(`${registryIdentifiedSourceCount} source record(s) used server-owned publisher identity metadata.`);
  if (undatedSourceCount) reasons.push(`${undatedSourceCount} source record(s) lacked a publication date and were excluded from current-evidence assessment.`);
  return {
    claim, assessment, confidence,
    contextualEvidence: [],
    supportingSources: [...support].sort(),
    contradictingSources: [...contradiction].sort(),
    supportingSourceUrls: [...supportUrls].sort(),
    contradictingSourceUrls: [...contradictionUrls].sort(),
    independentSourceCount: new Set([...support, ...contradiction]).size,
    staleSourceCount, reasons,
  };
}

export interface PredictiveSignal {
  label: string;
  direction: 'positive' | 'negative' | 'neutral';
  strength: number;
  observedAt: string;
  sourceUrls: readonly string[];
}

export interface PredictiveScenario {
  horizonDays: number;
  signals: readonly PredictiveSignal[];
}

export interface PredictiveAssessment {
  horizonDays: number;
  direction: 'upside' | 'downside' | 'mixed' | 'insufficient';
  signalBalance: number;
  confidence: 'low' | 'moderate';
  supportingSignals: string[];
  limitingFactors: string[];
  disclaimer: string;
}

/**
 * Produces a transparent directional scenario summary from dated, cited signals.
 * It deliberately does not manufacture probabilities, guarantees, or financial advice.
 */
export function assessPredictiveScenario(input: PredictiveScenario, asOf = new Date()): PredictiveAssessment {
  if (!Number.isInteger(input.horizonDays) || input.horizonDays < 1 || input.horizonDays > 3_650) {
    throw new Error('Prediction horizon must be an integer from 1 to 3650 days.');
  }
  if (!Array.isArray(input.signals) || input.signals.length > 100) {
    throw new Error('Signals must be an array containing at most 100 records.');
  }
  if (Number.isNaN(asOf.getTime())) throw new Error('asOf must be a valid date.');
  let balance = 0;
  const labels: string[] = [];
  const limitingFactors: string[] = [];
  let valid = 0;
  const acceptedSignalPublisherHosts = new Set<string>();
  const signals = input.signals as readonly PredictiveSignal[];
  for (const signal of signals) {
    if (!signal || typeof signal.label !== 'string' || !signal.label.trim() ||
        !['positive', 'negative', 'neutral'].includes(signal.direction) ||
        !Number.isFinite(signal.strength) || signal.strength < 0 || signal.strength > 1 ||
        !Array.isArray(signal.sourceUrls) || signal.sourceUrls.length < 1 || signal.sourceUrls.length > 10) {
      limitingFactors.push('One or more signals lacked valid attribution or bounded strength.');
      continue;
    }
    // Every cited URL must be a unique, credential-free HTTP(S) reference.
    // Silently accepting a valid URL beside a forged/unsafe URL would make
    // the signal's provenance ambiguous.
    const sourceUrls = signal.sourceUrls as readonly string[];
    const canonicalUrls: string[] = [];
    let sourceUrlsValid = true;
    for (const value of sourceUrls) {
      if (typeof value !== 'string') { sourceUrlsValid = false; break; }
      try {
        const parsed = new URL(value);
        if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
          sourceUrlsValid = false;
          break;
        }
        parsed.hash = '';
        canonicalUrls.push(parsed.toString());
      } catch {
        sourceUrlsValid = false;
        break;
      }
    }
    if (!sourceUrlsValid || new Set(canonicalUrls).size !== canonicalUrls.length) {
      limitingFactors.push(`Signal "${signal.label.trim().slice(0, 120)}" had invalid, duplicate, or unsafe source references.`);
      continue;
    }
    const observedAt = parseStrictPublicationDate(signal.observedAt);
    if (observedAt === null || observedAt > asOf.getTime() ||
        asOf.getTime() - observedAt > 180 * 86_400_000) {
      limitingFactors.push(`Signal "${signal.label.trim().slice(0, 120)}" was stale or invalidly dated.`);
      continue;
    }
    const domains = new Set<string>(sourceUrls.map((sourceUrl: string) => normalizedHost(sourceUrl))
      .filter((host): host is string => Boolean(host)));
    if (domains.size === 0) {
      limitingFactors.push(`Signal "${signal.label.trim().slice(0, 120)}" had no valid source URL.`);
      continue;
    }
    // A second signal from the same publisher family is not independent
    // confirmation. Parent domains and subdomains share one evidence origin.
    const novelDomains = [...domains].filter(host =>
      ![...acceptedSignalPublisherHosts].some(existing => samePublisherFamily(existing, host)));
    if (novelDomains.length === 0) {
      limitingFactors.push(`Signal "${signal.label.trim().slice(0, 120)}" repeated an already-counted publisher family and was excluded.`);
      continue;
    }
    for (const host of domains) acceptedSignalPublisherHosts.add(host);
    const direction = signal.direction === 'positive' ? 1 : signal.direction === 'negative' ? -1 : 0;
    balance += direction * signal.strength;
    valid++;
    labels.push(signal.label.trim().slice(0, 120));
  }
  if (valid < 2) limitingFactors.push('At least two current, attributed signals are required for a directional assessment.');
  const direction: PredictiveAssessment['direction'] = valid < 2 ? 'insufficient'
    : balance > 0.15 ? 'upside' : balance < -0.15 ? 'downside' : 'mixed';
  return {
    horizonDays: input.horizonDays,
    direction,
    signalBalance: Math.round(balance * 100) / 100,
    confidence: valid >= 4 && limitingFactors.length === 0 ? 'moderate' : 'low',
    supportingSignals: labels,
    limitingFactors,
    disclaimer: 'Scenario analysis only; not a verified outcome, probability forecast, or financial recommendation.',
  };
}

export interface ResearchCoverage {
  sourceCount: number;
  independentPublisherDomains: string[];
  newestPublishedAt: string | null;
  oldestPublishedAt: string | null;
  undatedSourceCount: number;
  futureDatedSourceCount: number;
  status: 'no_sources' | 'single_publisher' | 'multi_publisher_unverified';
  warning: string;
}

const MAX_RESEARCH_COVERAGE_ITEMS = 500;
const MAX_RESEARCH_COVERAGE_URL_LENGTH = 2_048;
const MAX_RESEARCH_PUBLICATION_DATE_LENGTH = 100;

function canonicalCoverageUrl(value: string): string | null {
  if (value.length > MAX_RESEARCH_COVERAGE_URL_LENGTH) return null;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

export function parseStrictPublicationDate(value: string): number | null {
  if (typeof value !== 'string' || value.length > MAX_RESEARCH_PUBLICATION_DATE_LENGTH) return null;
  // Accept calendar dates or ISO-8601 timestamps with an explicit timezone.
  // Date.parse alone is permissive for some impossible calendar dates.
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2}))?$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , zone] = match;
  // Compare the parsed calendar date back to its canonical components.
  const calendarCheck = new Date(`${yearText}-${monthText}-${dayText}T00:00:00.000Z`);
  if (!Number.isFinite(calendarCheck.getTime()) ||
      calendarCheck.toISOString().slice(0, 10) !== `${yearText}-${monthText}-${dayText}`) return null;
  if (hourText === undefined) return calendarCheck.getTime();
  if (!zone) return null;
  const hour = Number(hourText), minute = Number(minuteText), second = Number(secondText);
  if (hour > 23 || minute > 59 || second > 59) return null;
  if (zone !== "Z") {
    const offsetHour = Number(zone.slice(1, 3)), offsetMinute = Number(zone.slice(4, 6));
    if (offsetHour > 23 || offsetMinute > 59) return null;
  }
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/** Measures retrieved-source attribution and date coverage only; it never claims factual support. */
export function summarizeResearchCoverage(
  sourceUrls: readonly string[],
  sources: readonly { url: string; publishedDate: string | null }[],
  asOf = new Date(),
): ResearchCoverage {
  if (!(asOf instanceof Date) || Number.isNaN(asOf.getTime())) {
    throw new Error('Research coverage reference time must be a valid date.');
  }
  if (!Array.isArray(sourceUrls) || !Array.isArray(sources) ||
      sourceUrls.length > MAX_RESEARCH_COVERAGE_ITEMS || sources.length > MAX_RESEARCH_COVERAGE_ITEMS) {
    throw new Error(`Research coverage inputs must each contain at most ${MAX_RESEARCH_COVERAGE_ITEMS} records.`);
  }
  const allowed = new Map<string, { url: string; publishedDate: string | null; ambiguousDate: boolean }>();
  for (const source of sources) {
    if (!source || typeof source.url !== 'string' ||
        (source.publishedDate !== null && (typeof source.publishedDate !== 'string' ||
          source.publishedDate.length > MAX_RESEARCH_PUBLICATION_DATE_LENGTH))) continue;
    const canonical = canonicalCoverageUrl(source.url);
    if (!canonical) continue;
    const existing = allowed.get(canonical);
    if (!existing) {
      allowed.set(canonical, { ...source, ambiguousDate: false });
    } else if (existing.publishedDate !== source.publishedDate) {
      // Conflicting metadata for one canonical URL must not be resolved by
      // whichever provider happened to appear first in the manifest.
      existing.publishedDate = null;
      existing.ambiguousDate = true;
    }
  }
  const selected = [...new Set(sourceUrls
    .filter((url): url is string => typeof url === 'string' && url.length <= MAX_RESEARCH_COVERAGE_URL_LENGTH)
    .map(canonicalCoverageUrl)
    .filter((url): url is string => url !== null))]
    .filter(url => allowed.has(url));
  const hosts = [...new Set(selected.map(normalizedHost).filter((host): host is string => Boolean(host)))].sort();
  // A publisher's parent host and subdomains are one source family. Do not
  // guess registrable domains across public-suffix boundaries.
  const domains = hosts.filter((host, index) =>
    !hosts.slice(0, index).some(existing => samePublisherFamily(existing, host)));
  const dates: number[] = [];
  let undatedSourceCount = 0;
  let futureDatedSourceCount = 0;
  for (const url of selected) {
    const manifestRecord = allowed.get(url);
    const publishedDate = manifestRecord?.publishedDate;
    if (!manifestRecord || manifestRecord.ambiguousDate || typeof publishedDate !== 'string' || !publishedDate.trim()) {
      undatedSourceCount++;
      continue;
    }
    const timestamp = parseStrictPublicationDate(publishedDate);
    if (timestamp === null) {
      undatedSourceCount++;
      continue;
    }
    if (timestamp > asOf.getTime()) {
      futureDatedSourceCount++;
      continue;
    }
    dates.push(timestamp);
  }
  dates.sort((a, b) => a - b);
  const status: ResearchCoverage['status'] = selected.length === 0 ? 'no_sources'
    : domains.length < 2 ? 'single_publisher' : 'multi_publisher_unverified';
  return {
    sourceCount: selected.length,
    independentPublisherDomains: domains,
    newestPublishedAt: dates.length ? new Date(dates[dates.length - 1]).toISOString() : null,
    oldestPublishedAt: dates.length ? new Date(dates[0]).toISOString() : null,
    undatedSourceCount,
    futureDatedSourceCount,
    status,
    warning: 'Source coverage is not fact verification. Undated and future-dated items are excluded from the date range; read and independently assess cited evidence before relying on this opportunity.',
  };
}
