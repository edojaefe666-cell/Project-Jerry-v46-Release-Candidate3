export interface ExtractedPrimaryText {
  title: string | null;
  description: string | null;
  canonicalUrl: string | null;
  text: string;
  wordCount: number;
  truncated: boolean;
}

function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–',
    mdash: '—', hellip: '…', copy: '©', reg: '®',
  };
  return value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,31});/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const hex = entity[1]?.toLowerCase() === 'x';
      const number = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isFinite(number) || number <= 0 || number > 0x10ffff || (number >= 0xd800 && number <= 0xdfff)) return ' ';
      return String.fromCodePoint(number);
    }
    return named[entity.toLowerCase()] ?? ' ';
  });
}

function attribute(tag: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = `(?:^|\\s)${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`;
  const match = tag.match(new RegExp(pattern, 'i'));
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3] ?? '').trim() || null : null;
}

function cleanText(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, ' '))
    .replace(/[\t\r\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Extracts bounded visible text only; no scripts, styles, embedded resources or code are executed. */
export function extractPrimaryText(
  html: string,
  finalUrl: string,
  maxCharacters = 40_000,
): ExtractedPrimaryText {
  if (typeof html !== 'string' || Buffer.byteLength(html, 'utf8') > 512_000) {
    throw new Error('Primary source HTML exceeds the extraction input limit.');
  }
  const limit = Math.min(40_000, Math.max(1_000, Math.floor(maxCharacters)));
  let title: string | null = null;
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  if (titleMatch) title = cleanText(titleMatch[1]).slice(0, 300) || null;
  let description: string | null = null;
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const name = (attribute(tag, 'name') ?? attribute(tag, 'property') ?? '').toLowerCase();
    if (['description', 'og:description', 'twitter:description'].includes(name)) {
      description = attribute(tag, 'content')?.slice(0, 1000) ?? null;
      if (description) break;
    }
  }
  let canonicalUrl: string | null = null;
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const rel = (attribute(tag, 'rel') ?? '').toLowerCase().split(/\s+/);
    const href = attribute(tag, 'href');
    if (rel.includes('canonical') && href) {
      try {
        const candidate = new URL(href, finalUrl);
        if (candidate.protocol === 'https:' && !candidate.username && !candidate.password) canonicalUrl = candidate.toString();
      } catch { /* Ignore malformed canonical metadata. */ }
      if (canonicalUrl) break;
    }
  }
  const withoutHidden = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|canvas|iframe|object|form|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(script|style|noscript|template|svg|canvas|iframe|object|form|nav|footer|header)\b[^>]*\/?>/gi, ' ')
    .replace(/<(br|p|div|section|article|main|h[1-6]|li|tr|blockquote|pre)\b[^>]*>/gi, '\n')
    .replace(/<\/(p|div|section|article|main|h[1-6]|li|tr|blockquote|pre)\s*>/gi, '\n');
  const text = cleanText(withoutHidden).slice(0, limit);
  return {
    title, description, canonicalUrl, text,
    wordCount: text ? text.split(/\s+/).length : 0,
    truncated: cleanText(withoutHidden).length > limit,
  };
}

export type ClaimTextAssessment = {
  status: 'text_overlap_only' | 'not_found_in_extracted_text' | 'insufficient_text';
  overlap: number;
  matchedTerms: string[];
  missingTerms: string[];
  caveat: string;
};

function tokens(value: string): Set<string> {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were',
    'has', 'have', 'into', 'about',
  ]);
  const matches = value.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  return new Set(matches.filter((term) => !stopWords.has(term)));
}

/** Lexical comparison only; never asserts entailment, truth, or factual verification. */
export function compareLeadWithPrimaryText(lead: string, extractedText: string): ClaimTextAssessment {
  const claimTerms = tokens(lead);
  const documentTerms = tokens(extractedText);
  if (documentTerms.size < 8 || claimTerms.size < 2) {
    return { status: 'insufficient_text', overlap: 0, matchedTerms: [], missingTerms: [...claimTerms],
      caveat: 'Too little extracted text for even a preliminary lexical comparison.' };
  }
  const matchedTerms = [...claimTerms].filter((term) => documentTerms.has(term));
  const missingTerms = [...claimTerms].filter((term) => !documentTerms.has(term));
  const overlap = matchedTerms.length / claimTerms.size;
  return {
    status: overlap >= 0.35 ? 'text_overlap_only' : 'not_found_in_extracted_text',
    overlap: Number(overlap.toFixed(3)), matchedTerms: matchedTerms.slice(0, 40), missingTerms: missingTerms.slice(0, 40),
    caveat: 'Lexical overlap is not evidence of entailment or truth. Human or claim-aware review is still required.',
  };
}
