import { createHash } from 'node:crypto';
import type { MemoryEntry } from './types.ts';

type Assessment = 'corroborated' | 'conflicted' | 'insufficient';
type ConflictCandidate = {
  leftAssertionId: string;
  rightAssertionId: string;
  identityFingerprint?: string;
  status: 'contradiction_candidate' | 'value_disagreement_candidate';
  reason: string;
};
type SourceVersion = {
  title: string;
  url: string;
  publisherDomain: string;
  publishedAt: string | null;
  contentSha256: string;
  retrievedByProviders: string[];
};
type ClaimVersion = {
  claim: string;
  assessment: Assessment;
  confidence: 'low' | 'moderate' | 'high';
  conflictCandidates: Array<{
    leftAssertionId: string;
    rightAssertionId: string;
    identityFingerprint?: string;
    status: 'contradiction_candidate' | 'value_disagreement_candidate';
    reason: string;
  }>;
};

function parseReview(entry: MemoryEntry, label: string): {
  id: string;
  topic: string;
  reviewedAt: string;
  sourceManifest: SourceVersion[];
  claims: ClaimVersion[];
  retrievalSummary: { providersAttempted: string[]; providersSucceeded: string[] } | null;
} {
  if (!entry || entry.category !== 'lesson' || entry.area !== 'knowledge_experience' ||
      !entry.tags.includes('research') || !entry.tags.includes('evidence-review')) {
    throw new Error(`${label} must be a stored research evidence review.`);
  }
  let value: unknown;
  try { value = JSON.parse(entry.content); } catch { throw new Error(`${label} contains invalid review JSON.`); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} review is malformed.`);
  const record = value as Record<string, unknown>;
  if (record.recordType !== 'research_evidence_review' ||
      typeof record.topic !== 'string' || !record.topic.trim() ||
      typeof record.reviewedAt !== 'string' || Number.isNaN(new Date(record.reviewedAt).getTime()) ||
      !Array.isArray(record.sourceManifest) || record.sourceManifest.length > 5 ||
      !Array.isArray(record.claims) || record.claims.length < 1 || record.claims.length > 50) {
    throw new Error(`${label} review is malformed.`);
  }
  const sourceManifest = record.sourceManifest.map((item, index): SourceVersion => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`${label} source ${index + 1} is malformed.`);
    const source = item as Record<string, unknown>;
    if (typeof source.title !== 'string' || typeof source.url !== 'string' ||
        typeof source.publisherDomain !== 'string' || typeof source.contentSha256 !== 'string' ||
        !/^[a-f0-9]{64}$/.test(source.contentSha256) ||
        (source.publishedAt !== null && (typeof source.publishedAt !== 'string' || Number.isNaN(new Date(source.publishedAt).getTime())))) {
      throw new Error(`${label} source ${index + 1} is malformed.`);
    }
    let url: URL;
    try { url = new URL(source.url); } catch { throw new Error(`${label} source ${index + 1} URL is invalid.`); }
    if (source.url.length > 2_048 || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error(`${label} source ${index + 1} URL is unsafe or too long.`);
    const retrievedByProviders = source.retrievedByProviders === undefined ? [] : source.retrievedByProviders;
    if (!Array.isArray(retrievedByProviders) || retrievedByProviders.length > 8 ||
        retrievedByProviders.some(id => typeof id !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,79}$/i.test(id))) {
      throw new Error(`${label} source ${index + 1} provider metadata is malformed.`);
    }
    return { title: source.title, url: source.url, publisherDomain: source.publisherDomain,
      publishedAt: source.publishedAt as string | null, contentSha256: source.contentSha256,
      retrievedByProviders: [...new Set(retrievedByProviders as string[])] };
  });
  if (new Set(sourceManifest.map(source => canonicalReviewUrl(source.url))).size !== sourceManifest.length) {
    throw new Error(`${label} contains duplicate canonical source URLs.`);
  }
  let conflictCandidateCount = 0;
  const claims = record.claims.map((item, index): ClaimVersion => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`${label} claim ${index + 1} is malformed.`);
    const claim = item as Record<string, unknown>;
    if (typeof claim.claim !== 'string' || !claim.claim.trim() ||
        !['corroborated', 'conflicted', 'insufficient'].includes(String(claim.assessment)) ||
        !['low', 'moderate', 'high'].includes(String(claim.confidence))) {
      throw new Error(`${label} claim ${index + 1} is malformed.`);
    }
    const reconciliation = claim.reconciliation && typeof claim.reconciliation === 'object' && !Array.isArray(claim.reconciliation)
      ? claim.reconciliation as Record<string, unknown> : null;
    const comparisons = reconciliation && Array.isArray(reconciliation.comparisons) ? reconciliation.comparisons : [];
    if (comparisons.length > 495) throw new Error(`${label} claim ${index + 1} has too many conflict candidates.`);
    const conflictCandidates = comparisons.flatMap((item): ConflictCandidate[] => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new Error(`${label} claim ${index + 1} contains a malformed conflict comparison.`);
      }
      const pair = item as Record<string, unknown>;
      if (pair.status === 'directionally_consistent' || pair.status === 'not_comparable') return [];
      if (!['contradiction_candidate', 'value_disagreement_candidate'].includes(String(pair.status)) ||
          typeof pair.leftAssertionId !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(pair.leftAssertionId) ||
          typeof pair.rightAssertionId !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(pair.rightAssertionId) ||
          pair.leftAssertionId === pair.rightAssertionId ||
          (pair.identityFingerprint !== undefined &&
            (typeof pair.identityFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(pair.identityFingerprint))) ||
          typeof pair.reason !== 'string' || !pair.reason.trim() || pair.reason.length > 500) {
        throw new Error(`${label} claim ${index + 1} contains malformed conflict metadata.`);
      }
      return [{
        leftAssertionId: pair.leftAssertionId,
        rightAssertionId: pair.rightAssertionId,
        ...(typeof pair.identityFingerprint === 'string' ? { identityFingerprint: pair.identityFingerprint } : {}),
        status: pair.status as ConflictCandidate['status'],
        reason: pair.reason,
      }];
    });
    conflictCandidateCount += conflictCandidates.length;
    if (conflictCandidateCount > 1_000) throw new Error(`${label} review has too many conflict candidates.`);
    return { claim: claim.claim, assessment: claim.assessment as Assessment,
      confidence: claim.confidence as ClaimVersion['confidence'], conflictCandidates };
  });
  const rawRetrieval = record.retrievalSummary;
  let retrievalSummary: { providersAttempted: string[]; providersSucceeded: string[] } | null = null;
  if (rawRetrieval !== null && rawRetrieval !== undefined) {
    if (!rawRetrieval || typeof rawRetrieval !== 'object' || Array.isArray(rawRetrieval)) {
      throw new Error(`${label} provider retrieval summary is malformed.`);
    }
    const summary = rawRetrieval as Record<string, unknown>;
    if (!Array.isArray(summary.providersAttempted) || !Array.isArray(summary.providersSucceeded)) {
      throw new Error(`${label} provider retrieval summary is malformed.`);
    }
    const attempted = summary.providersAttempted as unknown[];
    const succeeded = summary.providersSucceeded as unknown[];
    if (attempted.length > 8 || succeeded.length > 8 ||
        attempted.some((id: unknown) => typeof id !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,79}$/i.test(id)) ||
        succeeded.some((id: unknown) => typeof id !== 'string' || !attempted.includes(id)) ||
        new Set(attempted).size !== attempted.length ||
        new Set(succeeded).size !== succeeded.length) {
      throw new Error(`${label} provider retrieval summary is malformed.`);
    }
    retrievalSummary = {
      providersAttempted: [...attempted] as string[],
      providersSucceeded: [...succeeded] as string[],
    };
  }
  return { id: entry.id, topic: record.topic, reviewedAt: record.reviewedAt,
    sourceManifest, claims, retrievalSummary };
}

function normalizeClaim(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

function canonicalReviewUrl(value: string): string {
  const url = new URL(value);
  url.hash = '';
  return url.toString();
}

/**
 * Compares two immutable research snapshots. It creates a new append-only
 * memory record and never mutates either source review.
 */
export function buildResearchRefreshComparison(input: {
  previous: MemoryEntry;
  refreshed: MemoryEntry;
  refreshedAt: string;
}): MemoryEntry {
  const previous = parseReview(input.previous, 'Previous');
  const refreshed = parseReview(input.refreshed, 'Refreshed');
  const refreshedAt = new Date(input.refreshedAt);
  if (Number.isNaN(refreshedAt.getTime())) throw new Error('Refresh timestamp is invalid.');
  if (previous.id === refreshed.id && input.previous.content !== input.refreshed.content) {
    throw new Error('Research review identity collision: matching IDs contain different snapshots.');
  }
  if (normalizeClaim(previous.topic) !== normalizeClaim(refreshed.topic)) throw new Error('Research refresh topic must match the previous review.');

  const conflictKey = (claim: string, pair: ClaimVersion['conflictCandidates'][number]) =>
    [normalizeClaim(claim), pair.identityFingerprint ?? [pair.leftAssertionId, pair.rightAssertionId].sort().join('::')].join('::');
  const collectConflicts = (claims: ClaimVersion[]) => {
    const conflicts = new Map<string, { claim: string } & ConflictCandidate>();
    for (const claim of claims) {
      for (const pair of claim.conflictCandidates) {
        const key = conflictKey(claim.claim, pair);
        if (conflicts.has(key)) throw new Error('A review contains duplicate conflict identities; comparison would be ambiguous.');
        conflicts.set(key, { claim: claim.claim, ...pair });
      }
    }
    return conflicts;
  };
  const oldConflicts = collectConflicts(previous.claims);
  const newConflicts = collectConflicts(refreshed.claims);
  const conflictChanges = [
    ...[...oldConflicts.entries()].map(([key, old]) => {
      const current = newConflicts.get(key);
      if (current) return {
        claim: old.claim, leftAssertionId: old.leftAssertionId, rightAssertionId: old.rightAssertionId,
        identityFingerprint: old.identityFingerprint ?? null,
        status: 'recurring_candidate' as const, previousStatus: old.status, currentStatus: current.status,
        currentLeftAssertionId: current.leftAssertionId, currentRightAssertionId: current.rightAssertionId,
        previousReason: old.reason, currentReason: current.reason,
      };
      const currentClaim = refreshed.claims.find(item => normalizeClaim(item.claim) === normalizeClaim(old.claim));
      const samePair = currentClaim?.conflictCandidates.find(pair =>
        [pair.leftAssertionId, pair.rightAssertionId].sort().join('::') ===
        [old.leftAssertionId, old.rightAssertionId].sort().join('::'));
      return {
        claim: old.claim, leftAssertionId: old.leftAssertionId, rightAssertionId: old.rightAssertionId,
        identityFingerprint: old.identityFingerprint ?? null,
        status: samePair ? 'candidate_status_changed' as const : 'not_observed_in_refresh' as const,
        previousStatus: old.status, currentStatus: samePair?.status ?? null,
        previousReason: old.reason, currentReason: samePair?.reason ?? null,
      };
    }),
    ...[...newConflicts.entries()].filter(([key]) => !oldConflicts.has(key)).map(([, current]) => ({
      claim: current.claim, leftAssertionId: current.leftAssertionId, rightAssertionId: current.rightAssertionId,
      identityFingerprint: current.identityFingerprint ?? null,
      status: 'new_candidate' as const, previousStatus: null, currentStatus: current.status,
      previousReason: null, currentReason: current.reason,
    })),
  ].sort((a, b) => a.claim.localeCompare(b.claim) ||
    a.leftAssertionId.localeCompare(b.leftAssertionId) || a.rightAssertionId.localeCompare(b.rightAssertionId));

  const oldSources = new Map(previous.sourceManifest.map(source => [canonicalReviewUrl(source.url), source]));
  const newSources = new Map(refreshed.sourceManifest.map(source => [canonicalReviewUrl(source.url), source]));
  const sourceChanges = [
    ...[...oldSources.values()].map(old => {
      const current = newSources.get(canonicalReviewUrl(old.url));
      if (!current) return { url: old.url, status: 'missing' as const, previousHash: old.contentSha256, currentHash: null,
        titleChanged: false, publicationDateChanged: false };
      return { url: old.url,
        status: old.contentSha256 === current.contentSha256 ? 'unchanged' as const : 'changed' as const,
        previousHash: old.contentSha256, currentHash: current.contentSha256,
        titleChanged: old.title !== current.title, publicationDateChanged: old.publishedAt !== current.publishedAt };
    }),
    ...[...newSources.values()].filter(source => !oldSources.has(canonicalReviewUrl(source.url))).map(source => ({
      url: source.url, status: 'new' as const, previousHash: null, currentHash: source.contentSha256,
      titleChanged: false, publicationDateChanged: false,
    })),
  ].sort((a, b) => a.url.localeCompare(b.url));

  const oldClaims = new Map(previous.claims.map(claim => [normalizeClaim(claim.claim), claim]));
  const newClaims = new Map(refreshed.claims.map(claim => [normalizeClaim(claim.claim), claim]));
  if (oldClaims.size !== previous.claims.length || newClaims.size !== refreshed.claims.length) {
    throw new Error('A review contains duplicate normalized claims; comparison would be ambiguous.');
  }
  const claimChanges = [
    ...[...oldClaims.entries()].map(([key, old]) => {
      const current = newClaims.get(key);
      if (!current) return { claim: old.claim, status: 'no_longer_observed' as const,
        previousAssessment: old.assessment, currentAssessment: null,
        previousConfidence: old.confidence, currentConfidence: null };
      return { claim: old.claim, status: old.assessment === current.assessment && old.confidence === current.confidence ? 'unchanged' as const : 'assessment_changed' as const,
        previousAssessment: old.assessment, currentAssessment: current.assessment,
        previousConfidence: old.confidence, currentConfidence: current.confidence };
    }),
    ...[...newClaims.entries()].filter(([key]) => !oldClaims.has(key)).map(([, current]) => ({
      claim: current.claim, status: 'new_claim' as const, previousAssessment: null,
      currentAssessment: current.assessment, previousConfidence: null, currentConfidence: current.confidence,
    })),
  ].sort((a, b) => a.claim.localeCompare(b.claim));

  const summarizeCoverage = (review: ReturnType<typeof parseReview>) => ({
    sourceCount: review.sourceManifest.length,
    distinctPublisherDomains: new Set(review.sourceManifest.map(source => source.publisherDomain.toLowerCase())).size,
    datedSourceCount: review.sourceManifest.filter(source => source.publishedAt !== null).length,
    undatedSourceCount: review.sourceManifest.filter(source => source.publishedAt === null).length,
    providersAttempted: review.retrievalSummary?.providersAttempted.length ?? 0,
    providersSucceeded: review.retrievalSummary?.providersSucceeded.length ?? 0,
    claimAssessments: {
      corroborated: review.claims.filter(claim => claim.assessment === 'corroborated').length,
      conflicted: review.claims.filter(claim => claim.assessment === 'conflicted').length,
      insufficient: review.claims.filter(claim => claim.assessment === 'insufficient').length,
    },
    confidenceBands: {
      low: review.claims.filter(claim => claim.confidence === 'low').length,
      moderate: review.claims.filter(claim => claim.confidence === 'moderate').length,
      high: review.claims.filter(claim => claim.confidence === 'high').length,
    },
  });
  const previousCoverage = summarizeCoverage(previous);
  const currentCoverage = summarizeCoverage(refreshed);
  const evidenceCoverageTrend = {
    previous: previousCoverage,
    current: currentCoverage,
    change: {
      sourceCount: currentCoverage.sourceCount - previousCoverage.sourceCount,
      distinctPublisherDomains: currentCoverage.distinctPublisherDomains - previousCoverage.distinctPublisherDomains,
      datedSourceCount: currentCoverage.datedSourceCount - previousCoverage.datedSourceCount,
      undatedSourceCount: currentCoverage.undatedSourceCount - previousCoverage.undatedSourceCount,
      providersAttempted: currentCoverage.providersAttempted - previousCoverage.providersAttempted,
      providersSucceeded: currentCoverage.providersSucceeded - previousCoverage.providersSucceeded,
    },
    limitations: [
      'Distinct publisher-domain count is a coverage descriptor, not proof of independent ownership or editorial independence.',
      'Search-provider counts describe retrieval paths, not independent publishers or corroborating evidence.',
      'Assessment and confidence-band counts summarize stored model-assisted review labels; they are not probabilities or proof of truth.',
      'Dated and undated counts use stored publication-date metadata and do not independently validate publication dates.',
    ],
  };

  const report = {
    recordType: 'research_refresh_comparison',
    topic: refreshed.topic,
    refreshedAt: refreshedAt.toISOString(),
    previousReviewId: previous.id,
    refreshedReviewId: refreshed.id,
    sourceChanges,
    claimChanges,
    conflictChanges,
    evidenceCoverageTrend,
    limitations: [
      'Conflict lineage matches normalized claim text and a stable source-scope fingerprint when available; legacy records without fingerprints fall back to sorted assertion IDs, and materially reworded claims can break matching.',
      'A prior conflict absent from the refreshed review is not_observed_in_refresh, never resolved. Recurring candidates remain unresolved.',
      'This comparison does not prove source authenticity, semantic entailment, or which assertion is true.',
      'This comparison records changes between two stored snapshots; it does not independently verify source content or claim truth.',
      'A source URL missing from the refreshed snapshot may have moved, become inaccessible, or been omitted by retrieval.',
      'Claim matching uses normalized text; materially reworded claims may appear as removed and new.',
      'The previous review remains immutable. This record is an additional historical event, not a replacement.',
    ],
  };
  const id = `research-refresh-${createHash('sha256').update(JSON.stringify(report)).digest('hex')}`;
  return {
    id, category: 'lesson', area: 'knowledge_experience',
    title: `Research refresh: ${refreshed.topic}`.slice(0, 240),
    content: JSON.stringify(report),
    outcome: conflictChanges.length > 0 || claimChanges.some(change => change.status === 'assessment_changed') ||
      sourceChanges.some(change => change.status === 'changed' || change.status === 'missing' || change.status === 'new')
      ? 'correction' : 'insight',
    tags: ['research', 'evidence-review', 'research-refresh', 'phase-6'],
    createdAt: refreshedAt.toISOString(),
  };
}
