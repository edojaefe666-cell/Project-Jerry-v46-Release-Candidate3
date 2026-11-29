import { createHash } from 'node:crypto';
import type { MemoryEntry } from './types.ts';
import type { FactVerificationResult } from './researchEvidence.ts';

export function createResearchMemoryId(input: {
  topic: string;
  sources: readonly { url: string; publishedDate?: string; content: string }[];
  claims: readonly FactVerificationResult[];
}): string {
  const topic = input.topic.trim().toLocaleLowerCase().replace(/\\s+/g, ' ');
  if (!topic || input.sources.length < 1 || input.sources.length > 5) {
    throw new Error('Research identity requires a topic and 1–5 sources.');
  }
  const sources = input.sources.map(source => ({
    url: source.url,
    publishedDate: source.publishedDate ?? null,
    contentSha256: createHash('sha256').update(source.content).digest('hex'),
  })).sort((a, b) => a.url.localeCompare(b.url));
  const claims = input.claims.map(claim => ({
    claim: claim.claim.trim(),
    assessment: claim.assessment,
    confidence: claim.confidence,
    supportingSourceUrls: [...claim.supportingSourceUrls].sort(),
    contradictingSourceUrls: [...claim.contradictingSourceUrls].sort(),
    reasons: [...claim.reasons].sort(),
  })).sort((a, b) => a.claim.localeCompare(b.claim));
  const digest = createHash('sha256')
    .update(JSON.stringify({ topic, sources, claims }))
    .digest('hex');
  return `research-${digest}`;
}

export interface ResearchMemoryInput {
  id: string;
  topic: string;
  createdAt: string;
  claims: readonly FactVerificationResult[];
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
  const claims = input.claims.map((claim, index) => {
    if (!claim || typeof claim.claim !== 'string' || !claim.claim.trim() ||
        !['corroborated', 'conflicted', 'insufficient'].includes(claim.assessment) ||
        !['low', 'moderate', 'high'].includes(claim.confidence) ||
        !Array.isArray(claim.supportingSources) || !Array.isArray(claim.contradictingSources) ||
        !Array.isArray(claim.supportingSourceUrls) || !Array.isArray(claim.contradictingSourceUrls) ||
        !Array.isArray(claim.reasons)) {
      throw new Error(`Research claim ${index + 1} is malformed.`);
    }
    return {
      claim: claim.claim.slice(0, 2_000),
      assessment: claim.assessment,
      confidence: claim.confidence,
      supportingSources: [...new Set(claim.supportingSources)].slice(0, 20),
      contradictingSources: [...new Set(claim.contradictingSources)].slice(0, 20),
      supportingSourceUrls: [...new Set(claim.supportingSourceUrls)].filter(url => typeof url === 'string' && /^https?:\\/\\//i.test(url)).slice(0, 20),
      contradictingSourceUrls: [...new Set(claim.contradictingSourceUrls)].filter(url => typeof url === 'string' && /^https?:\\/\\//i.test(url)).slice(0, 20),
      independentSourceCount: Math.max(0, Math.min(100, Math.floor(claim.independentSourceCount))),
      staleSourceCount: Math.max(0, Math.min(100, Math.floor(claim.staleSourceCount))),
      reasons: claim.reasons.slice(0, 10).map(reason => String(reason).slice(0, 500)),
    };
  });
  const summary = {
    recordType: 'research_evidence_review',
    topic,
    reviewedAt: createdAt.toISOString(),
    interpretation: 'Research notes are evidence assessments, not guarantees. Conflicted and insufficient claims remain unresolved.',
    claims,
  };
  const verifiedCount = claims.filter(claim => claim.assessment === 'corroborated').length;
  const unresolvedCount = claims.length - verifiedCount;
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
