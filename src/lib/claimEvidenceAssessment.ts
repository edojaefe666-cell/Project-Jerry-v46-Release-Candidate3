export interface ClaimCandidate {
  id: string;
  text: string;
  originSourceUrl: string;
  originSourceHost: string;
}
export interface ClaimEvidenceDocument {
  url: string;
  host: string;
  text: string;
}
export interface ClaimEvidenceMatch {
  sourceUrl: string;
  sourceHost: string;
  status: 'text_overlap_only' | 'no_matching_passage' | 'insufficient_text' | 'potential_conflict';
  overlap: number;
  passage: string | null;
  matchedTerms: string[];
  missingTerms: string[];
}
export interface StructuredClaimAssessment {
  schemaVersion: 1;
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
  return value.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map((part) => part.trim()).filter((part) => part.length >= 35 && part.length <= 700);
}
function claimId(text: string, index: number): string {
  let hash = 2166136261;
  for (const char of text.toLowerCase()) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return 'claim-' + index + '-' + (hash >>> 0).toString(16);
}
function isPotentialPolarityConflict(claim: string, passage: string): boolean {
  const negative = /\b(no|not|never|none|neither|without|declined|decreased|fell|rejected|failed)\b/i;
  const positive = /\b(is|are|was|were|has|have|will|increased|rose|approved|accepted|succeeded)\b/i;
  const claimNegative = negative.test(claim);
  const passageNegative = negative.test(passage);
  return claimNegative !== passageNegative && positive.test(claim) && positive.test(passage);
}
function numberTokens(value: string): Set<string> {
  return new Set(value.match(/\b\d+(?:[.,]\d+)?\s?(?:%|percent|million|billion|thousand|usd|eur|gbp)?\b/gi)?.map((item) => item.toLowerCase().replace(/\s+/g, ' ')) ?? []);
}

/** Extracts candidate factual sentences from provider snippets; candidates are not endorsed as facts. */
export function extractClaimCandidates(
  sources: readonly { url: string; content: string }[],
  maxClaims = 12,
): ClaimCandidate[] {
  const candidates: ClaimCandidate[] = [];
  const seen = new Set<string>();
  for (const source of sources) {
    for (const text of sentenceList(source.content)) {
      const normalized = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const words = terms(text);
      if (words.size < 5 || seen.has(normalized)) continue;
      seen.add(normalized);
      candidates.push({ id: claimId(text, candidates.length), text, originSourceUrl: source.url, originSourceHost: hostOf(source.url) });
      if (candidates.length >= Math.min(20, Math.max(1, maxClaims))) return candidates;
    }
  }
  return candidates;
}

/** Claim-to-passage lexical triage. No semantic entailment, truth, or falsity is inferred. */
export function assessClaimsAgainstSources(
  claims: readonly ClaimCandidate[],
  documents: readonly ClaimEvidenceDocument[],
): StructuredClaimAssessment[] {
  return claims.map((claim): StructuredClaimAssessment => {
    const claimTerms = terms(claim.text);
    const claimNumbers = numberTokens(claim.text);
    const evidence: ClaimEvidenceMatch[] = documents.map((document) => {
      const passages = sentenceList(document.text);
      if (claimTerms.size < 5 || passages.length === 0) {
        return { sourceUrl: document.url, sourceHost: document.host, status: 'insufficient_text', overlap: 0, passage: null, matchedTerms: [], missingTerms: [...claimTerms].slice(0, 30) };
      }
      let best: { passage: string; overlap: number; matched: string[] } | null = null;
      for (const passage of passages) {
        const passageTerms = terms(passage);
        const matched = [...claimTerms].filter((term) => passageTerms.has(term));
        const overlap = matched.length / claimTerms.size;
        if (!best || overlap > best.overlap) best = { passage, overlap, matched };
      }
      if (!best || best.overlap < 0.2) {
        return { sourceUrl: document.url, sourceHost: document.host, status: 'no_matching_passage', overlap: Number((best?.overlap ?? 0).toFixed(3)), passage: best?.passage.slice(0, 500) ?? null, matchedTerms: best?.matched.slice(0, 30) ?? [], missingTerms: [...claimTerms].filter((term) => !best?.matched.includes(term)).slice(0, 30) };
      }
      const passageNumbers = numberTokens(best.passage);
      const numberMismatch = claimNumbers.size > 0 && passageNumbers.size > 0 && [...claimNumbers].some((number) => !passageNumbers.has(number));
      const polarityConflict = isPotentialPolarityConflict(claim.text, best.passage);
      const status = numberMismatch || polarityConflict ? 'potential_conflict' : 'text_overlap_only';
      return { sourceUrl: document.url, sourceHost: document.host, status, overlap: Number(best.overlap.toFixed(3)), passage: best.passage.slice(0, 500), matchedTerms: best.matched.slice(0, 30), missingTerms: [...claimTerms].filter((term) => !best!.matched.includes(term)).slice(0, 30) };
    });
    const hasConflict = evidence.some((item) => item.status === 'potential_conflict');
    const hasOverlap = evidence.some((item) => item.status === 'text_overlap_only');
    const status = hasConflict ? 'potential_conflict' : hasOverlap ? 'text_overlap_only' : evidence.some((item) => item.status === 'no_matching_passage') ? 'no_matching_passage' : 'insufficient_evidence';
    return { schemaVersion: 1, claim, status, evidence,
      caveat: 'This is sentence-level lexical triage only. A matching passage may not entail the claim; a missing passage does not disprove it; potential conflicts require human review. Source independence and authenticity are not established.' };
  });
}

/** Domain similarity is a warning signal only; registrable-domain independence is deliberately not asserted. */
export function assessSourceIndependence(
  documents: readonly { url: string; text: string }[],
): SourceIndependenceAssessment {
  const hosts = documents.map((item) => hostOf(item.url));
  const shared = new Map<string, number[]>();
  const duplicate = new Map<string, number[]>();
  documents.forEach((item, index) => {
    const host = hosts[index];
    const hostParts = host.split('.');
    const domainHint = hostParts.length >= 2 ? hostParts.slice(-2).join('.') : host;
    shared.set(domainHint, [...(shared.get(domainHint) ?? []), index]);
    const fingerprint = [...terms(item.text)].sort().join(' ');
    if (fingerprint) duplicate.set(fingerprint, [...(duplicate.get(fingerprint) ?? []), index]);
  });
  return {
    status: 'unknown',
    distinctHostCount: new Set(hosts).size,
    sharedHostGroups: [...shared.values()].filter((group) => group.length > 1),
    duplicateContentGroups: [...duplicate.values()].filter((group) => group.length > 1),
    caveat: 'Different hostnames do not prove independent ownership. Domain suffix grouping is heuristic, and syndicated or copied material may originate elsewhere. Independence remains unknown without publisher/ownership research.',
  };
}
