import { createHash } from 'node:crypto';
import type { MemoryEntry } from './types.ts';
import { parseStrictPublicationDate } from './researchEvidence.ts';

export type OpportunitySignalDirection = 'positive' | 'negative' | 'neutral';
export type OpportunitySignalConfidence = 'low' | 'moderate' | 'high';

export interface OpportunitySignalSnapshot {
  id: string;
  ownerScope: string;
  topic: string;
  observedAt: string;
  signals: readonly {
    signalId: string;
    label: string;
    category: string;
    direction: OpportunitySignalDirection;
    strength: number;
    observedAt: string;
    sourceUrls: readonly string[];
    confidence: OpportunitySignalConfidence;
    limitingFactors: readonly string[];
  }[];
}

function normalizeText(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

function validateSnapshot(snapshot: OpportunitySignalSnapshot, label: string): void {
  if (!snapshot || typeof snapshot.id !== 'string' || !snapshot.id.trim() || snapshot.id.length > 160 ||
      typeof snapshot.ownerScope !== 'string' || !snapshot.ownerScope.trim() || snapshot.ownerScope.length > 160 ||
      typeof snapshot.topic !== 'string' || !snapshot.topic.trim() || snapshot.topic.length > 240 ||
      typeof snapshot.observedAt !== 'string' || parseStrictPublicationDate(snapshot.observedAt) === null ||
      !Array.isArray(snapshot.signals) || snapshot.signals.length > 100) {
    throw new Error(`${label} opportunity snapshot is malformed.`);
  }
  const ids = new Set<string>();
  for (const [index, signal] of snapshot.signals.entries()) {
    if (!signal || typeof signal.signalId !== 'string' || !/^[a-z0-9][a-z0-9._:-]{0,119}$/i.test(signal.signalId) ||
        ids.has(signal.signalId) || typeof signal.label !== 'string' || !signal.label.trim() || signal.label.length > 240 ||
        typeof signal.category !== 'string' || !signal.category.trim() || signal.category.length > 100 ||
        !['positive', 'negative', 'neutral'].includes(signal.direction) ||
        !Number.isFinite(signal.strength) || signal.strength < 0 || signal.strength > 1 ||
        typeof signal.observedAt !== 'string' || parseStrictPublicationDate(signal.observedAt) === null ||
        !['low', 'moderate', 'high'].includes(signal.confidence) ||
        !Array.isArray(signal.sourceUrls) || signal.sourceUrls.length < 1 || signal.sourceUrls.length > 10 ||
        signal.sourceUrls.some((url: string) => {
          if (typeof url !== 'string' || url.length > 2048) return true;
          try {
            const parsed = new URL(url);
            return !['http:', 'https:'].includes(parsed.protocol) || Boolean(parsed.username || parsed.password);
          } catch { return true; }
        }) || new Set(signal.sourceUrls).size !== signal.sourceUrls.length ||
        !Array.isArray(signal.limitingFactors) || signal.limitingFactors.length > 20 ||
        signal.limitingFactors.some((reason: string) => typeof reason !== 'string' || reason.length > 500)) {
      throw new Error(`${label} opportunity signal ${index + 1} is malformed.`);
    }
    const canonicalUrls = signal.sourceUrls.map((value: string) => { const url = new URL(value); url.hash = ''; return url.toString(); });
    if (new Set(canonicalUrls).size !== canonicalUrls.length) throw new Error(`${label} opportunity signal ${index + 1} has duplicate canonical source URLs.`);
    ids.add(signal.signalId);
  }
}

/**
 * Compares two owner-scoped, immutable opportunity signal snapshots.
 * Missing signals are labelled not_observed_in_refresh, never resolved.
 * This is trend bookkeeping, not a probability forecast or proof of opportunity.
 */
export function buildOpportunitySignalTrend(input: {
  previous: OpportunitySignalSnapshot;
  current: OpportunitySignalSnapshot;
  comparedAt: string;
}): MemoryEntry {
  validateSnapshot(input.previous, 'Previous');
  validateSnapshot(input.current, 'Current');
  const comparedAt = new Date(input.comparedAt);
  if (Number.isNaN(comparedAt.getTime())) throw new Error('Opportunity comparison timestamp is invalid.');
  if (input.previous.ownerScope !== input.current.ownerScope) {
    throw new Error('Opportunity snapshots must belong to the same owner scope.');
  }
  if (normalizeText(input.previous.topic) !== normalizeText(input.current.topic)) {
    throw new Error('Opportunity snapshot topics must match.');
  }
  if (parseStrictPublicationDate(input.current.observedAt)! < parseStrictPublicationDate(input.previous.observedAt)!) {
    throw new Error('Current opportunity snapshot cannot precede the previous snapshot.');
  }
  if (input.previous.id === input.current.id) {
    throw new Error('Opportunity snapshot IDs must differ for a longitudinal comparison.');
  }
  const previous = new Map(input.previous.signals.map(signal => [signal.signalId, signal]));
  const current = new Map(input.current.signals.map(signal => [signal.signalId, signal]));
  const changes = [
    ...[...previous.entries()].map(([signalId, before]) => {
      const after = current.get(signalId);
      if (!after) return {
        signalId, label: before.label, category: before.category,
        status: 'not_observed_in_refresh' as const,
        previousDirection: before.direction, currentDirection: null,
        previousStrength: before.strength, currentStrength: null, strengthDelta: null,
        previousConfidence: before.confidence, currentConfidence: null,
        previousObservedAt: before.observedAt, currentObservedAt: null,
        previousSourceUrls: [...before.sourceUrls], currentSourceUrls: [],
        previousLimitingFactors: [...before.limitingFactors], currentLimitingFactors: [],
      };
      const delta = Math.round((after.strength - before.strength) * 1000) / 1000;
      const status = before.direction !== after.direction ? 'direction_changed' as const
        : delta > 0.05 ? 'strengthened' as const
        : delta < -0.05 ? 'weakened' as const : 'recurring' as const;
      return {
        signalId, label: after.label, category: after.category, status,
        previousDirection: before.direction, currentDirection: after.direction,
        previousStrength: before.strength, currentStrength: after.strength, strengthDelta: delta,
        previousConfidence: before.confidence, currentConfidence: after.confidence,
        previousObservedAt: before.observedAt, currentObservedAt: after.observedAt,
        previousSourceUrls: [...before.sourceUrls], currentSourceUrls: [...after.sourceUrls],
        previousLimitingFactors: [...before.limitingFactors], currentLimitingFactors: [...after.limitingFactors],
      };
    }),
    ...[...current.entries()].filter(([signalId]) => !previous.has(signalId)).map(([signalId, signal]) => ({
      signalId, label: signal.label, category: signal.category, status: 'new' as const,
      previousDirection: null, currentDirection: signal.direction,
      previousStrength: null, currentStrength: signal.strength, strengthDelta: null,
      previousConfidence: null, currentConfidence: signal.confidence,
      previousObservedAt: null, currentObservedAt: signal.observedAt,
      previousSourceUrls: [], currentSourceUrls: [...signal.sourceUrls],
      previousLimitingFactors: [], currentLimitingFactors: [...signal.limitingFactors],
    })),
  ].sort((a, b) => a.category.localeCompare(b.category) || a.signalId.localeCompare(b.signalId));
  const report = {
    recordType: 'opportunity_signal_trend',
    topic: input.current.topic,
    comparedAt: comparedAt.toISOString(),
    previousSnapshotId: input.previous.id,
    currentSnapshotId: input.current.id,
    changes,
    summary: {
      newSignals: changes.filter(change => change.status === 'new').length,
      recurringSignals: changes.filter(change => change.status === 'recurring').length,
      strengthenedSignals: changes.filter(change => change.status === 'strengthened').length,
      weakenedSignals: changes.filter(change => change.status === 'weakened').length,
      directionChangedSignals: changes.filter(change => change.status === 'direction_changed').length,
      notObservedSignals: changes.filter(change => change.status === 'not_observed_in_refresh').length,
    },
    limitations: [
      'A signal absent from the current snapshot is not_observed_in_refresh, not resolved or ended.',
      'Strength and confidence are supplied assessment metadata, not calibrated probabilities or guarantees.',
      'Source URLs preserve provenance only; they do not prove source authenticity, semantic support, or independent publisher ownership.',
      'Repeated retrieval providers and multiple URLs do not automatically represent independent evidence.',
      'Signal identity depends on stable signalId values supplied consistently across snapshots.',
    ],
  };
  const id = `opportunity-trend-${createHash('sha256').update(JSON.stringify(report)).digest('hex')}`;
  return {
    id, category: 'lesson', area: 'knowledge_experience',
    title: `Opportunity signal trend: ${input.current.topic}`.slice(0, 240),
    content: JSON.stringify(report),
    outcome: changes.some(change => change.status !== 'recurring') ? 'correction' : 'insight',
    tags: ['research', 'opportunity-signals', 'longitudinal-trend', 'phase-6'],
    createdAt: comparedAt.toISOString(),
  };
}
