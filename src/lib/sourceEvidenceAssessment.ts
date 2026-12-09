import { createHash } from 'node:crypto';
import type { ResearchSource } from './liveResearch.ts';

export type SourceAssessmentStatus = 'provider_summary_unverified' | 'conflicting_evidence' | 'inadmissible';

export interface AssessedResearchSource {
  title: string;
  url: string;
  canonicalUrl: string | null;
  publishedDateRaw: string | null;
  publishedDateIso: string | null;
  contentSha256: string;
  checkedAt: string;
  status: SourceAssessmentStatus;
  issues: string[];
}

export interface ResearchSourceAssessment {
  assessedAt: string;
  claimVerification: 'not_performed';
  sources: AssessedResearchSource[];
  conflicts: Array<{ canonicalUrl: string; sourceIndexes: number[]; contentDigests: string[] }>;
  summary: string;
}

/** Conservative URL admission only. This does not fetch a URL or verify its claims. */
export function normalizeAdmissibleSourceUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (url.port && url.port !== '443') return null;
    if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost') ||
        hostname.endsWith('.local') || hostname.endsWith('.internal')) return null;
    // Reject IP literals entirely. DNS resolution and private-address checks are required
    // before any future server-side page fetch is permitted.
    if (hostname.includes(':') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

function normalizedDate(value: string | null): string | null {
  if (!value?.trim()) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

/** Scores provenance metadata; it deliberately never upgrades a provider summary to verified. */
export function assessResearchSources(sources: readonly ResearchSource[], checkedAt = new Date().toISOString()): ResearchSourceAssessment {
  const assessedAtDate = new Date(checkedAt);
  if (!Number.isFinite(assessedAtDate.getTime())) throw new Error('Assessment timestamp must be valid.');
  const assessedAt = assessedAtDate.toISOString();
  const entries = sources.map((source) => {
    const canonicalUrl = normalizeAdmissibleSourceUrl(source.url);
    const issues: string[] = [];
    if (!canonicalUrl) issues.push('source_url_not_admissible');
    if (!source.title?.trim()) issues.push('missing_title');
    if (!source.content?.trim()) issues.push('missing_content');
    if (source.publishedDate && !normalizedDate(source.publishedDate)) issues.push('unparseable_publication_date');
    return {
      title: (source.title ?? '').trim().slice(0, 240),
      url: (source.url ?? '').slice(0, 2048),
      canonicalUrl,
      publishedDateRaw: source.publishedDate ?? null,
      publishedDateIso: normalizedDate(source.publishedDate),
      contentSha256: createHash('sha256').update(source.content ?? '').digest('hex'),
      checkedAt: assessedAt,
      status: (canonicalUrl && source.title?.trim() && source.content?.trim()
        ? 'provider_summary_unverified' : 'inadmissible') as SourceAssessmentStatus,
      issues,
    };
  });
  const byUrl = new Map<string, number[]>();
  entries.forEach((entry, index) => {
    if (entry.canonicalUrl) byUrl.set(entry.canonicalUrl, [...(byUrl.get(entry.canonicalUrl) ?? []), index]);
  });
  const conflicts: ResearchSourceAssessment['conflicts'] = [];
  for (const [canonicalUrl, indexes] of byUrl) {
    const digests = [...new Set(indexes.map((index) => entries[index].contentSha256))];
    if (indexes.length > 1 && digests.length > 1) {
      conflicts.push({ canonicalUrl, sourceIndexes: indexes, contentDigests: digests });
      for (const index of indexes) {
        entries[index].status = 'conflicting_evidence';
        entries[index].issues.push('same_canonical_url_has_different_content');
      }
    }
  }
  return {
    assessedAt,
    claimVerification: 'not_performed',
    sources: entries,
    conflicts,
    summary: 'URL and metadata admissibility checks only. Provider summaries remain unverified; no source page was independently fetched and no claim-level fact-check was performed.',
  };
}
