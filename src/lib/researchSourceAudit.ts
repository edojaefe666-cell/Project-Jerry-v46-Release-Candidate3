import type { ResearchSource } from './liveResearch.ts';
import { assessResearchSources, type ResearchSourceAssessment } from './sourceEvidenceAssessment.ts';

export type ResearchSourceStatus = 'lead_only' | 'corroborated_lead';

export interface ResearchSourceAuditItem {
  url: string;
  host: string;
  transport: 'https' | 'http';
  publicationDate: string | null;
  ageDays: number | null;
  queryTermOverlap: number;
  duplicateContent: boolean;
  status: ResearchSourceStatus;
  warnings: string[];
}

export interface ResearchSourceAudit {
  schemaVersion: 1;
  overallStatus: 'lead_only' | 'corroborated_leads' | 'conflicting_evidence';
  distinctHosts: number;
  sources: ResearchSourceAuditItem[];
  limitations: string[];
  provenance: ResearchSourceAssessment;
}

function terms(value: string): Set<string> {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'when',
    'where', 'how', 'are', 'was', 'were', 'has', 'have',
  ]);
  const matches = value.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  return new Set(matches.filter((word) => !stopWords.has(word)));
}

/**
 * Audits search-provider metadata and snippet relevance only.
 * It never labels a claim fact-checked or verified without opening the source.
 */
export function auditResearchSources(
  query: string,
  sources: readonly ResearchSource[],
  capturedAt = new Date().toISOString(),
): ResearchSourceAudit {
  const now = Date.parse(capturedAt);
  if (!Number.isFinite(now)) throw new Error('Research audit timestamp is invalid.');
  const provenance = assessResearchSources([...sources], capturedAt);
  if (provenance.sources.some((source) => source.status === 'inadmissible')) throw new Error('Research audit rejected a source that failed HTTPS or metadata admission.');
  const queryTerms = terms(query);
  const seenContent = new Set<string>();
  const items = sources.map((source): ResearchSourceAuditItem => {
    const parsed = new URL(source.url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new Error('Research audit rejected an unsafe source URL.');
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const contentKey = terms(source.content).size
      ? [...terms(source.content)].sort().join(' ')
      : source.content.trim().toLowerCase();
    const duplicateContent = seenContent.has(contentKey);
    seenContent.add(contentKey);
    const sourceTerms = terms(`${source.title} ${source.content}`);
    const overlap = queryTerms.size === 0 ? 0 :
      [...queryTerms].filter((word) => sourceTerms.has(word)).length / queryTerms.size;
    const publicationTimestamp = source.publishedDate ? Date.parse(source.publishedDate) : Number.NaN;
    const ageDays = Number.isFinite(publicationTimestamp)
      ? Math.max(0, Math.floor((now - publicationTimestamp) / 86_400_000))
      : null;
    const warnings: string[] = [];
    if (parsed.protocol !== 'https:') warnings.push('Source uses HTTP rather than HTTPS.');
    if (ageDays === null) warnings.push('Publication date is missing or unparseable.');
    else if (ageDays > 365) warnings.push('Source is more than one year old; check whether it remains current.');
    if (overlap < 0.2) warnings.push('Title and snippet have low lexical overlap with the research query.');
    if (duplicateContent) warnings.push('Snippet duplicates content already returned from another result.');
    return {
      url: parsed.toString(), host, transport: parsed.protocol === 'https:' ? 'https' : 'http',
      publicationDate: source.publishedDate, ageDays, queryTermOverlap: Number(overlap.toFixed(3)),
      duplicateContent, status: 'lead_only', warnings,
    };
  });
  const uniqueHosts = new Set(items.map((item) => item.host));
  const hasConflicts = provenance.conflicts.length > 0;
  const corroborated = uniqueHosts.size >= 2 && items.length >= 2 && !hasConflicts;
  return {
    schemaVersion: 1,
    overallStatus: hasConflicts ? 'conflicting_evidence' : corroborated ? 'corroborated_leads' : 'lead_only',
    distinctHosts: uniqueHosts.size,
    sources: items.map((item) => ({ ...item, status: corroborated && !item.duplicateContent ? 'corroborated_lead' : 'lead_only' })),
    provenance,
    limitations: [
      'Search-provider snippets and metadata are not primary-source inspection.',
      'Different hostnames do not prove independent ownership or independent evidence.',
      'No claim-level entailment, contradiction check, source authenticity check, or live URL retrieval was performed.',
      'Corroborated leads are not verified facts; inspect the original documents before relying on them.',
    ],
  };
}
