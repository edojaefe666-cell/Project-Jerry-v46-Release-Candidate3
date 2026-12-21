import { createHash } from 'node:crypto';

export type SponsorshipClaimCategory = 'eligibility' | 'geography' | 'deadline' | 'funding' | 'fees';
export interface SponsorshipClaimCandidate {
  category: SponsorshipClaimCategory;
  excerpt: string;
  startOffset: number;
  endOffset: number;
  reviewStatus: 'human_verification_required';
  verificationStatus: 'not_verified';
}
export interface SponsorshipClaimEvidenceBundle {
  sourceUrl: string;
  fetchedAt: string;
  sourceContentSha256: string;
  extractionMethod: 'deterministic_keyword_sentence_v1';
  candidates: SponsorshipClaimCandidate[];
  categoriesWithoutCandidates: SponsorshipClaimCategory[];
  limitations: string[];
}

const RULES: Array<{ category: SponsorshipClaimCategory; pattern: RegExp }> = [
  { category: 'eligibility', pattern: /\b(eligib|applicant|founder|startup|nonprofit|non-profit|incorporat|revenue requirement|entity type)\w*\b/i },
  { category: 'geography', pattern: /\b(geograph|country|countries|nation|worldwide|global|residen|based in|located in|United States|Nigeria|United Kingdom|Canada|India|Kenya|Ghana|South Africa)\b/i },
  { category: 'deadline', pattern: /\b(deadline|apply by|application closes|closing date|applications close|rolling basis|open until)\b/i },
  { category: 'funding', pattern: /\b(grant|funding|cash award|prize|stipend|credit|in-kind|in kind|investment|award amount)\b/i },
  { category: 'fees', pattern: /\b(fee|fees|cost|charge|payment|matching contribution|co-funding|application charge)\b/i },
];

function htmlToText(source: string): string {
  return source
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&').replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/[ \t\r\f]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/**
 * Finds source excerpts worth reviewing. This is deliberately not a fact extractor:
 * every candidate remains unverified until a person checks the official programme terms.
 */
export function extractSponsorshipClaimCandidates(input: {
  sourceUrl: string;
  fetchedAt: string;
  sourceBody: string;
  maxCandidatesPerCategory?: number;
}): SponsorshipClaimEvidenceBundle {
  let url: URL;
  try { url = new URL(input.sourceUrl); } catch { throw new Error('A valid official source URL is required.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Claim evidence requires an HTTPS source URL without credentials.');
  if (!Number.isFinite(Date.parse(input.fetchedAt))) throw new Error('A valid source capture timestamp is required.');
  if (typeof input.sourceBody !== 'string' || !input.sourceBody.trim() || Buffer.byteLength(input.sourceBody, 'utf8') > 256_000) {
    throw new Error('Source body must be non-empty and no larger than 256 KB.');
  }
  const text = htmlToText(input.sourceBody);
  const limit = Math.min(10, Math.max(1, Math.floor(input.maxCandidatesPerCategory ?? 5)));
  const sentences: Array<{ text: string; start: number; end: number }> = [];
  const boundary = /[^.!?\n]+(?:[.!?]+|\n|$)/g;
  for (const match of text.matchAll(boundary)) {
    const raw = match[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const leading = raw.indexOf(trimmed);
    const start = (match.index ?? 0) + leading;
    sentences.push({ text: trimmed, start, end: start + trimmed.length });
  }
  const candidates: SponsorshipClaimCandidate[] = [];
  const categoriesWithoutCandidates: SponsorshipClaimCategory[] = [];
  for (const rule of RULES) {
    const matches = sentences.filter(sentence => rule.pattern.test(sentence.text)).slice(0, limit);
    if (!matches.length) categoriesWithoutCandidates.push(rule.category);
    for (const match of matches) {
      candidates.push({
        category: rule.category,
        excerpt: match.text.slice(0, 500),
        startOffset: match.start,
        endOffset: Math.min(match.end, match.start + 500),
        reviewStatus: 'human_verification_required',
        verificationStatus: 'not_verified',
      });
    }
  }
  return {
    sourceUrl: url.toString(),
    fetchedAt: new Date(input.fetchedAt).toISOString(),
    sourceContentSha256: createHash('sha256').update(input.sourceBody, 'utf8').digest('hex'),
    extractionMethod: 'deterministic_keyword_sentence_v1',
    candidates,
    categoriesWithoutCandidates,
    limitations: [
      'Keyword matches identify excerpts for review; they do not establish that a statement is true, current, complete or applicable to Jerry.',
      'Absence of a match does not mean the programme has no eligibility rules, deadline, funding or fees.',
      'Dates, currencies, amounts, geography and legal eligibility are not normalized or independently verified.',
      'A human reviewer must compare each excerpt with the current official programme terms and record a separate decision.',
    ],
  };
}
