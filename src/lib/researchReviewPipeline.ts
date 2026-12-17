import type { MemoryEntry } from './types.ts';
import type { ResearchSource } from './liveResearch.ts';

export type ResearchClaimAssessment = 'corroborated' | 'contested' | 'single_source' | 'unsupported';

export interface ReviewedResearchClaim {
  claim: string;
  assessment: ResearchClaimAssessment;
  supportingSources: string[];
  contradictingSources: string[];
  rationale: string;
}

export interface ResearchReviewResult {
  id: string;
  topic: string;
  createdAt: string;
  claims: ReviewedResearchClaim[];
  sources: ResearchSource[];
  limitations: string[];
  memoryEntry: MemoryEntry;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Deterministically checks model-supplied claim annotations against the exact
 * source URLs retrieved for this review. It does not independently prove that
 * a page is authoritative or that its content supports a claim; the assessment
 * records the supplied annotations and keeps that limitation explicit.
 */
export function buildLiveResearchReview(input: {
  id: string;
  topic: string;
  createdAt: string;
  candidates: unknown;
  sources: readonly ResearchSource[];
}): ResearchReviewResult {
  if (typeof input.id !== 'string' || !input.id.trim() || input.id.length > 160 ||
      typeof input.topic !== 'string' || !input.topic.trim() || input.topic.length > 500 ||
      typeof input.createdAt !== 'string' || !Number.isFinite(Date.parse(input.createdAt))) {
    throw new Error('Research review identity, topic or timestamp is invalid.');
  }
  if (!Array.isArray(input.candidates) || input.candidates.length < 1 || input.candidates.length > 50) {
    throw new Error('Research review requires 1–50 structured claim annotations.');
  }
  if (!Array.isArray(input.sources) || input.sources.length < 1 || input.sources.length > 20) {
    throw new Error('Research review requires 1–20 retrieved sources.');
  }

  const sources = input.sources.map(source => {
    if (!source || typeof source.title !== 'string' || !source.title.trim() ||
        typeof source.content !== 'string' || !source.content.trim() ||
        typeof source.url !== 'string' || source.url.length > 2048) {
      throw new Error('Research source record is malformed.');
    }
    const url = new URL(source.url);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('Research source URL is not an acceptable public HTTP(S) URL.');
    }
    return { ...source, url: url.toString() };
  });
  const sourceByUrl = new Map(sources.map(source => [source.url, source]));
  const claims: ReviewedResearchClaim[] = input.candidates.map((candidate, index) => {
    if (!isRecord(candidate) || typeof candidate.claim !== 'string' ||
        !candidate.claim.trim() || candidate.claim.trim().length > 1200 ||
        !Array.isArray(candidate.evidence) || candidate.evidence.length > 20) {
      throw new Error(`Research claim annotation ${index + 1} is malformed.`);
    }
    const supporting = new Set<string>();
    const contradicting = new Set<string>();
    for (const item of candidate.evidence) {
      if (!isRecord(item) || typeof item.sourceUrl !== 'string' ||
          typeof item.supportsClaim !== 'boolean' || typeof item.contradictsClaim !== 'boolean' ||
          item.supportsClaim === item.contradictsClaim ||
          typeof item.relevance !== 'number' || !Number.isFinite(item.relevance) ||
          item.relevance < 0 || item.relevance > 1) {
        throw new Error(`Research evidence annotation for claim ${index + 1} is malformed.`);
      }
      const matched = sourceByUrl.get(item.sourceUrl);
      if (!matched) continue;
      if (item.relevance < 0.65) continue;
      if (item.supportsClaim) supporting.add(matched.url);
      if (item.contradictsClaim) contradicting.add(matched.url);
    }
    const assessment: ResearchClaimAssessment = contradicting.size > 0
      ? 'contested'
      : supporting.size >= 2
        ? 'corroborated'
        : supporting.size === 1
          ? 'single_source'
          : 'unsupported';
    const rationale = assessment === 'corroborated'
      ? 'At least two retrieved sources were annotated as supporting this claim; human source and claim review is still required.'
      : assessment === 'contested'
        ? 'At least one retrieved source was annotated as contradicting this claim; resolve the conflict before relying on it.'
        : assessment === 'single_source'
          ? 'Only one retrieved source was annotated as supporting this claim; independent corroboration is absent.'
          : 'No sufficiently relevant annotation matched the retrieved source set.';
    return {
      claim: candidate.claim.trim(),
      assessment,
      supportingSources: [...supporting],
      contradictingSources: [...contradicting],
      rationale,
    };
  });

  const summary = claims.map((claim, index) =>
    `${index + 1}. [${claim.assessment}] ${claim.claim}\n   ${claim.rationale}`,
  ).join('\n');
  const memoryEntry: MemoryEntry = {
    id: input.id,
    category: 'lesson',
    area: 'knowledge_experience',
    title: `Research review: ${input.topic.trim().slice(0, 120)}`,
    content: [
      `Topic: ${input.topic.trim()}`,
      'This is a structured review of retrieved source material and model-supplied annotations, not independently verified truth.',
      summary,
      `Retrieved sources: ${sources.length}.`,
    ].join('\n\n'),
    outcome: 'insight',
    tags: ['research-review', 'source-evidence', 'owner-review-required'],
    createdAt: new Date(input.createdAt).toISOString(),
  };
  return {
    id: input.id,
    topic: input.topic.trim(),
    createdAt: new Date(input.createdAt).toISOString(),
    claims,
    sources,
    limitations: [
      'Claim support and contradiction flags are model-supplied annotations, not independent proof.',
      'Retrieved URLs and excerpts have not been independently authenticated or fact-checked by this assessment.',
      'Owner review is required before a claim is used for a consequential decision or external publication.',
    ],
    memoryEntry,
  };
}
