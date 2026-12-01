import type { ResearchSource } from './liveResearch.ts';

export type ClaimKind = 'factual_statement' | 'opinion' | 'estimate' | 'speculation';
export interface ResearchClaim {
  text: string;
  kind: ClaimKind;
  sourceUrl: string;
  sourceTitle: string;
  sourcePriority: 'primary_likely' | 'secondary_or_unknown';
}
export interface ResearchConflict {
  claimA: string;
  claimB: string;
  sourceUrls: string[];
  reason: 'opposing_polarity_similar_wording';
}
export interface ResearchAnalysis {
  claims: ResearchClaim[];
  conflicts: ResearchConflict[];
  sourceAssessment: Array<{ url: string; priority: 'primary_likely' | 'secondary_or_unknown'; reason: string }>;
  confidence: { level: 'low' | 'moderate'; score: number; basis: string };
  limitations: string[];
}
const PRIMARY_HOST = /(^|\.)(gov|gov\.ng|edu|edu\.ng|int|who\.int|un\.org|worldbank\.org|imf\.org)$/i;
const OPINION = /\b(i think|in my opinion|arguably|we believe|commentary|editorial)\b/i;
const ESTIMATE = /\b(about|approximately|estimated?|estimate|forecast|projected?|roughly|around|up to|at least|could reach)\b/i;
const SPECULATION = /\b(may|might|could|possibly|perhaps|potentially|speculat|uncertain|unconfirmed|rumou?r)\b/i;
const NEGATION = /\b(no|not|never|none|without|cannot|can't|doesn't|isn't|aren't|won't|failed)\b/i;
function sourcePriority(rawUrl: string): { priority: ResearchClaim['sourcePriority']; reason: string } {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    const parts = host.split('.');
    const suffix = parts.slice(-2).join('.');
    const isPrimary = PRIMARY_HOST.test(suffix) || /(^|\.)(who\.int|un\.org|worldbank\.org|imf\.org)$/.test(host);
    return isPrimary
      ? { priority: 'primary_likely', reason: 'Government, education, or major intergovernmental domain; primary status still requires page-level review.' }
      : { priority: 'secondary_or_unknown', reason: 'Publisher type is not enough to establish primary-source status.' };
  } catch {
    return { priority: 'secondary_or_unknown', reason: 'Source URL could not be classified.' };
  }
}
function classify(text: string): ClaimKind {
  if (OPINION.test(text)) return 'opinion';
  if (ESTIMATE.test(text) || /\b\d+(?:\.\d+)?\s?(%|percent|million|billion|thousand)\b/i.test(text)) return 'estimate';
  if (SPECULATION.test(text)) return 'speculation';
  return 'factual_statement';
}
function sentences(content: string): string[] {
  return content.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/)
    .map((part) => part.trim()).filter((part) => part.length >= 35 && part.length <= 500).slice(0, 12);
}
function overlapKey(text: string): Set<string> {
  return new Set(text.toLowerCase().replace(/\b(no|not|never|none|without|cannot|can't|doesn't|isn't|aren't|won't|failed|the|and|for|with|from|that|this|was|were|are|is|has|have|had)\b/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((word) => word.length > 3));
}
function similarOpposingClaims(a: string, b: string): boolean {
  if (NEGATION.test(a) === NEGATION.test(b)) return false;
  const left = overlapKey(a), right = overlapKey(b);
  if (left.size < 3 || right.size < 3) return false;
  const common = [...left].filter((word) => right.has(word)).length;
  return common / Math.min(left.size, right.size) >= 0.65;
}
/** Deterministic triage only: it extracts statements from snippets, not independently verified facts. */
export function analyzeResearchSources(sources: ResearchSource[]): ResearchAnalysis {
  if (!Array.isArray(sources) || sources.length > 25) throw new Error('Research analysis accepts at most 25 sources.');
  const claims: ResearchClaim[] = [];
  const sourceAssessment = [];
  for (const source of sources) {
    if (!source || typeof source.title !== 'string' || typeof source.content !== 'string' ||
        typeof source.url !== 'string' || !/^https?:\/\//i.test(source.url)) continue;
    const priority = sourcePriority(source.url);
    sourceAssessment.push({ url: source.url, ...priority });
    if (claims.length >= 40) continue;
    for (const text of sentences(source.content)) {
      claims.push({ text, kind: classify(text), sourceUrl: source.url, sourceTitle: source.title.slice(0, 240), sourcePriority: priority.priority });
      if (claims.length >= 40) break;
    }
  }
  const conflicts: ResearchConflict[] = [];
  for (let i = 0; i < claims.length && conflicts.length < 10; i++) {
    for (let j = i + 1; j < claims.length && conflicts.length < 10; j++) {
      if (claims[i].sourceUrl !== claims[j].sourceUrl && similarOpposingClaims(claims[i].text, claims[j].text)) {
        conflicts.push({
          claimA: claims[i].text, claimB: claims[j].text,
          sourceUrls: [claims[i].sourceUrl, claims[j].sourceUrl],
          reason: 'opposing_polarity_similar_wording',
        });
      }
    }
  }
  const primaryCount = sourceAssessment.filter((source) => source.priority === 'primary_likely').length;
  const score = sources.length === 0 ? 0 : Math.min(55, 15 + sources.length * 5 + primaryCount * 5);
  return {
    claims, conflicts, sourceAssessment,
    confidence: {
      level: score >= 40 ? 'moderate' : 'low',
      score,
      basis: 'Heuristic evidence-coverage indicator based on source count and likely primary-source domains; it is not a probability that any claim is true.',
    },
    limitations: [
      'Claims are extracted from search-result snippets and may omit context.',
      'A factual-statement label describes wording, not truth or independent verification.',
      'Primary-source ranking is domain-based and must be confirmed by inspecting the page.',
      'Conflict detection is a lexical heuristic and can miss contradictions or flag false positives.',
    ],
  };
}
