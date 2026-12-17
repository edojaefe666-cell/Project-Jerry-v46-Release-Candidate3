export type BettingSettlementResult = 'win' | 'loss' | 'push' | 'void';

export interface BettingPredictionRecord {
  id: string;
  ownerUid: string;
  eventName: string;
  market: string;
  selection: string;
  decimalOdds?: number;
  modelProbabilityPct?: number;
  confidenceBasis: 'model-estimate' | 'historical-calibration' | 'unverified';
  sourceUrls?: string[];
  fixtureStartsAt?: string;
}

export interface BettingSettlementRecord {
  id: string;
  ownerUid: string;
  predictionId: string;
  result: BettingSettlementResult;
  settledAt: string;
  evidenceUrls: string[];
  verifiedBy: string;
  verificationNote?: string;
}

export interface BettingHistoryRow extends BettingPredictionRecord {
  createdAt: string;
  settlement: Omit<BettingSettlementRecord, 'ownerUid'> | null;
}

export interface BettingHistoryQueryable {
  query<T = Record<string, unknown>>(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: T[]; rowCount?: number | null }>;
}

function requireText(value: string, field: string, max = 500): string {
  const clean = value.trim();
  if (!clean || clean.length > max) throw new Error(`${field} is required and must be at most ${max} characters.`);
  return clean;
}

function cleanUrls(urls: readonly string[] = []): string[] {
  if (urls.length > 20) throw new Error('At most 20 evidence/source URLs are allowed.');
  const result = new Set<string>();
  for (const candidate of urls) {
    try {
      const url = new URL(candidate);
      if (url.protocol === 'https:' || url.protocol === 'http:') result.add(url.toString());
    } catch {
      throw new Error('Every evidence/source URL must be a valid HTTP(S) URL.');
    }
  }
  return [...result];
}

/** Persistence boundary. ownerUid must come from the authenticated server session. */
export class BettingHistoryStore {
  constructor(private readonly db: BettingHistoryQueryable) {}

  async recordPrediction(record: BettingPredictionRecord): Promise<void> {
    const ownerUid = requireText(record.ownerUid, 'Authenticated owner UID', 256);
    const id = requireText(record.id, 'Prediction ID', 128);
    const eventName = requireText(record.eventName, 'Event name');
    const market = requireText(record.market, 'Market', 120);
    const selection = requireText(record.selection, 'Selection', 200);
    if (record.decimalOdds !== undefined && (!Number.isFinite(record.decimalOdds) || record.decimalOdds <= 1 || record.decimalOdds > 10000)) {
      throw new Error('Decimal odds must be greater than 1 and no more than 10000.');
    }
    if (record.modelProbabilityPct !== undefined && (!Number.isFinite(record.modelProbabilityPct) || record.modelProbabilityPct < 0 || record.modelProbabilityPct > 100)) {
      throw new Error('Model probability must be between 0 and 100.');
    }
    const sourceUrls = cleanUrls(record.sourceUrls);
    const fixtureStartsAt = record.fixtureStartsAt
      ? new Date(record.fixtureStartsAt)
      : null;
    if (fixtureStartsAt && !Number.isFinite(fixtureStartsAt.getTime())) throw new Error('Fixture start must be a valid date.');
    await this.db.query(
      `INSERT INTO jerry_betting_predictions
       (id,owner_uid,event_name,market,selection,decimal_odds,model_probability_pct,confidence_basis,source_urls,fixture_starts_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)
       ON CONFLICT(owner_uid,id) DO NOTHING`,
      [id,ownerUid,eventName,market,selection,record.decimalOdds ?? null,record.modelProbabilityPct ?? null,
        record.confidenceBasis,JSON.stringify(sourceUrls),fixtureStartsAt],
    );
  }

  async settlePrediction(record: BettingSettlementRecord): Promise<void> {
    const ownerUid = requireText(record.ownerUid, 'Authenticated owner UID', 256);
    const id = requireText(record.id, 'Settlement ID', 128);
    const predictionId = requireText(record.predictionId, 'Prediction ID', 128);
    const verifiedBy = requireText(record.verifiedBy, 'Verifier', 256);
    const settledAt = new Date(record.settledAt);
    if (!Number.isFinite(settledAt.getTime())) throw new Error('Settlement time must be valid.');
    if (!['win','loss','push','void'].includes(record.result)) throw new Error('Unsupported settlement result.');
    const evidenceUrls = cleanUrls(record.evidenceUrls);
    if (evidenceUrls.length === 0) throw new Error('At least one result evidence URL is required.');
    const note = record.verificationNote?.trim() || null;
    if (note && note.length > 1000) throw new Error('Verification note must be at most 1000 characters.');
    const result = await this.db.query(
      `INSERT INTO jerry_betting_settlements
       (id,owner_uid,prediction_id,result,settled_at,evidence_urls,verified_by,verification_note)
       SELECT $1,$2,p.id,$4,$5,$6::jsonb,$7,$8
       FROM jerry_betting_predictions p
       WHERE p.owner_uid=$2 AND p.id=$3
       ON CONFLICT(owner_uid,prediction_id) DO NOTHING
       RETURNING id`,
      [id,ownerUid,predictionId,record.result,settledAt,JSON.stringify(evidenceUrls),verifiedBy,note],
    );
    if (!result.rowCount) {
      const existing = await this.db.query<{ id: string }>(
        'SELECT id FROM jerry_betting_predictions WHERE owner_uid=$1 AND id=$2',
        [ownerUid,predictionId],
      );
      if (!existing.rows.length) throw new Error('Prediction not found for this owner; no settlement was saved.');
      const settled = await this.db.query<{ id: string }>(
        'SELECT id FROM jerry_betting_settlements WHERE owner_uid=$1 AND prediction_id=$2',
        [ownerUid,predictionId],
      );
      if (settled.rows.length) throw new Error('This prediction already has a settlement. Existing results are immutable.');
      throw new Error('Settlement was not saved.');
    }
  }

  async listHistory(ownerUidInput: string, limit = 100): Promise<BettingHistoryRow[]> {
    const ownerUid = requireText(ownerUidInput, 'Authenticated owner UID', 256);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) throw new Error('History limit must be between 1 and 500.');
    const result = await this.db.query<Record<string, unknown>>(
      `SELECT p.id,p.owner_uid AS "ownerUid",p.event_name AS "eventName",p.market,p.selection,
        p.decimal_odds AS "decimalOdds",p.model_probability_pct AS "modelProbabilityPct",
        p.confidence_basis AS "confidenceBasis",p.source_urls AS "sourceUrls",
        p.fixture_starts_at AS "fixtureStartsAt",p.created_at AS "createdAt",
        s.id AS "settlementId",s.result AS "settlementResult",s.settled_at AS "settledAt",
        s.evidence_urls AS "evidenceUrls",s.verified_by AS "verifiedBy",s.verification_note AS "verificationNote"
       FROM jerry_betting_predictions p
       LEFT JOIN jerry_betting_settlements s
         ON s.owner_uid=p.owner_uid AND s.prediction_id=p.id
       WHERE p.owner_uid=$1
       ORDER BY p.created_at DESC
       LIMIT $2`,
      [ownerUid,limit],
    );
    return result.rows.map((row) => {
      const settlement = row.settlementId ? {
        id: String(row.settlementId),
        predictionId: String(row.id),
        result: row.settlementResult as BettingSettlementResult,
        settledAt: new Date(String(row.settledAt)).toISOString(),
        evidenceUrls: row.evidenceUrls as string[],
        verifiedBy: String(row.verifiedBy),
        ...(row.verificationNote ? { verificationNote: String(row.verificationNote) } : {}),
      } : null;
      return {
        id: String(row.id),
        ownerUid: String(row.ownerUid),
        eventName: String(row.eventName),
        market: String(row.market),
        selection: String(row.selection),
        ...(row.decimalOdds !== null ? { decimalOdds: Number(row.decimalOdds) } : {}),
        ...(row.modelProbabilityPct !== null ? { modelProbabilityPct: Number(row.modelProbabilityPct) } : {}),
        confidenceBasis: row.confidenceBasis as BettingPredictionRecord['confidenceBasis'],
        sourceUrls: row.sourceUrls as string[],
        ...(row.fixtureStartsAt ? { fixtureStartsAt: new Date(String(row.fixtureStartsAt)).toISOString() } : {}),
        createdAt: new Date(String(row.createdAt)).toISOString(),
        settlement,
      };
    });
  }
}
