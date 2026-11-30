import { createHash } from 'node:crypto';
import { reconcileResearchAssertions, type ResearchAssertion } from './researchClaimReconciliation.ts';
import type { MemoryEntry } from './types.ts';
import type { ResearchSource } from './liveResearch.ts';
import { verifyResearchClaim, type FactVerificationResult, type ResearchContextEvidence } from './researchEvidence.ts';
import { resolveResearchPublisherIdentity } from './researchPublisherRegistry.ts';
import { buildResearchMemoryEntry, createResearchMemoryId, type ResearchRetrievalSummary } from './researchMemory.ts';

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


const RESEARCH_STOP_WORDS = new Set([
  'a','an','and','are','as','at','be','by','for','from','in','into','is','it','of','on','or','that','the','their','this','to','was','were','with',
]);
function evidenceToken(token: string): string {
  const lower = token.toLowerCase();
  if (lower.length > 5 && lower.endsWith('ies')) return lower.slice(0, -3) + 'y';
  if (lower.length > 5 && lower.endsWith('ing')) return lower.slice(0, -3);
  if (lower.length > 4 && lower.endsWith('ed')) return lower.slice(0, -2);
  if (lower.length > 4 && lower.endsWith('es')) return lower.slice(0, -2);
  if (lower.length > 3 && lower.endsWith('s')) return lower.slice(0, -1);
  return lower;
}
/**
 * Conservative lexical relevance gate only. Token overlap cannot establish
 * entailment, polarity, causality, or whether omitted context reverses meaning.
 */
function quoteHasClaimTerms(claim: string, quote: string): boolean {
  const terms = [...new Set(claim.toLowerCase().match(/[a-z0-9]+/g)
    ?.map(evidenceToken).filter(token => token.length > 1 && !RESEARCH_STOP_WORDS.has(token)) ?? [])];
  if (terms.length === 0) return false;
  const quoteTerms = new Set((quote.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(evidenceToken));
  const matched = terms.filter(term => quoteTerms.has(term)).length;
  return matched >= Math.max(1, Math.ceil(terms.length * 0.5));
}


const RESEARCH_NEGATION_TERMS = new Set([
  'not','no','never','neither','nor','none','cannot','cant','isnt','arent','wasnt','werent','doesnt','didnt','wont','wouldnt','couldnt','shouldnt','without','lack','lacks','lacking','failed','fails','declined','decreased','fell','falling','rejected',
]);
function hasExplicitNegation(value: string): boolean {
  return (value.toLowerCase().match(/[a-z]+/g) ?? [])
    .map(evidenceToken).some(token => RESEARCH_NEGATION_TERMS.has(token));
}
/**
 * Conservative stance consistency check. This catches explicit polarity
 * reversals, not subtle scope, sarcasm, double-negation, or semantic entailment.
 */
function annotationMatchesExplicitPolarity(
  claim: string,
  quote: string,
  supportsClaim: boolean,
  contradictsClaim: boolean,
): boolean {
  if (supportsClaim === contradictsClaim) return false;
  const samePolarity = hasExplicitNegation(claim) === hasExplicitNegation(quote);
  return samePolarity ? supportsClaim : contradictsClaim;
}

const MAX_CONTEXT_CHARS = 400;

/** Extracts bounded verbatim context around one uniquely occurring quote. */
function extractSourceContext(source: ResearchSource, quote: string): ResearchContextEvidence | null {
  const start = source.content.indexOf(quote);
  if (start < 0 || source.content.indexOf(quote, start + 1) !== -1) return null;
  const end = start + quote.length;
  const contextBefore = source.content.slice(Math.max(0, start - MAX_CONTEXT_CHARS), start);
  const contextAfter = source.content.slice(end, Math.min(source.content.length, end + MAX_CONTEXT_CHARS));
  const surrounding = `${contextBefore} ${contextAfter}`.toLowerCase();
  const contextFlags: ResearchContextEvidence['contextFlags'] = [];
  if (/\b(not|no|never|without|cannot|neither|nor)\b/.test(surrounding)) contextFlags.push('nearby_negation');
  if (/\b(only|except|unless|however|although|but|subject to|excluding)\b/.test(surrounding)) contextFlags.push('exception_or_contrast');
  if (/\b(preliminary|estimated?|approximate|limited|conditional|qualified|sample)\b/.test(surrounding)) contextFlags.push('qualification');
  if (/\b(may|might|could|possibly|potentially|uncertain|unconfirmed|reportedly|allegedly)\b/.test(surrounding)) contextFlags.push('uncertainty');
  return { sourceUrl: source.url, evidenceQuote: quote, contextBefore, contextAfter, contextFlags };
}

export interface ResearchReviewResult {
  topic: string;
  claims: FactVerificationResult[];
  memoryEntry: MemoryEntry;
  sourceCount: number;
  retrievalSummary: ResearchRetrievalSummary | null;
}

/**
 * Validates model-extracted claim/evidence annotations against the exact
 * retrieved source set, then performs deterministic evidence triage.
 * The annotations are untrusted assessments, not proof that a page supports
 * a claim. Verbatim quote and lexical-overlap gates reject obvious mismatches,
 * but cannot establish semantic entailment or resolve subtle negation scope and omitted context.
 */
export function buildLiveResearchReview(input: {
  id: string;
  topic: string;
  createdAt: string;
  candidates: unknown;
  sources: readonly ResearchSource[];
  retrievalSummary?: ResearchRetrievalSummary;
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
    const contextualEvidence: ResearchContextEvidence[] = [];
    const evidence = record.evidence.flatMap(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
      const annotation = item as Record<string, unknown>;
      if (typeof annotation.sourceUrl !== 'string' || typeof annotation.evidenceQuote !== 'string') return [];
      const source = sourceByUrl.get(annotation.sourceUrl);
      const quote = annotation.evidenceQuote.trim();
      // A model annotation is eligible only when its quoted passage is present
      // verbatim in the retrieved extract; URL attribution alone is insufficient.
      if (!source || quote.length < 12 || quote.length > 1_000 || !source.content.includes(quote) ||
          !quoteHasClaimTerms(record.claim as string, quote) ||
          typeof annotation.supportsClaim !== 'boolean' ||
          typeof annotation.contradictsClaim !== 'boolean' ||
          !annotationMatchesExplicitPolarity(
            record.claim as string, quote, annotation.supportsClaim, annotation.contradictsClaim,
          ) ||
          !Number.isFinite(annotation.relevance) ||
          (annotation.relevance as number) < 0 || (annotation.relevance as number) > 1) return [];
      const context = extractSourceContext(source, quote);
      if (context) contextualEvidence.push(context);
      const publisherIdentity = resolveResearchPublisherIdentity(source.url);
      return [{
        sourceUrl: source.url,
        publishedAt: source.publishedDate,
        supportsClaim: annotation.supportsClaim,
        contradictsClaim: annotation.contradictsClaim,
        relevance: annotation.relevance as number,
        contentFingerprint: createHash('sha256').update(source.content.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex'),
        ...(publisherIdentity ? { publisherIdentity } : {}),
      }];
    });
    const verified = verifyResearchClaim({ claim: record.claim, evidence });
    let reconciliation: ReturnType<typeof reconcileResearchAssertions> | undefined;
    if (Array.isArray(record.reconciliationAssertions) && record.reconciliationAssertions.length > 0) {
      if (record.reconciliationAssertions.length > 100) throw new Error(`Research claim ${index + 1} has too many reconciliation assertions.`);
      reconciliation = reconcileResearchAssertions(
        record.reconciliationAssertions as ResearchAssertion[],
        input.sources.map(source => ({ url: source.url, content: source.content })),
      );
    }
    const countedUrls = new Set([...verified.supportingSourceUrls, ...verified.contradictingSourceUrls]);
    return { ...verified, contextualEvidence: contextualEvidence.filter(item => countedUrls.has(item.sourceUrl)), ...(reconciliation ? { reconciliation } : {}) };
  });
  const memoryEntry = buildResearchMemoryEntry({
    id: createResearchMemoryId({ topic: input.topic, createdAt: input.createdAt, sources: input.sources, claims, retrievalSummary: input.retrievalSummary }),
    topic: input.topic,
    createdAt: input.createdAt,
    claims,
    sources: input.sources,
    retrievalSummary: input.retrievalSummary,
  });
  return { topic: input.topic.trim(), claims, memoryEntry, sourceCount: sourceByUrl.size, retrievalSummary: input.retrievalSummary ?? null };
}
