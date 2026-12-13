import type { ResearchSource } from './liveResearch.ts';
import { analyzeResearchSources } from './researchAnalysisEngine.ts';

export type EvidenceFreshness = 'fresh' | 'aging' | 'stale' | 'undated' | 'future_dated';
export interface MarketSourceQuality {
  url: string;
  title: string;
  publisherClass: 'official_or_academic_domain_candidate' | 'other_or_unknown';
  freshness: EvidenceFreshness;
  ageDays: number | null;
  qualityScore: number;
  reasons: string[];
}
export interface MarketCategoryQuality {
  category: string;
  sourceCount: number;
  primaryDomainCandidates: number;
  freshSources: number;
  undatedSources: number;
  conflictCount: number;
  score: number;
  confidence: 'low' | 'moderate';
  sourceUrls: string[];
  interpretation: string;
}
export interface MarketEvidenceQualityReport {
  sources: MarketSourceQuality[];
  categories: MarketCategoryQuality[];
  conflicts: ReturnType<typeof analyzeResearchSources>['conflicts'];
  overallScore: number;
  overallConfidence: 'low' | 'moderate';
  caveats: string[];
}
function freshness(date: string | null, now: Date): { value: EvidenceFreshness; ageDays: number | null } {
  if (!date) return { value: 'undated', ageDays: null };
  const timestamp = Date.parse(date);
  if (!Number.isFinite(timestamp)) return { value: 'undated', ageDays: null };
  const ageDays = Math.floor((now.getTime() - timestamp) / 86_400_000);
  if (ageDays < -1) return { value: 'future_dated', ageDays };
  if (ageDays <= 180) return { value: 'fresh', ageDays: Math.max(0, ageDays) };
  if (ageDays <= 730) return { value: 'aging', ageDays };
  return { value: 'stale', ageDays };
}
function officialDomain(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    const labels = host.split('.');
    const suffix = labels.at(-1) ?? '';
    const secondLevel = labels.at(-2) ?? '';
    const governmentLabels = new Set(['gov', 'govt', 'government', 'gouv', 'gob', 'go', 'gc']);
    const educationLabels = new Set(['edu', 'ac']);
    const genericTlds = new Set(['com', 'org', 'net', 'info', 'biz', 'co']);
    if (suffix === 'gov' || suffix === 'edu' || suffix === 'int') return true;
    // Recognise common country-code government and education namespaces
    // (for example gov.uk, gov.ng, gouv.fr, gob.mx, go.jp, edu.au, ac.in),
    // but do not treat gov.com or edu.com as official by label alone.
    if (suffix.length === 2 && !genericTlds.has(suffix) &&
        (governmentLabels.has(secondLevel) || educationLabels.has(secondLevel))) return true;
    return /(^|\.)(who\.int|un\.org|worldbank\.org|imf\.org|europa\.eu)$/.test(host);
  } catch { return false; }
}
/** Transparent evidence triage, not verification, truth scoring, or legal advice. */
export function assessMarketEvidenceQuality(
  sources: ResearchSource[],
  sections: Array<{ category: string; sourceUrls: string[] }>,
  now = new Date(),
): MarketEvidenceQualityReport {
  if (!Array.isArray(sources) || sources.length > 25 || !Array.isArray(sections) || sections.length > 12 ||
      !(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new Error('Market evidence quality input is invalid or exceeds its bounds.');
  }
  const analysis = analyzeResearchSources(sources);
  const sourceQuality = sources.map((source): MarketSourceQuality => {
    const isOfficial = officialDomain(source.url);
    const date = freshness(source.publishedDate, now);
    let score = 20;
    const reasons = ['Search-result content has not been independently verified.'];
    if (source.url.startsWith('https://')) { score += 10; reasons.push('HTTPS source URL.'); }
    if (isOfficial) { score += 25; reasons.push('Official, academic, or intergovernmental domain candidate; page-level authority is unconfirmed.'); }
    if (date.value === 'fresh') { score += 25; reasons.push('Published date is within 180 days.'); }
    else if (date.value === 'aging') { score += 10; reasons.push('Published date is 181–730 days old.'); }
    else if (date.value === 'stale') reasons.push('Published date is more than two years old.');
    else reasons.push(date.value === 'undated' ? 'No usable publication date was supplied.' : 'Publication date appears to be in the future.');
    if (source.content.length >= 300) { score += 10; reasons.push('Substantive search-result excerpt.'); }
    return {
      url: source.url, title: source.title,
      publisherClass: isOfficial ? 'official_or_academic_domain_candidate' : 'other_or_unknown',
      freshness: date.value, ageDays: date.ageDays, qualityScore: Math.min(100, score), reasons,
    };
  });
  const categories = sections.map((section): MarketCategoryQuality => {
    const selected = sourceQuality.filter((source) => section.sourceUrls.includes(source.url));
    const urlSet = new Set(selected.map((source) => source.url));
    const conflictCount = analysis.conflicts.filter((conflict) => conflict.sourceUrls.some((url) => urlSet.has(url))).length;
    const primaryDomainCandidates = selected.filter((source) => source.publisherClass === 'official_or_academic_domain_candidate').length;
    const freshSources = selected.filter((source) => source.freshness === 'fresh').length;
    const undatedSources = selected.filter((source) => source.freshness === 'undated').length;
    const average = selected.length ? selected.reduce((sum, source) => sum + source.qualityScore, 0) / selected.length : 0;
    const score = Math.round(Math.max(0, Math.min(100, average - conflictCount * 10)));
    return {
      category: section.category, sourceCount: selected.length, primaryDomainCandidates,
      freshSources, undatedSources, conflictCount, score,
      confidence: selected.length >= 2 && score >= 55 && conflictCount === 0 ? 'moderate' : 'low',
      sourceUrls: selected.map((source) => source.url),
      interpretation: selected.length
        ? 'A source-quality triage score only. It does not establish demand, price accuracy, legal compliance, or truth.'
        : 'No source leads were retrieved for this category; absence of evidence is not evidence of absence.',
    };
  });
  const overallScore = categories.length
    ? Math.round(categories.reduce((sum, item) => sum + item.score, 0) / categories.length) : 0;
  return {
    sources: sourceQuality, categories, conflicts: analysis.conflicts,
    overallScore,
    overallConfidence: categories.length >= 3 && categories.filter((item) => item.confidence === 'moderate').length >= 2 ? 'moderate' : 'low',
    caveats: [
      'Scores rank source characteristics and coverage only; they are not probabilities that claims are true.',
      'Official-domain classification is a candidate signal, not proof that a page is authoritative or current.',
      'Freshness thresholds are heuristics; regulations, prices and market conditions may change faster.',
      'Conflicting statements are detected lexically and require human review; missed conflicts and false positives are possible.',
      'A legal or regulatory conclusion requires current primary-source review and qualified local advice.',
    ],
  };
}
