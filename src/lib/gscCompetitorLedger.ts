import {
  assessGscCompetitorObservation,
  detectGscCompetitorChanges,
  validateGscCompetitorObservation,
  type GscCompetitorChange,
  type GscCompetitorOfferObservation,
  type GscCompetitorAssessment
} from './gscCompetitorIntelligence.ts';

export interface GscCompetitorObservationRepository {
  /** Exact ID lookup; must return every matching record regardless of history size. */
  findByIds(ids: readonly string[]): Promise<readonly GscCompetitorOfferObservation[]>;
  /** Return the newest record for each requested offer key, with no arbitrary history cap. */
  findLatestByOfferKeys(keys: readonly string[]): Promise<readonly GscCompetitorOfferObservation[]>;
  /** Append-only: implementations must atomically reject an existing observation ID. */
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

export function gscCompetitorOfferKey(item: GscCompetitorOfferObservation): string {
  return [item.competitorName, item.offerName, item.countryCode, item.currency]
    .map(value => value.trim().toLocaleLowerCase('en-US')).join('|');
}

/**
 * Ingests already-captured public observations through an injected repository.
 * Repository lookups are exact and unbounded by list pagination; append must enforce
 * uniqueness atomically (for example, a database unique constraint in a transaction).
 */
export async function ingestGscCompetitorObservations(
  repository: GscCompetitorObservationRepository,
  incoming: readonly GscCompetitorOfferObservation[],
  now = Date.now()
): Promise<GscCompetitorIngestionResult> {
  if (!repository || !Array.isArray(incoming) || !Number.isFinite(now)) {
    throw new Error('Repository, observations and a valid ingestion time are required.');
  }

  const rejected: { observationId: string; reason: string }[] = [];
  const candidates: GscCompetitorOfferObservation[] = [];
  const seenBatch = new Set<string>();
  for (const item of incoming) {
    try {
      validateGscCompetitorObservation(item, now);
      if (seenBatch.has(item.id)) {
        rejected.push({ observationId: item.id, reason: 'duplicate_observation_id' });
        continue;
      }
      seenBatch.add(item.id);
      candidates.push(item);
    } catch (error) {
      rejected.push({
        observationId: typeof item?.id === 'string' ? item.id : 'unknown',
        reason: error instanceof Error ? error.message : 'invalid_observation'
      });
    }
  }

  const [existingById, latestByOffer] = await Promise.all([
    repository.findByIds(candidates.map(item => item.id)),
    repository.findLatestByOfferKeys([...new Set(candidates.map(gscCompetitorOfferKey))])
  ]);
  const existingIds = new Set(existingById.map(item => item.id));
  const accepted = candidates
    .filter(item => {
      if (!existingIds.has(item.id)) return true;
      rejected.push({ observationId: item.id, reason: 'duplicate_observation_id' });
      return false;
    })
    .map(item => Object.freeze({
      ...item,
      eligibleCountryCodes: Object.freeze([...item.eligibleCountryCodes])
    }));

  const priorByOffer = new Map(latestByOffer.map(item => [gscCompetitorOfferKey(item), item]));
  const changes: GscCompetitorChange[] = [];
  const assessments: GscCompetitorAssessment[] = [];
  // Process snapshots chronologically so an out-of-order input batch still compares
  // each observation with the immediately preceding known snapshot.
  const chronological = [...accepted].sort((a, b) =>
    Date.parse(a.observedAt) - Date.parse(b.observedAt) || a.id.localeCompare(b.id)
  );
  for (const item of chronological) {
    const key = gscCompetitorOfferKey(item);
    const prior = priorByOffer.get(key);
    const itemTime = Date.parse(item.observedAt);
    const priorTime = prior ? Date.parse(prior.observedAt) : Number.NEGATIVE_INFINITY;
    const isNewer = !prior || itemTime > priorTime ||
      (itemTime === priorTime && item.id.localeCompare(prior.id) > 0);
    assessments.push(assessGscCompetitorObservation(item, now));
    // Older snapshots remain in append-only history, but must never roll the
    // comparison baseline backwards or generate a false reverse-change alert.
    if (!isNewer) continue;
    if (prior) changes.push(...detectGscCompetitorChanges([prior], [item], now));
    priorByOffer.set(key, item);
  }

  // A uniqueness conflict here is intentionally surfaced: the repository must make
  // append atomic, so concurrent ingestion cannot silently overwrite or double-insert.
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

  async findByIds(ids: readonly string[]): Promise<readonly GscCompetitorOfferObservation[]> {
    return ids.flatMap(id => {
      const item = this.records.get(id);
      return item ? [item] : [];
    });
  }

  async findLatestByOfferKeys(keys: readonly string[]): Promise<readonly GscCompetitorOfferObservation[]> {
    const wanted = new Set(keys);
    const latest = new Map<string, GscCompetitorOfferObservation>();
    for (const item of this.records.values()) {
      const key = gscCompetitorOfferKey(item);
      if (!wanted.has(key)) continue;
      const current = latest.get(key);
      if (!current ||
        Date.parse(item.observedAt) > Date.parse(current.observedAt) ||
        (Date.parse(item.observedAt) === Date.parse(current.observedAt) &&
          item.id.localeCompare(current.id) > 0)) {
        latest.set(key, item);
      }
    }
    return [...latest.values()];
  }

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
      .sort((a, b) =>
        Date.parse(b.observedAt) - Date.parse(a.observedAt) ||
        b.id.localeCompare(a.id)
      )
      .slice(0, input.limit ?? 1000);
  }
}
