import type { OpportunityAlert } from './types';
import type { ResearchSource } from './liveResearch';

export interface OpportunityScanParseOptions {
  raw: string;
  sources: ResearchSource[];
  interests: string[];
  availableCapitalUsd: number;
  now?: Date;
}

/**
 * Append owner-scoped research findings without allowing an unbounded workspace
 * history. This is a research-only record operation; it never touches revenue.
 */
export function mergePersistedOpportunityAlerts(
  existing: OpportunityAlert[],
  incoming: OpportunityAlert[],
  maximum = 500,
): OpportunityAlert[] {
  if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > 5000) {
    throw new Error('Opportunity history limit is invalid.');
  }
  if (!Array.isArray(existing) || !Array.isArray(incoming) ||
      incoming.some((alert) => !alert || typeof alert.id !== 'string' || !alert.id ||
        alert.status !== 'new' || alert.evidenceStatus !== 'source_referenced_model_analysis_not_independently_verified')) {
    throw new Error('Only valid, source-referenced research findings can be persisted.');
  }
  const ids = new Set(existing.map((alert) => alert.id));
  for (const alert of incoming) {
    if (ids.has(alert.id)) throw new Error('Duplicate opportunity alert ID.');
    ids.add(alert.id);
  }
  return [...existing, ...incoming].slice(-maximum);
}

/** Validates model output and binds every opportunity to an exact retrieved source URL. */
export function parseOpportunityScan(options: OpportunityScanParseOptions): OpportunityAlert[] {
  const { raw, sources, interests, availableCapitalUsd } = options;
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 100_000) {
    throw new Error('Research model output is empty or exceeds the supported size.');
  }
  if (!Array.isArray(interests) || interests.length < 1 || interests.length > 20 ||
      interests.some((interest) => typeof interest !== 'string' || !interest.trim() || interest.trim().length > 160)) {
    throw new Error('At least one valid, bounded research interest is required.');
  }
  if (!Number.isFinite(availableCapitalUsd) || availableCapitalUsd < 0 ||
      availableCapitalUsd > 1_000_000_000_000) {
    throw new Error('Available capital must be a finite, non-negative supported amount.');
  }
  if (!Array.isArray(sources) || sources.length < 1 || sources.length > 50 ||
      sources.some((source) => !source || typeof source.url !== 'string' ||
        !/^https:\/\//i.test(source.url) || typeof source.title !== 'string' || !source.title.trim())) {
    throw new Error('Research sources must contain bounded, titled HTTPS references.');
  }
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const parsed: unknown = JSON.parse(cleaned);
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 5) {
    throw new Error('Research model returned an invalid opportunity list.');
  }
  const sourceByUrl = new Map(sources.map((source) => [source.url, source]));
  const now = options.now ?? new Date();

  return parsed.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('Research model returned an invalid opportunity.');
    }
    const item = entry as Record<string, unknown>;
    const textField = (key: string, max = 1200): string => {
      const value = item[key];
      if (typeof value !== 'string' || !value.trim()) throw new Error(`Research model omitted ${key}.`);
      return value.trim().slice(0, max);
    };
    const sourceUrls = Array.isArray(item.sourceUrls)
      ? item.sourceUrls.filter((value): value is string => typeof value === 'string')
      : [];
    const sourceReferences = [...new Set(sourceUrls)]
      .map((url) => sourceByUrl.get(url))
      .filter((source): source is ResearchSource => Boolean(source))
      .map((source) => ({ title: source.title, uri: source.url, publishedDate: source.publishedDate }));
    if (sourceReferences.length === 0) {
      throw new Error('Research model returned an opportunity without a matching retrieved source.');
    }
    if (typeof item.estimatedCapitalUsd !== 'number' || !Number.isFinite(item.estimatedCapitalUsd) || item.estimatedCapitalUsd < 0) {
      throw new Error('Research model returned an invalid capital estimate.');
    }
    if (item.kind !== 'Business' && item.kind !== 'Investment') {
      throw new Error('Research model returned an invalid opportunity kind.');
    }
    const listField = (key: string): string[] => Array.isArray(item[key])
      ? (item[key] as unknown[]).filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim().slice(0, 500)).filter(Boolean).slice(0, 8)
      : [];
    return {
      id: `alert-${now.getTime()}-${index}`,
      interestTopic: typeof item.interestTopic === 'string' && interests.includes(item.interestTopic)
        ? item.interestTopic : interests[index % interests.length],
      title: textField('title', 240),
      kind: item.kind,
      summary: textField('summary'),
      profitabilityAnalysis: textField('profitabilityAnalysis'),
      riskAnalysis: textField('riskAnalysis'),
      estimatedCapitalUsd: item.estimatedCapitalUsd,
      capitalFit: item.estimatedCapitalUsd <= availableCapitalUsd ? 'within_budget' : 'above_budget',
      verifiedSources: [],
      sourceReferences,
      evidenceStatus: 'source_referenced_model_analysis_not_independently_verified',
      sourceSupportedObservations: listField('sourceSupportedObservations'),
      estimatesAndAssumptions: listField('estimatesAndAssumptions'),
      nextAction: textField('nextAction'),
      status: 'new',
      createdAt: now.toISOString(),
    };
  });
}
