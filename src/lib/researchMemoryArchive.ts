import type { MemoryEntry } from './types.ts';
import type { ResearchIntelligenceReport } from './researchIntelligenceSpecialist.ts';

/**
 * Convert a bounded research result into an owner-searchable memory entry.
 * It is deliberately classified as an insight with explicit source-lead status;
 * it never upgrades retrieved pages into verified facts.
 */
export function createResearchMemoryEntry(
  report: ResearchIntelligenceReport,
  id: string,
  createdAt = new Date().toISOString(),
): MemoryEntry {
  if (!report || typeof report.query !== 'string' || report.query.length > 500 ||
      !Array.isArray(report.sources) || report.sources.length > 5 ||
      !['sources_found', 'no_sources'].includes(report.status) ||
      report.sourceCount !== report.sources.length ||
      typeof id !== 'string' || !id.trim() || id.length > 160 ||
      Number.isNaN(Date.parse(createdAt))) {
    throw new Error('Research memory input is invalid.');
  }
  const sources = report.sources.map((source) => {
    if (!source || typeof source.title !== 'string' || typeof source.url !== 'string' ||
        !/^https?:\/\//i.test(source.url)) {
      throw new Error('Research memory contains an invalid source reference.');
    }
    return {
      title: source.title.slice(0, 240),
      url: source.url.slice(0, 2048),
      publishedDate: source.publishedDate,
      excerpt: source.content.slice(0, 1200),
      evidenceStatus: 'unverified_source_lead',
    };
  });
  const content = JSON.stringify({
    recordType: 'research_source_archive',
    query: report.query,
    retrievedAt: createdAt,
    sourceCount: sources.length,
    evidenceStatus: 'unverified_source_leads',
    evidenceWarning: report.evidenceWarning,
    sources,
  });
  if (content.length > 20_000) throw new Error('Research archive exceeds the memory size limit.');
  return {
    id,
    category: 'lesson',
    title: ('Research leads: ' + report.query).slice(0, 240),
    content,
    outcome: 'insight',
    tags: ['research', 'source-leads', 'unverified', 'read-only'],
    createdAt,
  };
}
