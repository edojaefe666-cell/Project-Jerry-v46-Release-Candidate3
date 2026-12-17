import { createHash } from 'node:crypto';
import type { MemoryEntry } from './types.ts';
import type { FactVerificationResult } from './researchEvidence.ts';

export interface ResearchRetrievalSummary {
  providersAttempted: readonly string[];
  providersSucceeded: readonly string[];
  providerFailures: readonly { providerId: string; reason: 'provider_request_aborted' | 'provider_request_failed' | 'provider_returned_invalid_source_list' }[];
}

function normalizeRetrievalSummary(value: ResearchRetrievalSummary | undefined): ResearchRetrievalSummary | null {
  if (value === undefined) return null;
  const validId = (id: unknown) => typeof id === 'string' && /^[a-z0-9][a-z0-9._-]{1,79}$/i.test(id);
  if (!Array.isArray(value.providersAttempted) || value.providersAttempted.length < 1 || value.providersAttempted.length > 8 ||
      value.providersAttempted.some((id: string) => !validId(id)) || new Set(value.providersAttempted).size !== value.providersAttempted.length ||
      !Array.isArray(value.providersSucceeded) || value.providersSucceeded.length > 8 ||
      value.providersSucceeded.some((id: string) => !validId(id) || !value.providersAttempted.includes(id)) ||
      new Set(value.providersSucceeded).size !== value.providersSucceeded.length ||
      !Array.isArray(value.providerFailures) || value.providerFailures.length > 8 ||
      value.providerFailures.some((item: ResearchRetrievalSummary['providerFailures'][number]) => !item || !validId(item.providerId) || !value.providersAttempted.includes(item.providerId) ||
        !['provider_request_aborted','provider_request_failed','provider_returned_invalid_source_list'].includes(item.reason)) ||
      new Set(value.providerFailures.map(item => item.providerId)).size !== value.providerFailures.length ||
      value.providersSucceeded.some((id: string) => value.providerFailures.some((item: ResearchRetrievalSummary['providerFailures'][number]) => item.providerId === id)) ||
      value.providersAttempted.some((id: string) => !value.providersSucceeded.includes(id) &&
        !value.providerFailures.some((item: ResearchRetrievalSummary['providerFailures'][number]) => item.providerId === id))) {
    throw new Error('Research provider outcome summary is malformed.');
  }
  return {
    providersAttempted: [...value.providersAttempted],
    providersSucceeded: [...value.providersSucceeded],
    providerFailures: value.providerFailures.map((item: ResearchRetrievalSummary['providerFailures'][number]) => ({ providerId: item.providerId, reason: item.reason })),
  };
}

export function createResearchMemoryId(input: {
  topic: string;
  createdAt: string;
  sources: readonly { title?: string; url: string; publishedDate?: string | null; content: string; retrievedByProviders?: readonly string[] }[];
  claims: readonly FactVerificationResult[];
  retrievalSummary?: ResearchRetrievalSummary;
}): string {
  const topic = input.topic.trim().toLowerCase().replace(/\s+/g, ' ');
  const createdAt = new Date(input.createdAt);
  if (Number.isNaN(createdAt.getTime())) throw new Error('Research identity timestamp is invalid.');
  if (!topic || input.sources.length < 1 || input.sources.length > 5) {
    throw new Error('Research identity requires a topic and 1–5 sources.');
  }
  const sources = input.sources.map(source => ({
    title: source.title?.trim() ?? null,
    url: source.url,
    publishedDate: source.publishedDate ?? null,
    contentSha256: createHash('sha256').update(source.content).digest('hex'),
    retrievedByProviders: [...new Set(source.retrievedByProviders ?? [])].sort(),
  })).sort((a, b) => a.url.localeCompare(b.url));
  const claims = input.claims.map(claim => ({
    claim: claim.claim.trim(),
    assessment: claim.assessment,
    confidence: claim.confidence,
    supportingSourceUrls: [...claim.supportingSourceUrls].sort(),
    contradictingSourceUrls: [...claim.contradictingSourceUrls].sort(),
    reasons: [...claim.reasons].sort(),
    contextualEvidence: (claim.contextualEvidence ?? []).map(context => ({
      sourceUrl: context.sourceUrl,
      evidenceQuote: context.evidenceQuote,
      contextBefore: context.contextBefore,
      contextAfter: context.contextAfter,
      contextFlags: [...context.contextFlags].sort(),
    })).sort((a, b) => a.sourceUrl.localeCompare(b.sourceUrl) || a.evidenceQuote.localeCompare(b.evidenceQuote)),
    reconciliation: claim.reconciliation ? {
      acceptedAssertionIds: [...claim.reconciliation.acceptedAssertionIds].sort(),
      rejectedAssertionIds: [...claim.reconciliation.rejectedAssertionIds].sort(),
      comparisons: claim.reconciliation.comparisons.map((item: NonNullable<FactVerificationResult['reconciliation']>['comparisons'][number]) => ({
        leftAssertionId: item.leftAssertionId,
        rightAssertionId: item.rightAssertionId,
        identityFingerprint: item.identityFingerprint ?? null,
        status: item.status,
        reason: item.reason,
      })).sort((a, b) =>
        String(a.identityFingerprint ?? '').localeCompare(String(b.identityFingerprint ?? '')) ||
        a.leftAssertionId.localeCompare(b.leftAssertionId) ||
        a.rightAssertionId.localeCompare(b.rightAssertionId)),
      unresolvedCount: claim.reconciliation.unresolvedCount,
      disclaimer: claim.reconciliation.disclaimer,
    } : null,
  })).sort((a, b) => a.claim.localeCompare(b.claim));
  const digest = createHash('sha256')
    .update(JSON.stringify({ topic, reviewedAt: createdAt.toISOString(), sources, claims, retrievalSummary: normalizeRetrievalSummary(input.retrievalSummary) }))
    .digest('hex');
  return `research-${digest}`;
}

export interface ResearchMemoryInput {
  id: string;
  topic: string;
  createdAt: string;
  claims: readonly FactVerificationResult[];
  sources?: readonly { title: string; url: string; publishedDate: string | null; content: string; retrievedByProviders?: readonly string[] }[];
  retrievalSummary?: ResearchRetrievalSummary;
}

/**
 * Converts a completed research review into searchable knowledge memory.
 * The stored text preserves uncertainty and provenance; it does not promote
 * model-generated claim labels into authoritative facts.
 */
export function buildResearchMemoryEntry(input: ResearchMemoryInput): MemoryEntry {
  const id = input.id.trim();
  const topic = input.topic.trim();
  const createdAt = new Date(input.createdAt);
  if (!id || id.length > 160) throw new Error('Research memory id is invalid.');
  if (!topic || topic.length > 240) throw new Error('Research topic must contain 1–240 characters.');
  if (Number.isNaN(createdAt.getTime())) throw new Error('Research memory timestamp is invalid.');
  if (!Array.isArray(input.claims) || input.claims.length < 1 || input.claims.length > 50) {
    throw new Error('Research memory requires 1–50 reviewed claims.');
  }
  const sourceManifest = input.sources === undefined ? [] : (() => {
    if (!Array.isArray(input.sources) || input.sources.length < 1 || input.sources.length > 5) {
      throw new Error('Research provenance requires 1–5 retrieved sources.');
    }
    return input.sources.map((source, index) => {
      if (!source || typeof source.title !== 'string' || !source.title.trim() || source.title.length > 240 ||
          typeof source.url !== 'string' || source.url.length > 2048 ||
          typeof source.content !== 'string' || !source.content.trim() || source.content.length > 6_000 ||
          (source.publishedDate !== null && (typeof source.publishedDate !== 'string' || Number.isNaN(new Date(source.publishedDate).getTime()))) ||
          (source.retrievedByProviders !== undefined && (!Array.isArray(source.retrievedByProviders) ||
            source.retrievedByProviders.length > 8 || source.retrievedByProviders.some((id: string) =>
              typeof id !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,79}$/i.test(id))))) {
        throw new Error(`Research source ${index + 1} is malformed.`);
      }
      let parsed: URL;
      try { parsed = new URL(source.url); } catch { throw new Error(`Research source ${index + 1} has an invalid URL.`); }
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
        throw new Error(`Research source ${index + 1} has an unsafe URL.`);
      }
      return {
        title: source.title.trim(),
        url: source.url,
        publisherDomain: parsed.hostname.toLowerCase().replace(/^www\./, ''),
        publishedAt: source.publishedDate === null ? null : new Date(source.publishedDate).toISOString(),
        contentSha256: createHash('sha256').update(source.content).digest('hex'),
        retrievedByProviders: [...new Set(source.retrievedByProviders ?? [])].sort(),
      };
    }).sort((a, b) => a.url.localeCompare(b.url));
  })();
  const claims = input.claims.map((claim, index) => {
    if (!claim || typeof claim.claim !== 'string' || !claim.claim.trim() ||
        !['corroborated', 'conflicted', 'insufficient'].includes(claim.assessment) ||
        !['low', 'moderate', 'high'].includes(claim.confidence) ||
        !Array.isArray(claim.supportingSources) || !Array.isArray(claim.contradictingSources) ||
        !Array.isArray(claim.supportingSourceUrls) || !Array.isArray(claim.contradictingSourceUrls) ||
        !Array.isArray(claim.reasons)) {
      throw new Error(`Research claim ${index + 1} is malformed.`);
    }
    const reconciliation = claim.reconciliation;
    if (reconciliation) {
      const validAssertionId = (id: unknown) => typeof id === 'string' && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(id);
      if (!Array.isArray(reconciliation.acceptedAssertionIds) || reconciliation.acceptedAssertionIds.length > 100 ||
          !Array.isArray(reconciliation.rejectedAssertionIds) || reconciliation.rejectedAssertionIds.length > 100 ||
          !Array.isArray(reconciliation.comparisons) || reconciliation.comparisons.length > 495 ||
          reconciliation.acceptedAssertionIds.some((id: string) => !validAssertionId(id)) ||
          reconciliation.rejectedAssertionIds.some((id: string) => !validAssertionId(id)) ||
          reconciliation.acceptedAssertionIds.length + reconciliation.rejectedAssertionIds.length > 100 ||
          new Set(reconciliation.acceptedAssertionIds).size !== reconciliation.acceptedAssertionIds.length ||
          new Set(reconciliation.rejectedAssertionIds).size !== reconciliation.rejectedAssertionIds.length ||
          reconciliation.acceptedAssertionIds.some((id: string) => reconciliation.rejectedAssertionIds.includes(id)) ||
          reconciliation.comparisons.some((item: NonNullable<FactVerificationResult['reconciliation']>['comparisons'][number]) => !item ||
            !validAssertionId(item.leftAssertionId) || !validAssertionId(item.rightAssertionId) ||
            item.leftAssertionId === item.rightAssertionId ||
            !['contradiction_candidate','value_disagreement_candidate','directionally_consistent','not_comparable'].includes(item.status) ||
            (item.identityFingerprint !== undefined && (typeof item.identityFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(item.identityFingerprint))) ||
            typeof item.reason !== 'string' || !item.reason.trim() || item.reason.length > 500) ||
          !Number.isInteger(reconciliation.unresolvedCount) || reconciliation.unresolvedCount < 0 ||
          reconciliation.unresolvedCount !== reconciliation.comparisons.filter((item: NonNullable<FactVerificationResult['reconciliation']>['comparisons'][number]) =>
            item.status === 'contradiction_candidate' || item.status === 'value_disagreement_candidate' || item.status === 'not_comparable').length ||
          typeof reconciliation.disclaimer !== 'string' || !reconciliation.disclaimer.trim() ||
          reconciliation.disclaimer.length > 1_000) {
        throw new Error(`Research claim ${index + 1} has malformed or oversized reconciliation metadata.`);
      }
    }
    return {
      claim: claim.claim.slice(0, 2_000),
      assessment: claim.assessment,
      confidence: claim.confidence,
      supportingSources: [...new Set(claim.supportingSources)].slice(0, 20),
      contradictingSources: [...new Set(claim.contradictingSources)].slice(0, 20),
      supportingSourceUrls: [...new Set(claim.supportingSourceUrls)].filter(url => typeof url === 'string' && /^https?:\/\//i.test(url)).slice(0, 20),
      contradictingSourceUrls: [...new Set(claim.contradictingSourceUrls)].filter(url => typeof url === 'string' && /^https?:\/\//i.test(url)).slice(0, 20),
      independentSourceCount: Math.max(0, Math.min(100, Math.floor(claim.independentSourceCount))),
      staleSourceCount: Math.max(0, Math.min(100, Math.floor(claim.staleSourceCount))),
      reasons: claim.reasons.slice(0, 10).map((reason: string) => String(reason).slice(0, 500)),
      ...(claim.reconciliation ? { reconciliation: {
        acceptedAssertionIds: [...claim.reconciliation.acceptedAssertionIds],
        rejectedAssertionIds: [...claim.reconciliation.rejectedAssertionIds],
        comparisons: claim.reconciliation.comparisons.map((item: NonNullable<FactVerificationResult['reconciliation']>['comparisons'][number]) => ({
          leftAssertionId: item.leftAssertionId.slice(0, 80),
          rightAssertionId: item.rightAssertionId.slice(0, 80),
          ...(item.identityFingerprint ? { identityFingerprint: item.identityFingerprint } : {}),
          status: item.status,
          reason: item.reason.slice(0, 500),
        })),
        unresolvedCount: Math.max(0, Math.min(4950, Math.floor(claim.reconciliation.unresolvedCount))),
        disclaimer: String(claim.reconciliation.disclaimer).slice(0, 1_000),
      } } : {}),
      contextualEvidence: (claim.contextualEvidence ?? []).filter((context: FactVerificationResult['contextualEvidence'][number]) =>
        context && typeof context.sourceUrl === 'string' && context.sourceUrl.length <= 2_048 &&
        typeof context.evidenceQuote === 'string' && context.evidenceQuote.length >= 12 && context.evidenceQuote.length <= 1_000 &&
        typeof context.contextBefore === 'string' && context.contextBefore.length <= 400 &&
        typeof context.contextAfter === 'string' && context.contextAfter.length <= 400 &&
        Array.isArray(context.contextFlags) && context.contextFlags.length <= 4 &&
        context.contextFlags.every((flag: FactVerificationResult['contextualEvidence'][number]['contextFlags'][number]) => ['nearby_negation','qualification','uncertainty','exception_or_contrast'].includes(flag)) &&
        (claim.supportingSourceUrls.includes(context.sourceUrl) || claim.contradictingSourceUrls.includes(context.sourceUrl))
      ).slice(0, 20).map((context: FactVerificationResult['contextualEvidence'][number]) => ({
        sourceUrl: context.sourceUrl,
        evidenceQuote: context.evidenceQuote,
        contextBefore: context.contextBefore,
        contextAfter: context.contextAfter,
        contextFlags: [...context.contextFlags],
      })),
    };
  });
  const summary = {
    recordType: 'research_evidence_review',
    retrievalSummary: normalizeRetrievalSummary(input.retrievalSummary),
    topic,
    reviewedAt: createdAt.toISOString(),
    sourceManifest,
    interpretation: 'Research notes are evidence assessments, not guarantees. Conflicted and insufficient claims remain unresolved.',
    claims,
  };
  const verifiedCount = claims.filter(claim => claim.assessment === 'corroborated').length;
  const unresolvedCount = claims.filter(claim => claim.assessment !== 'corroborated' ||
    (claim.reconciliation?.unresolvedCount ?? 0) > 0).length;
  return {
    id,
    category: 'lesson',
    area: 'knowledge_experience',
    title: `Research review: ${topic}`.slice(0, 240),
    content: JSON.stringify(summary),
    outcome: verifiedCount > 0 && unresolvedCount === 0 ? 'insight' : 'correction',
    tags: ['research', 'evidence-review', 'phase-6', ...new Set(claims.map(claim => claim.assessment))].slice(0, 30),
    createdAt: createdAt.toISOString(),
  };
}
