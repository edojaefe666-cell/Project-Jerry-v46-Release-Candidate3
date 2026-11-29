import type { Pool } from 'pg';
import { createPool } from './index.ts';
import type { BookPatchDelivery } from '../lib/bookCodeUpgradeDelivery.ts';

export type BookPatchReviewDecision = 'approved_for_code_review' | 'rejected';

export interface StoredBookPatchReviewDecision {
  ownerUid: string;
  proposalId: string;
  proposalSha256: string;
  decision: BookPatchReviewDecision;
  decidedAt: string;
}

const pool: Pool = createPool();

function mapDecision(row: Record<string, any> | undefined): StoredBookPatchReviewDecision | null {
  if (!row) return null;
  return {
    ownerUid: String(row.owner_uid),
    proposalId: String(row.proposal_id),
    proposalSha256: String(row.proposal_sha256),
    decision: row.decision,
    decidedAt: new Date(row.decided_at).toISOString(),
  };
}

/** All lookups and writes are scoped by the authenticated Firebase owner UID. */
export class BookPatchDeliveryStore {
  constructor(private readonly database: Pool = pool) {}

  async decide(
    ownerUid: string,
    proposalId: string,
    proposalSha256: string,
    decision: BookPatchReviewDecision,
  ): Promise<StoredBookPatchReviewDecision> {
    if (!ownerUid.trim() || !proposalId.trim() || !/^[a-f0-9]{64}$/.test(proposalSha256)) {
      throw new Error('A valid owner, proposal and SHA-256 digest are required.');
    }
    const result = await this.database.query(
      `INSERT INTO jerry_book_patch_review_decisions
       (owner_uid, proposal_id, proposal_sha256, decision, decided_at)
       VALUES ($1,$2,$3,$4,now())
       ON CONFLICT (owner_uid, proposal_id) DO UPDATE
       SET decided_at=jerry_book_patch_review_decisions.decided_at
       WHERE jerry_book_patch_review_decisions.proposal_sha256=EXCLUDED.proposal_sha256
         AND jerry_book_patch_review_decisions.decision=EXCLUDED.decision
       RETURNING owner_uid,proposal_id,proposal_sha256,decision,decided_at`,
      [ownerUid, proposalId, proposalSha256, decision],
    );
    const mapped = mapDecision(result.rows[0]);
    if (!mapped) throw new Error('A conflicting or stale owner decision already exists for this proposal.');
    return mapped;
  }

  async getDecision(ownerUid: string, proposalId: string): Promise<StoredBookPatchReviewDecision | null> {
    const result = await this.database.query(
      `SELECT owner_uid,proposal_id,proposal_sha256,decision,decided_at
       FROM jerry_book_patch_review_decisions
       WHERE owner_uid=$1 AND proposal_id=$2`,
      [ownerUid, proposalId],
    );
    return mapDecision(result.rows[0]);
  }

  async listDecisions(ownerUid: string, limit = 50): Promise<StoredBookPatchReviewDecision[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new Error('limit must be between 1 and 100.');
    }
    const result = await this.database.query(
      `SELECT owner_uid,proposal_id,proposal_sha256,decision,decided_at
       FROM jerry_book_patch_review_decisions
       WHERE owner_uid=$1 ORDER BY decided_at DESC LIMIT $2`,
      [ownerUid, limit],
    );
    return result.rows.map(row => mapDecision(row)!).filter(Boolean);
  }

  async saveDelivery(ownerUid: string, delivery: BookPatchDelivery): Promise<BookPatchDelivery> {
    if (!ownerUid.trim() || !delivery.id.trim() || !delivery.proposalId.trim()) {
      throw new Error('Owner, delivery and proposal identifiers are required.');
    }
    const client = await this.database.connect();
    try {
      await client.query('BEGIN');
      const decision = await client.query(
        `SELECT proposal_sha256,decision FROM jerry_book_patch_review_decisions
         WHERE owner_uid=$1 AND proposal_id=$2 FOR SHARE`,
        [ownerUid, delivery.proposalId],
      );
      if (!decision.rows[0] || decision.rows[0].decision !== 'approved_for_code_review' ||
          decision.rows[0].proposal_sha256 !== delivery.proposalDigest) {
        throw new Error('No matching owner approval exists for this exact proposal.');
      }
      const inserted = await client.query(
        `INSERT INTO jerry_book_patch_deliveries
         (owner_uid,delivery_id,proposal_id,proposal_sha256,status,delivery_json)
         VALUES($1,$2,$3,$4,$5,$6::jsonb)
         ON CONFLICT (owner_uid,delivery_id) DO NOTHING
         RETURNING delivery_json`,
        [ownerUid, delivery.id, delivery.proposalId, delivery.proposalDigest,
          delivery.status, JSON.stringify(delivery)],
      );
      let row = inserted.rows[0]?.delivery_json as BookPatchDelivery | undefined;
      if (!row) {
        const existing = await client.query(
          `SELECT delivery_json FROM jerry_book_patch_deliveries
           WHERE owner_uid=$1 AND delivery_id=$2 FOR SHARE`,
          [ownerUid, delivery.id],
        );
        row = existing.rows[0]?.delivery_json as BookPatchDelivery | undefined;
        if (!row || row.verificationDigest !== delivery.verificationDigest ||
            row.proposalDigest !== delivery.proposalDigest) {
          throw new Error('Delivery identifier already exists with different verification evidence.');
        }
      }
      await client.query('COMMIT');
      return row;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getDelivery(ownerUid: string, deliveryId: string): Promise<BookPatchDelivery | null> {
    const result = await this.database.query(
      `SELECT delivery_json FROM jerry_book_patch_deliveries
       WHERE owner_uid=$1 AND delivery_id=$2`,
      [ownerUid, deliveryId],
    );
    return (result.rows[0]?.delivery_json as BookPatchDelivery | undefined) ?? null;
  }

  async listDeliveries(ownerUid: string, limit = 50): Promise<BookPatchDelivery[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new Error('limit must be between 1 and 100.');
    }
    const result = await this.database.query(
      `SELECT delivery_json FROM jerry_book_patch_deliveries
       WHERE owner_uid=$1 ORDER BY created_at DESC LIMIT $2`,
      [ownerUid, limit],
    );
    return result.rows.map(row => row.delivery_json as BookPatchDelivery);
  }
}
