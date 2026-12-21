import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { createPool } from './index.ts';
import { captureVerifiedSponsorshipSettlement } from '../lib/sponsorshipSettlementCapture.ts';
import type { SponsorshipSettlementExpectation, SponsorshipSettlementSource } from '../lib/receiptEvidenceVerification.ts';

export type SponsorshipReviewEventType =
  | 'source_checked' | 'eligibility_reviewed' | 'fit_scored' | 'proposal_drafted'
  | 'owner_approved' | 'owner_rejected' | 'submission_authorized' | 'submitted'
  | 'award_verified' | 'funds_received';

async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await createPool().connect();
  try {
    await client.query('BEGIN');
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function createSponsorshipProposalVersion(input: {
  uid: string;
  opportunityId: string;
  proposalText: string;
  sourceCheckedAt: string;
  fitScore?: number | null;
  evidence?: Record<string, unknown>;
}): Promise<{ version: number; sha256: string }> {
  if (!input.uid.trim()) throw new Error('Authenticated owner is required.');
  if (typeof input.proposalText !== 'string' || !input.proposalText.trim() || input.proposalText.length > 50000) {
    throw new Error('Proposal text must contain 1–50,000 characters.');
  }
  const checked = new Date(input.sourceCheckedAt);
  if (!Number.isFinite(checked.getTime()) || checked.getTime() > Date.now()) throw new Error('A valid, non-future source-check timestamp is required.');
  if (input.fitScore != null && (!Number.isInteger(input.fitScore) || input.fitScore < 0 || input.fitScore > 100)) {
    throw new Error('Fit score must be an integer from 0 to 100.');
  }
  const evidence = input.evidence ?? {};
  if (!evidence || Array.isArray(evidence) || typeof evidence !== 'object') throw new Error('Evidence metadata must be an object.');
  const digest = createHash('sha256').update(input.proposalText, 'utf8').digest('hex');
  return transaction(async (client) => {
    const owner = await client.query('SELECT id FROM users WHERE uid=$1', [input.uid.trim()]);
    if (!owner.rowCount) throw new Error('Authenticated owner was not found.');
    const opportunity = await client.query(
      'SELECT id FROM sponsorship_opportunities WHERE user_id=$1 AND id=$2::uuid FOR UPDATE',
      [owner.rows[0].id, input.opportunityId],
    );
    if (!opportunity.rowCount) throw new Error('Sponsorship opportunity was not found for this owner.');
    const next = await client.query(
      'SELECT COALESCE(MAX(proposal_version),0)+1 AS version FROM jerry_sponsorship_proposal_versions WHERE user_id=$1 AND opportunity_id=$2::uuid',
      [owner.rows[0].id, input.opportunityId],
    );
    const version = Number(next.rows[0].version);
    await client.query(
      `INSERT INTO jerry_sponsorship_proposal_versions
        (user_id,opportunity_id,proposal_version,proposal_text,proposal_sha256,source_checked_at,fit_score,evidence_json)
       VALUES($1,$2::uuid,$3,$4,$5,$6,$7,$8::jsonb)`,
      [owner.rows[0].id,input.opportunityId,version,input.proposalText,digest,checked.toISOString(),input.fitScore ?? null,JSON.stringify(evidence)],
    );
    await client.query(
      `INSERT INTO jerry_sponsorship_review_events
        (event_id,user_id,opportunity_id,proposal_version,event_type,actor_uid,evidence_reference,details_json)
       VALUES($1::uuid,$2,$3::uuid,$4,'proposal_drafted',$5,$6,$7::jsonb)`,
      [randomUUID(),owner.rows[0].id,input.opportunityId,version,input.uid.trim(),digest,JSON.stringify({ sha256: digest })],
    );
    return { version, sha256: digest };
  });
}

export async function appendSponsorshipReviewEvent(input: {
  uid: string;
  opportunityId: string;
  eventType: SponsorshipReviewEventType;
  proposalVersion?: number | null;
  evidenceReference?: string | null;
  details?: Record<string, unknown>;
}): Promise<string> {
  if (!input.uid.trim()) throw new Error('Authenticated owner is required.');
  if (!input.eventType || !['source_checked','eligibility_reviewed','fit_scored','proposal_drafted','owner_approved','owner_rejected','submission_authorized','submitted','award_verified','funds_received'].includes(input.eventType)) {
    throw new Error('Unsupported sponsorship review event.');
  }
  if (input.proposalVersion != null && (!Number.isInteger(input.proposalVersion) || input.proposalVersion < 1)) throw new Error('Proposal version is invalid.');
  const details = input.details ?? {};
  if (!details || Array.isArray(details) || typeof details !== 'object') throw new Error('Event details must be an object.');
  const eventId = randomUUID();
  await transaction(async (client) => {
    const owner = await client.query('SELECT id FROM users WHERE uid=$1', [input.uid.trim()]);
    if (!owner.rowCount) throw new Error('Authenticated owner was not found.');
    const opportunity = await client.query(
      'SELECT id FROM sponsorship_opportunities WHERE user_id=$1 AND id=$2::uuid',
      [owner.rows[0].id,input.opportunityId],
    );
    if (!opportunity.rowCount) throw new Error('Sponsorship opportunity was not found for this owner.');
    await client.query(
      `INSERT INTO jerry_sponsorship_review_events
        (event_id,user_id,opportunity_id,proposal_version,event_type,actor_uid,evidence_reference,details_json)
       VALUES($1::uuid,$2,$3::uuid,$4,$5,$6,$7,$8::jsonb)`,
      [eventId,owner.rows[0].id,input.opportunityId,input.proposalVersion ?? null,input.eventType,input.uid.trim(),input.evidenceReference ?? null,JSON.stringify(details)],
    );
  });
  return eventId;
}

export async function listSponsorshipReviewHistory(uid: string, opportunityId: string): Promise<Array<Record<string, unknown>>> {
  if (!uid.trim()) throw new Error('Authenticated owner is required.');
  const result = await createPool().query(
    `SELECT e.event_id::text,e.event_type,e.actor_uid,e.proposal_version,
            e.evidence_reference,e.details_json,e.created_at
       FROM jerry_sponsorship_review_events e
       JOIN users u ON u.id=e.user_id
      WHERE u.uid=$1 AND e.opportunity_id=$2::uuid
      ORDER BY e.created_at ASC,e.event_id ASC`,
    [uid.trim(),opportunityId],
  );
  return result.rows;
}

export async function listSponsorshipProposalVersions(uid: string, opportunityId: string): Promise<Array<Record<string, unknown>>> {
  if (!uid.trim()) throw new Error('Authenticated owner is required.');
  const result = await createPool().query(
    `SELECT v.proposal_version,v.proposal_text,v.proposal_sha256,v.source_checked_at,
            v.fit_score,v.evidence_json,v.created_at
       FROM jerry_sponsorship_proposal_versions v
       JOIN users u ON u.id=v.user_id
      WHERE u.uid=$1 AND v.opportunity_id=$2::uuid
      ORDER BY v.proposal_version DESC`,
    [uid.trim(),opportunityId],
  );
  return result.rows;
}

export async function listSponsorshipOpportunities(uid: string): Promise<Array<Record<string, unknown>>> {
  if (!uid.trim()) throw new Error('Authenticated owner is required.');
  const result = await createPool().query(
    `SELECT o.id::text,o.sponsor_name,o.program_name,o.source_url,o.geography,
            o.deadline_at,o.eligibility_status,o.status,o.amount_minor_units::text,
            o.currency,o.created_at
       FROM sponsorship_opportunities o
       JOIN users u ON u.id=o.user_id
      WHERE u.uid=$1
      ORDER BY CASE WHEN o.deadline_at IS NULL THEN 1 ELSE 0 END,
               o.deadline_at ASC,o.created_at DESC
      LIMIT 200`,
    [uid.trim()],
  );
  return result.rows;
}

export async function createSponsorshipOpportunity(input: {
  uid: string;
  sponsorName: string;
  programName: string;
  sourceUrl: string;
  geography?: string | null;
  deadlineAt?: string | null;
}): Promise<{ id: string }> {
  if (!input.uid.trim()) throw new Error('Authenticated owner is required.');
  const sponsorName = input.sponsorName.trim();
  const programName = input.programName.trim();
  if (!sponsorName || sponsorName.length > 200) throw new Error('Sponsor name must contain 1–200 characters.');
  if (!programName || programName.length > 240) throw new Error('Programme name must contain 1–240 characters.');
  let source: URL;
  try { source = new URL(input.sourceUrl); } catch { throw new Error('An official HTTPS programme source is required.'); }
  if (source.protocol !== 'https:' || source.username || source.password || input.sourceUrl.length > 2048) {
    throw new Error('An official HTTPS programme source is required.');
  }
  const geography = input.geography?.trim() || null;
  if (geography && geography.length > 160) throw new Error('Geography must be 160 characters or fewer.');
  let deadline: string | null = null;
  if (input.deadlineAt) {
    const parsed = new Date(input.deadlineAt);
    if (!Number.isFinite(parsed.getTime())) throw new Error('Deadline must be a valid date.');
    deadline = parsed.toISOString();
  }
  const id = randomUUID();
  await transaction(async client => {
    const owner = await client.query('SELECT id FROM users WHERE uid=$1', [input.uid.trim()]);
    if (!owner.rowCount) throw new Error('Authenticated owner was not found.');
    await client.query(
      `INSERT INTO sponsorship_opportunities
        (id,user_id,idempotency_key,sponsor_name,program_name,source_url,opportunity_type,geography,deadline_at,eligibility_status,status)
       VALUES($1::uuid,$2,$3,$4,$5,$6,'sponsorship',$7,$8::timestamptz,'unknown','discovered')`,
      [id,owner.rows[0].id,randomUUID(),sponsorName,programName,source.toString(),geography,deadline],
    );
  });
  return { id };
}


/**
 * Persist a provider-authenticated sponsorship settlement receipt.
 * This trusted server function is intentionally not exposed through the generic
 * owner review-event route. It records settlement evidence only; journal posting
 * and reconciliation remain separate required steps.
 */
export async function recordVerifiedSponsorshipSettlement(input: {
  opportunityId: string;
  expected: SponsorshipSettlementExpectation;
  source: SponsorshipSettlementSource;
  now?: Date;
}): Promise<{ eventId: string; evidenceSha256: string; replayed: boolean }> {
  const capture = await captureVerifiedSponsorshipSettlement(input.expected, input.source, input.now ?? new Date());
  const eventId = randomUUID();
  return transaction(async client => {
    const owner = await client.query('SELECT id FROM users WHERE uid=$1', [input.expected.ownerUid.trim()]);
    if (!owner.rowCount) throw new Error('Authenticated owner was not found.');
    const opportunity = await client.query(
      `SELECT id, amount_minor_units::text, currency
         FROM sponsorship_opportunities
        WHERE user_id=$1 AND id=$2::uuid FOR UPDATE`,
      [owner.rows[0].id, input.opportunityId],
    );
    if (!opportunity.rowCount) throw new Error('Sponsorship opportunity was not found for this owner.');
    const row = opportunity.rows[0];
    if (row.amount_minor_units != null &&
        (String(row.amount_minor_units) !== capture.amountMinorUnits || String(row.currency ?? '').toUpperCase() !== capture.currency)) {
      throw new Error('Verified provider settlement does not match the opportunity amount and currency.');
    }
    const prior = await client.query(
      `SELECT event_id::text, details_json
         FROM jerry_sponsorship_review_events
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND event_type='funds_received'
          AND details_json->'financialEvidence'->>'settlementReference'=$3
        ORDER BY created_at ASC,event_id ASC LIMIT 1`,
      [owner.rows[0].id, input.opportunityId, capture.settlementReference],
    );
    if (prior.rowCount) {
      const priorEvidence = prior.rows[0].details_json?.financialEvidence;
      if (priorEvidence?.evidenceSha256 !== capture.evidenceSha256) {
        throw new Error('Settlement reference already exists with different provider evidence; manual review is required.');
      }
      return { eventId: prior.rows[0].event_id as string, evidenceSha256: capture.evidenceSha256, replayed: true };
    }
    await client.query(
      `INSERT INTO jerry_sponsorship_review_events
        (event_id,user_id,opportunity_id,event_type,actor_uid,evidence_reference,details_json)
       VALUES($1::uuid,$2,$3::uuid,'funds_received',$4,$5,$6::jsonb)`,
      [
        eventId, owner.rows[0].id, input.opportunityId, input.expected.ownerUid.trim(),
        capture.evidenceSha256, JSON.stringify({ financialEvidence: capture }),
      ],
    );
    return { eventId, evidenceSha256: capture.evidenceSha256, replayed: false };
  });
}
