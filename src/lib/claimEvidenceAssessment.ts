export interface ClaimCandidate {
  id: string;
  text: string;
  originSourceUrl: string;
  originSourceHost: string;
  contextBefore?: string | null;
  contextAfter?: string | null;
  originSourceTitle?: string | null;
  originPublishedDate?: string | null;
  attribution?: string | null;
  reportingYears?: string[];
}
export interface ClaimEvidenceDocument { url: string; host: string; text: string; title?: string | null; canonicalUrl?: string | null; publishedDate?: string | null; fetchedAt?: string | null; }
export interface ClaimEvidenceMatch {
  claimId: string;
  claimText: string;
  sourceUrl: string;
  sourceTitle: string | null;
  canonicalUrl: string | null;
  sourcePublishedDate: string | null;
  sourceFetchedAt: string | null;
  claimAttribution: string | null;
  evidenceAttribution: string | null;
  claimReportingYears: string[];
  evidenceReportingYears: string[];
  sourceHost: string;
  status: 'text_overlap_only' | 'no_matching_passage' | 'insufficient_text' | 'potential_conflict';
  overlap: number;
  passage: string | null;
  contextPassage: string | null;
  matchedTerms: string[];
  missingTerms: string[];
  reviewNotes: string[];
}
export interface StructuredClaimAssessment {
  schemaVersion: 3;
  claim: ClaimCandidate;
  status: 'text_overlap_only' | 'no_matching_passage' | 'insufficient_evidence' | 'potential_conflict';
  evidence: ClaimEvidenceMatch[];
  caveat: string;
}
export interface SourceIndependenceAssessment {
  status: 'unknown';
  distinctHostCount: number;
  sharedHostGroups: string[][];
  duplicateContentGroups: number[][];
  caveat: string;
}
const STOP = new Set(['the','and','for','with','from','that','this','are','was','were','has','have','into','about','according','reported','says','said']);
function terms(value: string): Set<string> {
  return new Set((value.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((term) => !STOP.has(term)));
}
function hostOf(value: string): string {
  try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ''); } catch { return 'unknown'; }
}
function sentenceList(value: string): string[] {
  return value.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map((part) => part.trim()).filter((part) => part.length >= 20 && part.length <= 700);
}
function claimId(text: string, index: number): string {
  let hash = 2166136261;
  for (const char of text.toLowerCase()) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return 'claim-' + index + '-' + (hash >>> 0).toString(16);
}
function polarity(value: string): 'negative' | 'positive' | 'unclear' {
  if (/\b(no|not|never|none|neither|without|declined|decreased|fell|rejected|failed|didn't|doesn't|wasn't|weren't)\b/i.test(value)) return 'negative';
  if (/\b(increased|rose|approved|accepted|succeeded|grew|reached|recorded|reported)\b/i.test(value)) return 'positive';
  return 'unclear';
}
function measurementTokens(value: string): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  const pattern = /\b(\d+(?:[.,]\d+)?)\s*(%|percent|million|billion|thousand|usd|eur|gbp|dollars?|euros?|pounds?|mw|gw|kw|km|miles?|kg|tonnes?|tons?|years?)\b/gi;
  for (const match of value.matchAll(pattern)) {
    const rawUnit = match[2].toLowerCase();
    const unit = ({ percent: '%', dollars: 'dollar', euros: 'euro', pounds: 'pound', miles: 'mile', tonnes: 'tonne', tons: 'ton', years: 'year' } as Record<string,string>)[rawUnit] ?? rawUnit;
    const values = result.get(unit) ?? new Set<string>();
    values.add(match[1].replace(',', '.'));
    result.set(unit, values);
  }
  return result;
}
function dateYears(value: string): Set<string> {
  const hasDateContext = /\b(in|during|by|since|as of|for the year|fiscal year|calendar year|on)\b/i.test(value);
  return hasDateContext ? new Set(value.match(/\b(?:19|20)\d{2}\b/g) ?? []) : new Set();
}
function comparableMismatch(claim: string, passage: string): string[] {
  const notes: string[] = [];
  const left = measurementTokens(claim), right = measurementTokens(passage);
  for (const [unit, values] of left) {
    const other = right.get(unit);
    if (other && [...values].some((value) => !other.has(value))) notes.push('Different numeric value for comparable unit: ' + unit);
  }
  const claimYears = dateYears(claim), passageYears = dateYears(passage);
  if (claimYears.size && passageYears.size && [...claimYears].some((year) => !passageYears.has(year))) notes.push('Date or reporting-period year differs; confirm that both statements refer to the same period');
  const claimPolarity = polarity(claim), passagePolarity = polarity(passage);
  if (claimPolarity !== 'unclear' && passagePolarity !== 'unclear' && claimPolarity !== passagePolarity) notes.push('Possible polarity or negation difference; review sentence context');
  return notes;
}
function attributionCue(value: string): string | null {
  const match = value.match(/\b(according to|said|stated|reported|alleged|claimed|estimated|projected|announced|found by|concluded by)\b/i);
  if (!match) return null;
  const cue = match[1].toLowerCase();
  const before = value.slice(0, match.index).trim();
  const after = value.slice((match.index ?? 0) + match[0].length).trim();
  const actor = cue === 'according to' ? after.split(/[,.]/)[0] : before.split(/[,.]/).slice(-1)[0];
  return [actor, cue].filter(Boolean).join(' ').slice(0, 180);
}
function reportingYears(value: string): string[] {
  return [...dateYears(value)].sort();
}
function attributionKind(value: string): string | null {
  return value.match(/\b(according to|said|stated|reported|alleged|claimed|estimated|projected|announced|found by|concluded by)\b/i)?.[1]?.toLowerCase() ?? null;
}
function attributionReview(claim: string, passage: string): string[] {
  const a = attributionCue(claim), b = attributionCue(passage);
  const aKind = attributionKind(claim), bKind = attributionKind(passage);
  const notes: string[] = [];
  if (a && b && a !== b) notes.push('Attribution wording differs (' + a + ' vs ' + b + '); preserve who made the statement and whether it is an allegation, estimate, or finding');
  const allegationKinds = new Set(['alleged', 'claimed']);
  if ((allegationKinds.has(aKind ?? '') && !allegationKinds.has(bKind ?? '')) ||
      (allegationKinds.has(bKind ?? '') && !allegationKinds.has(aKind ?? ''))) {
    notes.push('One passage uses allegation/claim language while the other does not; do not convert an allegation into an established fact');
  }
  return notes;
}
/** Extracts candidate factual sentences with adjacent snippet context; candidates remain unverified. */
export function extractClaimCandidates(sources: readonly { url: string; content: string; title?: string; publishedDate?: string | null }[], maxClaims = 12): ClaimCandidate[] {
  const candidates: ClaimCandidate[] = [], seen = new Set<string>();
  for (const source of sources) {
    const sentences = sentenceList(source.content);
    for (let index = 0; index < sentences.length; index++) {
      const text = sentences[index], normalized = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (terms(text).size < 5 || seen.has(normalized)) continue;
      seen.add(normalized);
      candidates.push({ id: claimId(text, candidates.length), text, originSourceUrl: source.url, originSourceHost: hostOf(source.url),
        contextBefore: sentences[index - 1] ?? null, contextAfter: sentences[index + 1] ?? null,
        originSourceTitle: source.title ?? null, originPublishedDate: source.publishedDate ?? null,
        attribution: attributionCue(text), reportingYears: reportingYears(text) });
      if (candidates.length >= Math.min(20, Math.max(1, maxClaims))) return candidates;
    }
  }
  return candidates;
}
/** Context-window lexical triage only. It does not determine semantic entailment, truth, or falsity. */
export function assessClaimsAgainstSources(claims: readonly ClaimCandidate[], documents: readonly ClaimEvidenceDocument[]): StructuredClaimAssessment[] {
  return claims.map((claim): StructuredClaimAssessment => {
    // Match the exact claim sentence; context is retained for human review, not allowed to inflate the score.
    const claimTerms = terms(claim.text);
    const evidence: ClaimEvidenceMatch[] = documents.map((document) => {
      const passages = sentenceList(document.text);
      if (claimTerms.size < 5 || passages.length === 0) return {
        claimId: claim.id, claimText: claim.text, sourceUrl: document.url, sourceHost: document.host, sourceTitle: document.title ?? null, canonicalUrl: document.canonicalUrl ?? null, sourcePublishedDate: document.publishedDate ?? null, sourceFetchedAt: document.fetchedAt ?? null, claimAttribution: claim.attribution ?? attributionCue(claim.text), evidenceAttribution: null, claimReportingYears: claim.reportingYears ?? reportingYears(claim.text), evidenceReportingYears: [], status: 'insufficient_text', overlap: 0, passage: null, contextPassage: null,
        matchedTerms: [], missingTerms: [...claimTerms].slice(0, 30), reviewNotes: [],
      };
      let best: { index: number; passage: string; overlap: number; matched: string[] } | null = null;
      for (let index = 0; index < passages.length; index++) {
        const passageTerms = terms(passages[index]);
        const matched = [...claimTerms].filter((term) => passageTerms.has(term));
        const overlap = matched.length / claimTerms.size;
        if (!best || overlap > best.overlap) best = { index, passage: passages[index], overlap, matched };
      }
      const bestMatch = best as { index: number; passage: string; overlap: number; matched: string[] } | null;
      if (!bestMatch || bestMatch.overlap < 0.2) return {
        claimId: claim.id, claimText: claim.text, sourceUrl: document.url, sourceHost: document.host, sourceTitle: document.title ?? null, canonicalUrl: document.canonicalUrl ?? null, sourcePublishedDate: document.publishedDate ?? null, sourceFetchedAt: document.fetchedAt ?? null, claimAttribution: claim.attribution ?? attributionCue(claim.text), evidenceAttribution: bestMatch ? attributionCue(bestMatch.passage) : null, claimReportingYears: claim.reportingYears ?? reportingYears(claim.text), evidenceReportingYears: bestMatch ? reportingYears(bestMatch.passage) : [], status: 'no_matching_passage', overlap: Number((bestMatch?.overlap ?? 0).toFixed(3)),
        passage: bestMatch?.passage.slice(0, 500) ?? null, contextPassage: bestMatch ? passages.slice(Math.max(0,bestMatch.index-1), Math.min(passages.length,bestMatch.index+2)).join(' ').slice(0,1200) : null,
        matchedTerms: bestMatch?.matched.slice(0,30) ?? [], missingTerms: [...claimTerms].filter((term) => !bestMatch?.matched.includes(term)).slice(0,30), reviewNotes: [],
      };
      const contextPassage = passages.slice(Math.max(0,bestMatch.index-1), Math.min(passages.length,bestMatch.index+2)).join(' ');
      const reviewNotes = [...comparableMismatch(claim.text, contextPassage), ...attributionReview(claim.text, contextPassage)];
      const status = reviewNotes.some((note) => /Different numeric value|Possible polarity/.test(note)) ? 'potential_conflict' : 'text_overlap_only';
      return { claimId: claim.id, claimText: claim.text, sourceUrl: document.url, sourceHost: document.host, sourceTitle: document.title ?? null, canonicalUrl: document.canonicalUrl ?? null, sourcePublishedDate: document.publishedDate ?? null, sourceFetchedAt: document.fetchedAt ?? null, claimAttribution: claim.attribution ?? attributionCue(claim.text), evidenceAttribution: attributionCue(contextPassage), claimReportingYears: claim.reportingYears ?? reportingYears(claim.text), evidenceReportingYears: reportingYears(contextPassage), status, overlap: Number(bestMatch.overlap.toFixed(3)),
        passage: bestMatch.passage.slice(0,500), contextPassage: contextPassage.slice(0,1200), matchedTerms: bestMatch.matched.slice(0,30),
        missingTerms: [...claimTerms].filter((term) => !best!.matched.includes(term)).slice(0,30), reviewNotes };
    });
    const hasConflict = evidence.some((item) => item.status === 'potential_conflict');
    const hasOverlap = evidence.some((item) => item.status === 'text_overlap_only');
    const status = hasConflict ? 'potential_conflict' : hasOverlap ? 'text_overlap_only' : evidence.some((item) => item.status === 'no_matching_passage') ? 'no_matching_passage' : 'insufficient_evidence';
    return { schemaVersion: 3, claim, status, evidence,
      caveat: 'Context-window lexical triage only. Each evidence record is bound to an exact claim ID/text and source URL/metadata; metadata may be missing or provider-supplied. Adjacent sentences may clarify references but do not establish entailment. Numeric/date/polarity signals are review flags, not proof of contradiction. Attribution cues are heuristic. Missing passages do not disprove claims. Source independence and authenticity are not established.' };
  });
}
/** Domain similarity is a warning signal only; source independence remains unknown. */
export function assessSourceIndependence(documents: readonly { url: string; text: string }[]): SourceIndependenceAssessment {
  const hosts = documents.map((item) => hostOf(item.url));
  const shared = new Map<string, number[]>(), duplicate = new Map<string, number[]>();
  documents.forEach((item,index) => {
    const parts = hosts[index].split('.'), hint = parts.length >= 2 ? parts.slice(-2).join('.') : hosts[index];
    shared.set(hint,[...(shared.get(hint) ?? []),index]);
    const fingerprint = [...terms(item.text)].sort().join(' ');
    if (fingerprint) duplicate.set(fingerprint,[...(duplicate.get(fingerprint) ?? []),index]);
  });
  return { status:'unknown', distinctHostCount:new Set(hosts).size,
    sharedHostGroups:[...shared.entries()].filter(([,group])=>group.length>1).map(([host,group])=>group.map(()=>host)), duplicateContentGroups:[...duplicate.values()].filter((group)=>group.length>1),
    caveat:'Different hostnames do not prove independent ownership. Domain suffix grouping is heuristic, and syndicated or copied material may originate elsewhere. Independence remains unknown without publisher/ownership research.' };
}
