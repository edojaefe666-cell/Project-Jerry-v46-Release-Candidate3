import type { MemoryEntry } from './types.ts';

export interface PriorResearchArchive {
  memoryId: string;
  query: string;
  retrievedAt: string;
  ageDays: number;
  freshness: 'current' | 'stale' | 'unknown';
  evidenceStatus: 'unverified_source_leads';
  sources: Array<{ title: string; url: string; publishedDate: string | null }>;
}

/**
 * Selects only well-formed research archive entries from owner-scoped memory.
 * Thirty days is a review threshold, not a claim that older research is false.
 */
export function buildPriorResearchContext(
  entries: MemoryEntry[],
  now = new Date(),
  staleAfterDays = 30,
): PriorResearchArchive[] {
  if (!Array.isArray(entries) || Number.isNaN(now.getTime()) ||
      !Number.isFinite(staleAfterDays) || staleAfterDays < 1 || staleAfterDays > 365) {
    throw new Error('Prior research context options are invalid.');
  }
  const result: PriorResearchArchive[] = [];
  for (const entry of entries.slice(0, 20)) {
    if (typeof entry.content !== 'string') continue;
    let data: unknown;
    try { data = JSON.parse(entry.content); } catch { continue; }
    if (!data || typeof data !== 'object') continue;
    const archive = data as Record<string, unknown>;
    if (archive.recordType !== 'research_source_archive' ||
        typeof archive.query !== 'string' ||
        typeof archive.retrievedAt !== 'string' ||
        archive.evidenceStatus !== 'unverified_source_leads' ||
        !Array.isArray(archive.sources) || archive.sources.length > 5) continue;
    const timestamp = Date.parse(archive.retrievedAt);
    if (!Number.isFinite(timestamp)) continue;
    const ageDays = Math.max(0, Math.floor((now.getTime() - timestamp) / 86_400_000));
    const sources = archive.sources.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const source = item as Record<string, unknown>;
      if (typeof source.title !== 'string' || typeof source.url !== 'string' ||
          !/^https?:\/\//i.test(source.url) || source.evidenceStatus !== 'unverified_source_lead') return [];
      return [{
        title: source.title.slice(0, 240),
        url: source.url.slice(0, 2048),
        publishedDate: typeof source.publishedDate === 'string' ? source.publishedDate : null,
      }];
    });
    result.push({
      memoryId: entry.id,
      query: archive.query.slice(0, 500),
      retrievedAt: new Date(timestamp).toISOString(),
      ageDays,
      freshness: ageDays > staleAfterDays ? 'stale' : 'current',
      evidenceStatus: 'unverified_source_leads',
      sources,
    });
  }
  return result.slice(0, 10);
}
