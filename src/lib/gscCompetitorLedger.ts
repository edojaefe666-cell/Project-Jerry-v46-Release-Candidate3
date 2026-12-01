import {
  assessGscCompetitorObservation,
  detectGscCompetitorChanges,
  validateGscCompetitorObservation,
  type GscCompetitorChange,
  type GscCompetitorOfferObservation,
  type GscCompetitorAssessment
} from './gscCompetitorIntelligence.ts';

export interface GscCompetitorObservationRepository {
  /** Append-only: implementations must reject an existing observation ID, never overwrite it. */
  append(observations: readonly GscCompetitorOfferObservation[]): Promise<void>;
  list(input?: { countryCode?: string; competitorName?: string; limit?: number }): Promise<readonly GscCompetitorOfferObservation[]>;
}

export interface GscCompetitorIngestionResult {
  accepted: number;
  rejected: readonly { observationId: string; reason: string }[];
  assessments: readonly GscCompetitorAssessment[];
  changes: readonly GscCompetitorChange[];
  generatedAt: string;
  executionAuthorized: false;
}

function offerKey(item: GscCompetitorOfferObservation): string {
  return [item.competitorName, item.offerName, item.countryCode, item.currency]
    .map(value => value.trim().toLocaleLowerCase('en-US')).join('|');
}

/**
 * Ingests already-captured public observations through an injected repository.
 * The repository owns durable storage; this service does not fetch pages or execute sales actions.
 */
export async function ingestGscCompetitorObservations(
  repository: GscCompetitorObservationRepository,
  incoming: readonly GscCompetitorOfferObservation[],
  now = Date.now()
): Promise<GscCompetitorIngestionResult> {
  if (!repository || !Array.isArray(incoming) || !Number.isFinite(now)) {
    throw new Error('Repository, observations and a valid ingestion time are required.');
  }
  const existing = await repository.list();
  const existingIds = new Set(existing.map(item => item.id));
  const accepted: GscCompetitorOfferObservation[] = [];
  const rejected: { observationId: string; reason: string }[] = [];
  const seenBatch = new Set<string>();

  for (const item of incoming) {
    try {
      validateGscCompetitorObservation(item, now);
      if (existingIds.has(item.id) || seenBatch.has(item.id)) {
        rejected.push({ observationId: item.id, reason: 'duplicate_observation_id' });
        continue;
      }
      seenBatch.add(item.id);
      accepted.push(Object.freeze({
        ...item,
        eligibleCountryCodes: Object.freeze([...item.eligibleCountryCodes])
      }));
    } catch (error) {
      rejected.push({
        observationId: typeof item?.id === 'string' ? item.id : 'unknown',
        reason: error instanceof Error ? error.message : 'invalid_observation'
      });
    }
  }

  const priorByOffer = new Map<string, GscCompetitorOfferObservation>();
  for (const item of existing) priorByOffer.set(offerKey(item), item);
  const changes: GscCompetitorChange[] = [];
  const assessments: GscCompetitorAssessment[] = [];
  for (const item of accepted) {
    const prior = priorByOffer.get(offerKey(item));
    if (prior) changes.push(...detectGscCompetitorChanges([prior], [item], now));
    assessments.push(assessGscCompetitorObservation(item, now));
    priorByOffer.set(offerKey(item), item);
  }
  if (accepted.length) await repository.append(accepted);
  return {
    accepted: accepted.length,
    rejected,
    assessments,
    changes,
    generatedAt: new Date(now).toISOString(),
    executionAuthorized: false
  };
}

/** Test/development adapter only. Replace with a transactional database repository in runtime. */
export class InMemoryGscCompetitorObservationRepository implements GscCompetitorObservationRepository {
  private readonly records = new Map<string, GscCompetitorOfferObservation>();

  async append(observations: readonly GscCompetitorOfferObservation[]): Promise<void> {
    const incomingIds = new Set<string>();
    for (const item of observations) {
      if (this.records.has(item.id) || incomingIds.has(item.id)) {
        throw new Error('Observation IDs are append-only and must be unique.');
      }
      incomingIds.add(item.id);
    }
    for (const item of observations) this.records.set(item.id, item);
  }

  async list(input: { countryCode?: string; competitorName?: string; limit?: number } = {}) {
    if (input.limit !== undefined && (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 1000)) {
      throw new Error('Observation list limit must be between 1 and 1000.');
    }
    return [...this.records.values()]
      .filter(item => !input.countryCode || item.countryCode === input.countryCode)
      .filter(item => !input.competitorName ||
        item.competitorName.toLocaleLowerCase('en-US') === input.competitorName.toLocaleLowerCase('en-US'))
      .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))
      .slice(0, input.limit ?? 1000);
  }
}
