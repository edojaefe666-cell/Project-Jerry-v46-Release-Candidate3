import type { MemoryEntry } from './types.ts';

export interface OpportunityAlertEvidenceRecord {
  memoryId: string;
  alertId: string;
  topic: string;
  title: string;
  kind: 'Business' | 'Investment';
  summary: string;
  profitabilityAnalysis: string;
  riskAnalysis: string;
  estimatedCapitalUsd: number;
  sourceReferences: Array<{ title: string; uri: string; publishedDate: string | null }>;
  evidenceStatus: string;
  recordedAt: string;
  limitations: string[];
}

/** Parse only this feature's versioned-by-discriminator records; malformed memory is ignored. */
export function parseOpportunityAlertEvidenceEntry(entry: MemoryEntry): OpportunityAlertEvidenceRecord | null {
  if (!entry || entry.area !== 'knowledge_experience' ||
      !Array.isArray(entry.tags) || !entry.tags.includes('opportunity-radar') ||
      !entry.tags.includes('evidence-record') || typeof entry.content !== 'string' ||
      entry.content.length > 64_000) return null;
  try {
    const value = JSON.parse(entry.content) as Record<string, unknown>;
    if (!value || value.recordType !== 'opportunity_radar_evidence' ||
        typeof value.alertId !== 'string' || !/^[a-zA-Z0-9._:-]{1,160}$/.test(value.alertId) ||
        typeof value.topic !== 'string' || !value.topic.trim() || value.topic.length > 240 ||
        typeof value.title !== 'string' || !value.title.trim() || value.title.length > 240 ||
        !['Business', 'Investment'].includes(String(value.kind)) ||
        typeof value.summary !== 'string' || value.summary.length > 6000 ||
        typeof value.profitabilityAnalysis !== 'string' || value.profitabilityAnalysis.length > 6000 ||
        typeof value.riskAnalysis !== 'string' || value.riskAnalysis.length > 6000 ||
        typeof value.estimatedCapitalUsd !== 'number' || !Number.isFinite(value.estimatedCapitalUsd) ||
        value.estimatedCapitalUsd < 0 ||
        !Array.isArray(value.sourceReferences) || value.sourceReferences.length > 10 ||
        value.sourceReferences.some((source) => {
          if (!source || typeof source !== 'object') return true;
          const item = source as Record<string, unknown>;
          if (typeof item.title !== 'string' || !item.title.trim() || item.title.length > 500 ||
              typeof item.uri !== 'string' || item.uri.length > 2048 ||
              !(item.publishedDate === null || typeof item.publishedDate === 'string' && item.publishedDate.length <= 100)) return true;
          try {
            const url = new URL(item.uri);
            return url.protocol !== 'https:' || Boolean(url.username || url.password);
          } catch { return true; }
        }) ||
        typeof value.evidenceStatus !== 'string' || value.evidenceStatus.length > 160 ||
        typeof value.recordedAt !== 'string' || Number.isNaN(Date.parse(value.recordedAt)) ||
        !Array.isArray(value.limitations) || value.limitations.length > 20 ||
        value.limitations.some(item => typeof item !== 'string' || item.length > 500)) return null;
    return {
      memoryId: entry.id,
      alertId: value.alertId,
      topic: value.topic,
      title: value.title,
      kind: value.kind as 'Business' | 'Investment',
      summary: value.summary,
      profitabilityAnalysis: value.profitabilityAnalysis,
      riskAnalysis: value.riskAnalysis,
      estimatedCapitalUsd: value.estimatedCapitalUsd,
      sourceReferences: value.sourceReferences as OpportunityAlertEvidenceRecord['sourceReferences'],
      evidenceStatus: value.evidenceStatus,
      recordedAt: value.recordedAt,
      limitations: value.limitations as string[],
    };
  } catch {
    return null;
  }
}
