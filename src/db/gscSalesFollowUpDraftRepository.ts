import { createHash, randomUUID } from 'node:crypto';
import type { GscPostgresPool } from './gscCompetitorObservationRepository.ts';
import { createSalesFollowUpDraft, type SalesFollowUpPermission } from '../lib/salesFollowUpDraft.ts';

interface ProspectSnapshot {
  prospectId: string;
  buyerProblem: string;
  evidenceSummary: string;
  contactPermissionStatus: SalesFollowUpPermission;
  suppressed: boolean;
}

export interface PersistedSalesFollowUpDraft {
  id: string;
  prospectId: string;
  subject: string;
  body: string;
  permissionStatus: SalesFollowUpPermission;
  reviewStatus: 'pending' | 'approved' | 'rejected';
  evidenceFingerprint: string;
  buyerProblem?: string;
  evidenceSummary?: string;
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
}

function bounded(value: unknown, min: number, max: number, field: string): string {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(`${field} is invalid.`);
  }
  return value.trim();
}

/**
 * Persists a factual draft snapshot for the authenticated owner.
 * This repository never sends messages or changes the prospect funnel stage.
 */
export class PostgresGscSalesFollowUpDraftRepository {
  private readonly ownerUid: string;

  constructor(private readonly pool: GscPostgresPool, ownerUid: string) {
    this.ownerUid = bounded(ownerUid, 1, 256, 'Authenticated owner UID');
    if (!pool || typeof pool.connect !== 'function') throw new Error('A PostgreSQL pool is required.');
  }

  async createPending(input: {
    prospectId: string;
    businessName: string;
    recipientName?: string;
    idempotencyKey: string;
  }): Promise<PersistedSalesFollowUpDraft> {
    const prospectId = bounded(input.prospectId, 1, 80, 'Prospect ID');
    const businessName = bounded(input.businessName, 1, 160, 'Business name');
    const recipientName = input.recipientName === undefined ? null : bounded(input.recipientName, 1, 100, 'Recipient name');
    const idempotencyKey = bounded(input.idempotencyKey, 8, 128, 'Idempotency key');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const selected = await client.query<ProspectSnapshot>(
        `SELECT prospect_id AS "prospectId",buyer_problem AS "buyerProblem",
          evidence_summary AS "evidenceSummary",
          contact_permission_status AS "contactPermissionStatus",suppressed
         FROM jerry_gsc_prospects
         WHERE owner_uid=$1 AND prospect_id=$2
         FOR SHARE`,
        [this.ownerUid, prospectId],
      );
      const prospect = selected.rows[0];
      if (!prospect) throw new Error('Prospect was not found in this owner account.');
      const draft = createSalesFollowUpDraft({
        businessName, recipientName: recipientName ?? undefined,
        buyerProblem: prospect.buyerProblem,
        evidenceSummary: prospect.evidenceSummary,
        contactPermissionStatus: prospect.contactPermissionStatus,
        suppressed: prospect.suppressed,
      });
      if (draft.status !== 'draft_ready' || !draft.subject || !draft.body) {
        throw new Error('Suppressed or opted-out prospects cannot enter the sales follow-up review queue.');
      }
      const evidenceFingerprint = createHash('sha256').update(JSON.stringify({
        prospectId, buyerProblem: prospect.buyerProblem, evidenceSummary: prospect.evidenceSummary,
        permissionStatus: prospect.contactPermissionStatus, suppressed: prospect.suppressed,
        businessName, recipientName,
      })).digest('hex');
      const draftId = randomUUID();
      const inserted = await client.query<PersistedSalesFollowUpDraft>(
        `INSERT INTO jerry_gsc_sales_follow_up_drafts
          (owner_uid,draft_id,prospect_id,idempotency_key,evidence_fingerprint,business_name,
           recipient_name,subject,body,permission_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (owner_uid,idempotency_key) DO NOTHING
         RETURNING draft_id AS id,prospect_id AS "prospectId",subject,body,
           permission_status AS "permissionStatus",review_status AS "reviewStatus",
           evidence_fingerprint AS "evidenceFingerprint",created_at AS "createdAt",
           reviewed_at AS "reviewedAt",review_note AS "reviewNote"`,
        [this.ownerUid,draftId,prospectId,idempotencyKey,evidenceFingerprint,businessName,
         recipientName,draft.subject,draft.body,prospect.contactPermissionStatus],
      );
      let record = inserted.rows[0];
      if (!record) {
        const existing = await client.query<PersistedSalesFollowUpDraft>(
          `SELECT draft_id AS id,prospect_id AS "prospectId",subject,body,
            permission_status AS "permissionStatus",review_status AS "reviewStatus",
            evidence_fingerprint AS "evidenceFingerprint",created_at AS "createdAt",
            reviewed_at AS "reviewedAt",review_note AS "reviewNote"
           FROM jerry_gsc_sales_follow_up_drafts
           WHERE owner_uid=$1 AND idempotency_key=$2`,
          [this.ownerUid,idempotencyKey],
        );
        record = existing.rows[0];
        if (!record || record.prospectId !== prospectId || record.evidenceFingerprint !== evidenceFingerprint) {
          throw new Error('Idempotency key was already used for a different sales follow-up draft.');
        }
      } else {
        await client.query(
          `INSERT INTO jerry_gsc_sales_follow_up_draft_events
            (event_id,owner_uid,draft_id,event_type,actor_uid,details)
           VALUES ($1,$2,$3,'created',$2,$4::jsonb)`,
          [randomUUID(),this.ownerUid,record.id,JSON.stringify({prospectId,evidenceFingerprint,buyerProblem:prospect.buyerProblem,evidenceSummary:prospect.evidenceSummary})],
        );
      }
      await client.query('COMMIT');
      return record;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async decideReview(input: {
    draftId: string;
    decision: 'approved' | 'rejected';
    reviewNote?: string;
  }): Promise<PersistedSalesFollowUpDraft> {
    const draftId = bounded(input.draftId, 1, 80, 'Draft ID');
    if (input.decision !== 'approved' && input.decision !== 'rejected') {
      throw new Error('Review decision must be approved or rejected.');
    }
    const reviewNote = input.reviewNote === undefined ? null : bounded(input.reviewNote, 1, 1000, 'Review note');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<PersistedSalesFollowUpDraft>(
        `SELECT draft_id AS id,prospect_id AS "prospectId",subject,body,
          permission_status AS "permissionStatus",review_status AS "reviewStatus",
          evidence_fingerprint AS "evidenceFingerprint",created_at AS "createdAt",
          reviewed_at AS "reviewedAt",review_note AS "reviewNote"
         FROM jerry_gsc_sales_follow_up_drafts
         WHERE owner_uid=$1 AND draft_id=$2 FOR UPDATE`,
        [this.ownerUid,draftId],
      );
      const existing = current.rows[0];
      if (!existing) throw new Error('Sales follow-up draft was not found in this owner account.');
      if (existing.reviewStatus !== 'pending') {
        throw new Error(`Sales follow-up draft was already reviewed as ${existing.reviewStatus}.`);
      }
      const updated = await client.query<PersistedSalesFollowUpDraft>(
        `UPDATE jerry_gsc_sales_follow_up_drafts
         SET review_status=$3,reviewed_at=now(),reviewed_by_uid=$1,review_note=$4
         WHERE owner_uid=$1 AND draft_id=$2 AND review_status='pending'
         RETURNING draft_id AS id,prospect_id AS "prospectId",subject,body,
           permission_status AS "permissionStatus",review_status AS "reviewStatus",
           evidence_fingerprint AS "evidenceFingerprint",created_at AS "createdAt",
           reviewed_at AS "reviewedAt",review_note AS "reviewNote"`,
        [this.ownerUid,draftId,input.decision,reviewNote],
      );
      const record = updated.rows[0];
      if (!record) throw new Error('Sales follow-up draft review lost its pending-state race.');
      await client.query(
        `INSERT INTO jerry_gsc_sales_follow_up_draft_events
          (event_id,owner_uid,draft_id,event_type,actor_uid,details)
         VALUES ($1,$2,$3,$4,$2,$5::jsonb)`,
        [randomUUID(),this.ownerUid,draftId,input.decision,JSON.stringify({reviewNote})],
      );
      await client.query('COMMIT');
      return record;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getByIdempotencyKey(idempotencyKeyInput: string): Promise<PersistedSalesFollowUpDraft | null> {
    const idempotencyKey = bounded(idempotencyKeyInput, 8, 128, 'Idempotency key');
    const result = await this.pool.query<PersistedSalesFollowUpDraft>(
      `SELECT draft_id AS id,prospect_id AS "prospectId",subject,body,
        permission_status AS "permissionStatus",review_status AS "reviewStatus",
        evidence_fingerprint AS "evidenceFingerprint",created_at AS "createdAt",
        reviewed_at AS "reviewedAt",review_note AS "reviewNote"
       FROM jerry_gsc_sales_follow_up_drafts
       WHERE owner_uid=$1 AND idempotency_key=$2`,
      [this.ownerUid,idempotencyKey],
    );
    return result.rows[0] ?? null;
  }

  async listPending(limit = 100): Promise<PersistedSalesFollowUpDraft[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('Limit must be between 1 and 200.');
    const result = await this.pool.query<PersistedSalesFollowUpDraft>(
      `SELECT drafts.draft_id AS id,drafts.prospect_id AS "prospectId",drafts.subject,drafts.body,
        drafts.permission_status AS "permissionStatus",drafts.review_status AS "reviewStatus",
        drafts.evidence_fingerprint AS "evidenceFingerprint",
        created_event.details->>'buyerProblem' AS "buyerProblem",
        created_event.details->>'evidenceSummary' AS "evidenceSummary",
        drafts.created_at AS "createdAt",drafts.reviewed_at AS "reviewedAt",
        drafts.review_note AS "reviewNote"
       FROM jerry_gsc_sales_follow_up_drafts AS drafts
       LEFT JOIN jerry_gsc_sales_follow_up_draft_events AS created_event
         ON created_event.owner_uid=drafts.owner_uid
        AND created_event.draft_id=drafts.draft_id
        AND created_event.event_type='created'
       WHERE drafts.owner_uid=$1 AND drafts.review_status='pending'
       ORDER BY drafts.created_at,drafts.draft_id LIMIT $2`,
      [this.ownerUid,limit],
    );
    return result.rows;
  }
}
