import { createHash } from 'node:crypto';
import type { MemoryEntry } from './types.ts';

type Assessment = 'corroborated' | 'conflicted' | 'insufficient';
type SourceVersion = {
  title: string;
  url: string;
  publisherDomain: string;
  publishedAt: string | null;
  contentSha256: string;
};
type ClaimVersion = {
  claim: string;
  assessment: Assessment;
  confidence: 'low' | 'moderate' | 'high';
  conflictCandidates: Array<{
    leftAssertionId: string;
    rightAssertionId: string;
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
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error(`${label} source ${index + 1} URL is unsafe.`);
    return { title: source.title, url: source.url, publisherDomain: source.publisherDomain,
      publishedAt: source.publishedAt as string | null, contentSha256: source.contentSha256 };
  });
  if (new Set(sourceManifest.map(source => source.url)).size !== sourceManifest.length) {
    throw new Error(`${label} contains duplicate source URLs.`);
  }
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
    const conflictCandidates = comparisons.flatMap((item): ConflictCandidate[] => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
      const pair = item as Record<string, unknown>;
      if (!['contradiction_candidate', 'value_disagreement_candidate'].includes(String(pair.status)) ||
          typeof pair.leftAssertionId !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(pair.leftAssertionId) ||
          typeof pair.rightAssertionId !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(pair.rightAssertionId) ||
          pair.leftAssertionId === pair.rightAssertionId || typeof pair.reason !== 'string' || !pair.reason.trim()) return [];
      return [{ leftAssertionId: pair.leftAssertionId, rightAssertionId: pair.rightAssertionId,
        status: pair.status as ConflictCandidate['status'], reason: pair.reason.slice(0, 500) }];
    });
    return { claim: claim.claim, assessment: claim.assessment as Assessment,
      confidence: claim.confidence as ClaimVersion['confidence'], conflictCandidates };
  });
  return { id: entry.id, topic: record.topic, reviewedAt: record.reviewedAt,
    sourceManifest, claims };
}

function normalizeClaim(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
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
    [normalizeClaim(claim), ...[pair.leftAssertionId, pair.rightAssertionId].sort()].join('::');
  const collectConflicts = (claims: ClaimVersion[]) => {
    const conflicts = new Map<string, { claim: string; leftAssertionId: string; rightAssertionId: string;
      status: ClaimVersion['conflictCandidates'][number]['status']; reason: string }>();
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
        status: 'recurring_candidate' as const, previousStatus: old.status, currentStatus: current.status,
        previousReason: old.reason, currentReason: current.reason,
      };
      const currentClaim = refreshed.claims.find(item => normalizeClaim(item.claim) === normalizeClaim(old.claim));
      const samePair = currentClaim?.conflictCandidates.find(pair =>
        [pair.leftAssertionId, pair.rightAssertionId].sort().join('::') ===
        [old.leftAssertionId, old.rightAssertionId].sort().join('::'));
      return {
        claim: old.claim, leftAssertionId: old.leftAssertionId, rightAssertionId: old.rightAssertionId,
        status: samePair ? 'candidate_status_changed' as const : 'not_observed_in_refresh' as const,
        previousStatus: old.status, currentStatus: samePair?.status ?? null,
        previousReason: old.reason, currentReason: samePair?.reason ?? null,
      };
    }),
    ...[...newConflicts.entries()].filter(([key]) => !oldConflicts.has(key)).map(([, current]) => ({
      claim: current.claim, leftAssertionId: current.leftAssertionId, rightAssertionId: current.rightAssertionId,
      status: 'new_candidate' as const, previousStatus: null, currentStatus: current.status,
      previousReason: null, currentReason: current.reason,
    })),
  ].sort((a, b) => a.claim.localeCompare(b.claim) ||
    a.leftAssertionId.localeCompare(b.leftAssertionId) || a.rightAssertionId.localeCompare(b.rightAssertionId));

  const conflictKey = (claim: string, pair: ConflictCandidate) =>
    [normalizeClaim(claim), ...[pair.leftAssertionId, pair.rightAssertionId].sort()].join('::');
  const collectConflicts = (claims: ClaimVersion[]) => {
    const conflicts = new Map<string, { claim: string } & ConflictCandidate>();
    for (const claim of claims) for (const pair of claim.conflictCandidates) {
      const key = conflictKey(claim.claim, pair);
      if (conflicts.has(key)) throw new Error('A review contains duplicate conflict identities; comparison would be ambiguous.');
      conflicts.set(key, { claim: claim.claim, ...pair });
    }
    return conflicts;
  };
  const oldConflicts = collectConflicts(previous.claims);
  const newConflicts = collectConflicts(refreshed.claims);
  const conflictChanges = [
    ...[...oldConflicts.entries()].map(([key, old]) => {
      const current = newConflicts.get(key);
      return current ? {
        claim: old.claim, leftAssertionId: old.leftAssertionId, rightAssertionId: old.rightAssertionId,
        status: 'recurring_candidate' as const, previousStatus: old.status, currentStatus: current.status,
        previousReason: old.reason, currentReason: current.reason,
      } : {
        claim: old.claim, leftAssertionId: old.leftAssertionId, rightAssertionId: old.rightAssertionId,
        status: 'not_observed_in_refresh' as const, previousStatus: old.status, currentStatus: null,
        previousReason: old.reason, currentReason: null,
      };
    }),
    ...[...newConflicts.entries()].filter(([key]) => !oldConflicts.has(key)).map(([, current]) => ({
      claim: current.claim, leftAssertionId: current.leftAssertionId, rightAssertionId: current.rightAssertionId,
      status: 'new_candidate' as const, previousStatus: null, currentStatus: current.status,
      previousReason: null, currentReason: current.reason,
    })),
  ].sort((a, b) => a.claim.localeCompare(b.claim) ||
    a.leftAssertionId.localeCompare(b.leftAssertionId) || a.rightAssertionId.localeCompare(b.rightAssertionId));

  const oldSources = new Map(previous.sourceManifest.map(source => [source.url, source]));
  const newSources = new Map(refreshed.sourceManifest.map(source => [source.url, source]));
  const sourceChanges = [
    ...[...oldSources.values()].map(old => {
      const current = newSources.get(old.url);
      if (!current) return { url: old.url, status: 'missing' as const, previousHash: old.contentSha256, currentHash: null,
        titleChanged: false, publicationDateChanged: false };
      return { url: old.url,
        status: old.contentSha256 === current.contentSha256 ? 'unchanged' as const : 'changed' as const,
        previousHash: old.contentSha256, currentHash: current.contentSha256,
        titleChanged: old.title !== current.title, publicationDateChanged: old.publishedAt !== current.publishedAt };
    }),
    ...[...newSources.values()].filter(source => !oldSources.has(source.url)).map(source => ({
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

  const report = {
    recordType: 'research_refresh_comparison',
    topic: refreshed.topic,
    refreshedAt: refreshedAt.toISOString(),
    previousReviewId: previous.id,
    refreshedReviewId: refreshed.id,
    sourceChanges,
    claimChanges,
    conflictChanges,
    limitations: [
      'Conflict lineage matches normalized claim text and the sorted assertion-ID pair; regenerated IDs or materially reworded claims can break matching.',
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
