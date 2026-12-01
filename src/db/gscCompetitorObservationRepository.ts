import {
  gscCompetitorOfferKey,
  type GscCompetitorObservationRepository
} from '../lib/gscCompetitorLedger.ts';
import type { GscCompetitorOfferObservation } from '../lib/gscCompetitorIntelligence.ts';

type QueryResult<Row> = { rows: Row[] };
type Queryable = {
  query<Row = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
};
type PgClient = Queryable & { release(): void };
export type GscPostgresPool = Queryable & { connect(): Promise<PgClient> };

type StoredRow = { payload: GscCompetitorOfferObservation };

function requireOwnerUid(value: string): string {
  const ownerUid = value.trim();
  if (!ownerUid || ownerUid.length > 256) throw new Error('A valid authenticated owner UID is required.');
  return ownerUid;
}

/**
 * PostgreSQL-backed, owner-scoped competitor observation repository.
 * Construct only with the UID from the authenticated server session, never request JSON.
 */
export class PostgresGscCompetitorObservationRepository implements GscCompetitorObservationRepository {
  private readonly ownerUid: string;

  constructor(private readonly pool: GscPostgresPool, ownerUid: string) {
    if (!pool || typeof pool.connect !== 'function') throw new Error('A PostgreSQL pool is required.');
    this.ownerUid = requireOwnerUid(ownerUid);
  }

  async findByIds(ids: readonly string[]): Promise<readonly GscCompetitorOfferObservation[]> {
    if (!ids.length) return [];
    const result = await this.pool.query<StoredRow>(
      'SELECT payload FROM jerry_gsc_competitor_observations WHERE owner_uid=$1 AND observation_id = ANY($2::text[])',
      [this.ownerUid, [...new Set(ids)]]
    );
    return result.rows.map(row => row.payload);
  }

  async findLatestByOfferKeys(keys: readonly string[]): Promise<readonly GscCompetitorOfferObservation[]> {
    if (!keys.length) return [];
    const result = await this.pool.query<StoredRow>(
      `SELECT DISTINCT ON (offer_key) payload
         FROM jerry_gsc_competitor_observations
        WHERE owner_uid=$1 AND offer_key = ANY($2::text[])
        ORDER BY offer_key, observed_at DESC, observation_id DESC`,
      [this.ownerUid, [...new Set(keys)]]
    );
    return result.rows.map(row => row.payload);
  }

  async append(observations: readonly GscCompetitorOfferObservation[]): Promise<void> {
    if (!observations.length) return;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of observations) {
        await client.query(
          `INSERT INTO jerry_gsc_competitor_observations
             (owner_uid, observation_id, offer_key, observed_at, payload)
           VALUES ($1,$2,$3,$4,$5::jsonb)`,
          [this.ownerUid, item.id, gscCompetitorOfferKey(item), item.observedAt, JSON.stringify(item)]
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* preserve the original insert failure */ }
      throw error;
    } finally {
      client.release();
    }
  }

  async list(input: { countryCode?: string; competitorName?: string; limit?: number } = {}) {
    const limit = input.limit ?? 100;
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
      throw new Error('Observation list limit must be between 1 and 1000.');
    }
    const result = await this.pool.query<StoredRow>(
      `SELECT payload
         FROM jerry_gsc_competitor_observations
        WHERE owner_uid=$1
          AND ($2::text IS NULL OR payload->>'countryCode'=$2)
          AND ($3::text IS NULL OR lower(payload->>'competitorName')=lower($3))
        ORDER BY observed_at DESC, observation_id DESC
        LIMIT $4`,
      [this.ownerUid, input.countryCode ?? null, input.competitorName ?? null, limit]
    );
    return result.rows.map(row => row.payload);
  }
}
