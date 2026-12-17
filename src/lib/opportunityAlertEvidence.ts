import { createHash } from 'node:crypto';
import type { MemoryEntry, OpportunityAlert } from './types.ts';

/**
 * Stable identity for the same named Radar opportunity within an owner's topic.
 * Content changes are deliberately excluded; each changed observation gets a
 * separate content-sensitive evidence-memory snapshot under this stable alert ID.
 */
export function createOpportunityAlertStableId(
  ownerUid: string,
  alert: Pick<OpportunityAlert, 'interestTopic' | 'title' | 'kind'>,
): string {
  if (typeof ownerUid !== 'string' || !ownerUid.trim() || ownerUid.length > 256 ||
      !alert || typeof alert.interestTopic !== 'string' || !alert.interestTopic.trim() ||
      typeof alert.title !== 'string' || !alert.title.trim() ||
      !['Business', 'Investment'].includes(alert.kind)) {
    throw new Error('A valid owner and opportunity identity are required.');
  }
  const normalize = (value: string) => value.normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
  const identity = [ownerUid, alert.kind, normalize(alert.interestTopic), normalize(alert.title)].join(':');
  return `radar-${createHash('sha256').update(identity).digest('hex').slice(0, 48)}`;
}

/**
 * Converts persisted Opportunity Radar alerts into searchable, owner-scoped
 * evidence records. It deliberately does not infer signal direction, strength,
 * confidence, profitability, or truth from narrative fields.
 */
export function buildOpportunityAlertEvidenceEntries(
  alerts: readonly OpportunityAlert[],
  ownerUid: string,
): MemoryEntry[] {
  if (typeof ownerUid !== 'string' || !ownerUid.trim() || ownerUid.length > 256) {
    throw new Error('An authenticated owner is required for opportunity evidence memory.');
  }
  if (!Array.isArray(alerts) || alerts.length > 20) {
    throw new Error('Opportunity evidence batch must contain at most 20 alerts.');
  }
  const seen = new Set<string>();
  return alerts.map((alert, index) => {
    if (!alert || typeof alert.id !== 'string' || !/^[a-zA-Z0-9._:-]{1,160}$/.test(alert.id) ||
        seen.has(alert.id) || typeof alert.title !== 'string' || !alert.title.trim() ||
        alert.title.length > 240 || typeof alert.interestTopic !== 'string' ||
        !alert.interestTopic.trim() || alert.interestTopic.length > 240 ||
        !['Business', 'Investment'].includes(alert.kind) ||
        typeof alert.summary !== 'string' || alert.summary.length > 6000 ||
        typeof alert.profitabilityAnalysis !== 'string' || alert.profitabilityAnalysis.length > 6000 ||
        typeof alert.riskAnalysis !== 'string' || alert.riskAnalysis.length > 6000 ||
        typeof alert.estimatedCapitalUsd !== 'number' || !Number.isFinite(alert.estimatedCapitalUsd) || alert.estimatedCapitalUsd < 0 ||
        typeof alert.createdAt !== 'string' || Number.isNaN(Date.parse(alert.createdAt)) ||
        (alert.sourceReferences !== undefined && (!Array.isArray(alert.sourceReferences) ||
        alert.sourceReferences.length > 10 ||
        alert.sourceReferences.some((source: NonNullable<OpportunityAlert['sourceReferences']>[number]) => {
          if (!source || typeof source.title !== 'string' || !source.title.trim() ||
              typeof source.uri !== 'string' || source.uri.length > 2048 ||
              typeof source.publishedDate !== 'string' && source.publishedDate !== null ||
              typeof source.publishedDate === 'string' && source.publishedDate.length > 100) return true;
          try {
            const url = new URL(source.uri);
            return url.protocol !== 'https:' || Boolean(url.username || url.password);
          } catch { return true; }
        })))) {
      throw new Error(`Opportunity alert ${index + 1} cannot be safely recorded as evidence.`);
    }
    seen.add(alert.id);
    const record = {
      recordType: 'opportunity_radar_evidence',
      alertId: alert.id,
      topic: alert.interestTopic,
      title: alert.title,
      kind: alert.kind,
      summary: alert.summary,
      profitabilityAnalysis: alert.profitabilityAnalysis,
      riskAnalysis: alert.riskAnalysis,
      estimatedCapitalUsd: alert.estimatedCapitalUsd,
      capitalFit: alert.capitalFit ?? null,
      sourceSupportedObservations: alert.sourceSupportedObservations ?? [],
      estimatesAndAssumptions: alert.estimatesAndAssumptions ?? [],
      sourceReferences: (alert.sourceReferences ?? []).map((source: NonNullable<OpportunityAlert['sourceReferences']>[number]) => ({
        title: source.title,
        uri: source.uri,
        publishedDate: source.publishedDate,
      })),
      evidenceStatus: alert.evidenceStatus ?? (alert.sourceReferences?.length ? 'source_referenced_model_analysis_not_independently_verified' : 'no_retrieved_source_references'),
      recordedAt: new Date(alert.createdAt).toISOString(),
      limitations: [
        'Retrieved source references preserve provenance; they do not independently verify source authenticity or claim truth.',
        ...(alert.sourceReferences?.length ? [] : ['No retrieved source references were attached; this alert is not source-corroborated.']),
        'Model-generated opportunity analysis and estimates are not independently verified facts.',
        'No calibrated signal direction, strength, confidence, probability, or profitability result is inferred by this record.',
        'This record does not authorize investment, spending, borrowing, outreach, or any external action.',
      ],
    };
    // Each materially distinct Radar observation gets its own immutable memory ID.
    // Identical retries remain idempotent; changed evidence/analysis creates a new snapshot.
    const snapshotFingerprint = createHash('sha256').update(JSON.stringify(record)).digest('hex');
    const id = `opportunity-evidence-${createHash('sha256').update(`${ownerUid}:${alert.id}:${snapshotFingerprint}`).digest('hex')}`;
    return {
      id,
      category: 'lesson',
      area: 'knowledge_experience',
      title: `Opportunity research evidence: ${alert.title}`.slice(0, 240),
      content: JSON.stringify(record),
      tags: ['research', 'opportunity-radar', 'evidence-record', 'phase-6'],
      createdAt: new Date(alert.createdAt).toISOString(),
    };
  });
}
