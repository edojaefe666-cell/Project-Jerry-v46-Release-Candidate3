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
  sourceSupportedObservations: string[];
  estimatesAndAssumptions: string[];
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
        !Array.isArray(value.sourceSupportedObservations) || value.sourceSupportedObservations.length > 30 ||
        value.sourceSupportedObservations.some(item => typeof item !== 'string' || item.length > 1000) ||
        !Array.isArray(value.estimatesAndAssumptions) || value.estimatesAndAssumptions.length > 30 ||
        value.estimatesAndAssumptions.some(item => typeof item !== 'string' || item.length > 1000) ||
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
      sourceSupportedObservations: value.sourceSupportedObservations as string[],
      estimatesAndAssumptions: value.estimatesAndAssumptions as string[],
      evidenceStatus: value.evidenceStatus,
      recordedAt: value.recordedAt,
      limitations: value.limitations as string[],
    };
  } catch {
    return null;
  }
}


/** Stable semantic grouping key for legacy random-ID snapshots and current Radar IDs. */
export function getOpportunityEvidenceIdentityKey(record: Pick<OpportunityAlertEvidenceRecord, 'kind' | 'topic' | 'title'>): string {
  const normalize = (value: string) => value.normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
  return [record.kind, normalize(record.topic), normalize(record.title)].join('::');
}

export type OpportunityEvidenceChangeKind =
  | 'snapshot_refreshed'
  | 'source_added'
  | 'source_removed_from_refresh'
  | 'observations_changed'
  | 'assumptions_changed'
  | 'analysis_changed'
  | 'evidence_status_changed'
  | 'not_observed_in_refresh';

export interface OpportunityEvidenceLineage {
  alertId: string;
  title: string;
  topic: string;
  previousMemoryId: string;
  currentMemoryId: string | null;
  previousRecordedAt: string;
  currentRecordedAt: string | null;
  changes: OpportunityEvidenceChangeKind[];
  addedSourceUrls: string[];
  removedSourceUrls: string[];
  limitations: string[];
}

/**
 * Compares successive persisted evidence snapshots for the same alert.
 * It tracks provenance and text changes only; it does not infer market direction,
 * signal strength, confidence, probability, profitability, or resolution.
 */
export function compareOpportunityAlertEvidence(
  previous: OpportunityAlertEvidenceRecord,
  current: OpportunityAlertEvidenceRecord | null,
): OpportunityEvidenceLineage {
  if (!previous || !previous.alertId || (current && current.alertId !== previous.alertId)) {
    throw new Error('Opportunity evidence snapshots must refer to the same alert.');
  }
  if (current && Date.parse(current.recordedAt) < Date.parse(previous.recordedAt)) {
    throw new Error('Current evidence snapshot cannot precede the previous snapshot.');
  }
  const previousUrls = new Set(previous.sourceReferences.map(source => canonicalEvidenceUrl(source.uri)));
  if (!current) {
    return {
      alertId: previous.alertId,
      title: previous.title,
      topic: previous.topic,
      previousMemoryId: previous.memoryId,
      currentMemoryId: null,
      previousRecordedAt: previous.recordedAt,
      currentRecordedAt: null,
      changes: ['not_observed_in_refresh'],
      addedSourceUrls: [],
      removedSourceUrls: [...previousUrls].sort(),
      limitations: ['Absence from this refresh does not mean the opportunity or evidence was resolved, disproved, or ended.'],
    };
  }
  const currentUrls = new Set(current.sourceReferences.map(source => canonicalEvidenceUrl(source.uri)));
  const addedSourceUrls = [...currentUrls].filter(url => !previousUrls.has(url)).sort();
  const removedSourceUrls = [...previousUrls].filter(url => !currentUrls.has(url)).sort();
  const changes: OpportunityEvidenceChangeKind[] = [];
  if (addedSourceUrls.length) changes.push('source_added');
  if (removedSourceUrls.length) changes.push('source_removed_from_refresh');
  if (JSON.stringify(previous.sourceSupportedObservations) !== JSON.stringify(current.sourceSupportedObservations)) changes.push('observations_changed');
  if (JSON.stringify(previous.estimatesAndAssumptions) !== JSON.stringify(current.estimatesAndAssumptions)) changes.push('assumptions_changed');
  if (previous.summary !== current.summary || previous.profitabilityAnalysis !== current.profitabilityAnalysis || previous.riskAnalysis !== current.riskAnalysis) changes.push('analysis_changed');
  if (previous.evidenceStatus !== current.evidenceStatus) changes.push('evidence_status_changed');
  if (!changes.length) changes.push('snapshot_refreshed');
  return {
    alertId: previous.alertId,
    title: current.title,
    topic: current.topic,
    previousMemoryId: previous.memoryId,
    currentMemoryId: current.memoryId,
    previousRecordedAt: previous.recordedAt,
    currentRecordedAt: current.recordedAt,
    changes,
    addedSourceUrls,
    removedSourceUrls,
    limitations: [
      'Source additions/removals describe snapshot differences, not source validity, authenticity, independence, or truth.',
      'Narrative changes are recorded as text changes and are not semantic assessments.',
      'This comparison does not assign signal direction, strength, confidence, probabilities, or profitability.',
    ],
  };
}

function canonicalEvidenceUrl(value: string): string {
  const url = new URL(value);
  url.hash = '';
  return url.toString();
}
