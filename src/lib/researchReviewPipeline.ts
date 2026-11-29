import type { MemoryEntry } from './types.ts';
import type { ResearchSource } from './liveResearch.ts';
import { verifyResearchClaim, type FactVerificationResult } from './researchEvidence.ts';
import { buildResearchMemoryEntry, createResearchMemoryId } from './researchMemory.ts';

export interface ResearchReviewCandidate {
  claim: string;
  evidence: Array<{
    sourceUrl: string;
    evidenceQuote: string;
    supportsClaim: boolean;
    contradictsClaim: boolean;
    relevance: number;
  }>;
}

export interface ResearchReviewResult {
  topic: string;
  claims: FactVerificationResult[];
  memoryEntry: MemoryEntry;
  sourceCount: number;
}

/**
 * Validates model-extracted claim/evidence annotations against the exact
 * retrieved source set, then performs deterministic evidence triage.
 * The annotations are untrusted assessments, not proof that a page supports
 * a claim; stored reviews retain that limitation and all unresolved outcomes.
 */
export function buildLiveResearchReview(input: {
  id: string;
  topic: string;
  createdAt: string;
  candidates: unknown;
  sources: readonly ResearchSource[];
}): ResearchReviewResult {
  if (!Array.isArray(input.candidates) || input.candidates.length < 1 || input.candidates.length > 50) {
    throw new Error('Research review requires 1–50 candidate claims.');
  }
  if (!Array.isArray(input.sources) || input.sources.length < 1 || input.sources.length > 5) {
    throw new Error('Research review requires 1–5 retrieved sources.');
  }
  const sourceByUrl = new Map<string, ResearchSource>(input.sources.map(source => [source.url, source] as const));
  const claims = input.candidates.map((candidate, index) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      throw new Error(`Research claim ${index + 1} is malformed.`);
    }
    const record = candidate as Record<string, unknown>;
    if (typeof record.claim !== 'string' || !record.claim.trim() || record.claim.length > 2_000 ||
        !Array.isArray(record.evidence) || record.evidence.length > 20) {
      throw new Error(`Research claim ${index + 1} is malformed.`);
    }
    const evidence = record.evidence.flatMap(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
      const annotation = item as Record<string, unknown>;
      if (typeof annotation.sourceUrl !== 'string' || typeof annotation.evidenceQuote !== 'string') return [];
      const source = sourceByUrl.get(annotation.sourceUrl);
      const quote = annotation.evidenceQuote.trim();
      // A model annotation is eligible only when its quoted passage is present
      // verbatim in the retrieved extract; URL attribution alone is insufficient.
      if (!source || quote.length < 12 || quote.length > 1_000 || !source.content.includes(quote) ||
          typeof annotation.supportsClaim !== 'boolean' ||
          typeof annotation.contradictsClaim !== 'boolean' ||
          !Number.isFinite(annotation.relevance) ||
          (annotation.relevance as number) < 0 || (annotation.relevance as number) > 1) return [];
      return [{
        sourceUrl: source.url,
        publishedAt: source.publishedDate,
        supportsClaim: annotation.supportsClaim,
        contradictsClaim: annotation.contradictsClaim,
        relevance: annotation.relevance as number,
      }];
    });
    return verifyResearchClaim({ claim: record.claim, evidence });
  });
  const memoryEntry = buildResearchMemoryEntry({
    id: createResearchMemoryId({ topic: input.topic, createdAt: input.createdAt, sources: input.sources, claims }),
    topic: input.topic,
    createdAt: input.createdAt,
    claims,
    sources: input.sources,
  });
  return { topic: input.topic.trim(), claims, memoryEntry, sourceCount: sourceByUrl.size };
}
