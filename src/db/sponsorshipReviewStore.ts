import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { createPool } from './index.ts';
import { postJournalEntryInTransaction } from './journal.ts';
import { withSharedExecutionLease } from './executionControl.ts';
import { captureVerifiedSponsorshipSettlement } from '../lib/sponsorshipSettlementCapture.ts';
import type { SponsorshipSettlementExpectation, SponsorshipSettlementSource } from '../lib/receiptEvidenceVerification.ts';
import { verifySponsorshipFulfilmentClaim, type SponsorshipFulfilmentClaim, type TrustedSponsorshipFulfilmentAdapter } from '../lib/sponsorshipFulfilmentEvidence.ts';
import { verifySponsorshipAgreement, type SponsorshipAgreementVerificationClaim, type TrustedSponsorshipAgreementAdapter } from '../lib/sponsorshipAgreementEvidence.ts';
import { evaluateSponsorshipRevenueRecognition } from '../lib/sponsorshipRevenueRecognition.ts';
import { verifySponsorshipBankReconciliation, type TrustedSponsorshipBankFeedAdapter } from '../lib/sponsorshipBankFeedEvidence.ts';
import type { SponsorshipReconciliationExpectation } from '../lib/sponsorshipReconciliation.ts';

export type SponsorshipReviewEventType =
  | 'source_checked' | 'eligibility_reviewed' | 'fit_scored' | 'proposal_drafted'
  | 'owner_approved' | 'owner_rejected' | 'submission_authorized' | 'submitted'
  | 'award_verified' | 'funds_received' | 'fulfilment_verified';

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
  // This generic append API is intentionally limited to manual owner-review events.
  // Server-generated source, fit, settlement and fulfilment events use dedicated paths.
  if (!['eligibility_reviewed','owner_approved','owner_rejected'].includes(input.eventType)) {
    throw new Error('Only manual owner-review events may use the generic append path.');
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

export async function listSponsorshipReceiptJournalLinks(uid: string, opportunityId: string): Promise<Array<Record<string, unknown>>> {
  if (!uid.trim()) throw new Error('Authenticated owner is required.');
  const result = await createPool().query(
    `SELECT l.receipt_event_id::text,l.journal_entry_id::text,l.evidence_sha256,
            l.amount_minor_units::text,l.currency,l.created_at
       FROM jerry_sponsorship_receipt_journal_links l
       JOIN users u ON u.id=l.user_id
      WHERE u.uid=$1 AND l.opportunity_id=$2::uuid
      ORDER BY l.created_at ASC,l.receipt_event_id ASC`,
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
 * Post a provider-verified sponsorship receipt to the existing double-entry
 * journal. Cash is debited to a clearing asset and credited to deferred
 * sponsorship income: receipt alone is not evidence that performance
 * obligations are complete or revenue is earned. Reconciliation is separate.
 */
export async function postVerifiedSponsorshipReceiptToJournal(input: {
  uid: string;
  opportunityId: string;
  receiptEventId: string;
}): Promise<{ journalEntryId: string; replayed: boolean }> {
  const uid = input.uid?.trim();
  if (!uid) throw new Error('Authenticated owner is required.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.opportunityId) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.receiptEventId)) {
    throw new Error('Valid opportunity and receipt event IDs are required.');
  }
  return withSharedExecutionLease(() => transaction(async client => {
    const owner = await client.query('SELECT id FROM users WHERE uid=$1', [uid]);
    if (!owner.rowCount) throw new Error('Authenticated owner was not found.');
    const receipt = await client.query(
      `SELECT e.event_id::text,e.details_json,e.evidence_reference
         FROM jerry_sponsorship_review_events e
        WHERE e.user_id=$1 AND e.opportunity_id=$2::uuid
          AND e.event_id=$3::uuid AND e.event_type='funds_received'
        FOR UPDATE`,
      [owner.rows[0].id,input.opportunityId,input.receiptEventId],
    );
    if (!receipt.rowCount) throw new Error('Verified sponsorship receipt was not found for this owner.');
    const evidence = receipt.rows[0].details_json?.financialEvidence;
    if (!evidence || evidence.ownerUid !== uid || evidence.settlementStatus !== 'settled' ||
        evidence.ledgerStatus !== 'not_posted' || evidence.journalStatus !== 'not_posted' ||
        evidence.reconciliationStatus !== 'not_reconciled' ||
        !/^[a-f0-9]{64}$/.test(evidence.evidenceSha256 ?? '') ||
        receipt.rows[0].evidence_reference !== evidence.evidenceSha256 ||
        !/^(0|[1-9][0-9]*)$/.test(evidence.amountMinorUnits ?? '') ||
        BigInt(evidence.amountMinorUnits) <= 0n ||
        !/^[A-Z]{3}$/.test(evidence.currency ?? '') ||
        !evidence.settlementReference || !evidence.providerAccountRef ||
        !evidence.providerEvidenceReference) {
      throw new Error('Receipt evidence is incomplete, already posted, or does not match its immutable evidence reference.');
    }
    const amount = BigInt(evidence.amountMinorUnits);
    if (amount > 9_223_372_036_854_775_807n) throw new Error('Receipt amount exceeds journal BIGINT capacity.');
    const result = await postJournalEntryInTransaction(client, {
      uid, userId: Number(owner.rows[0].id),
      idempotencyKey: `sponsorship-receipt:${input.receiptEventId}:${evidence.evidenceSha256}`,
      description: `Verified sponsorship receipt ${input.receiptEventId} (deferred income)`,
      lines: [
        { accountCode: 'SPONSORSHIP_CASH_CLEARING', asset: evidence.currency, debitUnits: amount.toString(), creditUnits: '0' },
        { accountCode: 'SPONSORSHIP_DEFERRED_INCOME', asset: evidence.currency, debitUnits: '0', creditUnits: amount.toString() },
      ],
    });
    await client.query(
      `INSERT INTO jerry_sponsorship_receipt_journal_links
        (user_id,opportunity_id,receipt_event_id,journal_entry_id,evidence_sha256,amount_minor_units,currency)
       VALUES($1,$2::uuid,$3::uuid,$4::bigint,$5,$6::bigint,$7)
       ON CONFLICT (user_id,receipt_event_id) DO NOTHING`,
      [owner.rows[0].id,input.opportunityId,input.receiptEventId,result.id,evidence.evidenceSha256,amount.toString(),evidence.currency],
    );
    const link = await client.query(
      `SELECT journal_entry_id::text,evidence_sha256,amount_minor_units::text,currency
         FROM jerry_sponsorship_receipt_journal_links
        WHERE user_id=$1 AND receipt_event_id=$2::uuid`,
      [owner.rows[0].id,input.receiptEventId],
    );
    if (!link.rowCount || link.rows[0].journal_entry_id !== result.id ||
        link.rows[0].evidence_sha256 !== evidence.evidenceSha256 ||
        link.rows[0].amount_minor_units !== amount.toString() ||
        String(link.rows[0].currency).trim() !== evidence.currency) {
      throw new Error('Receipt-to-journal linkage conflicts with the immutable settlement evidence.');
    }
    return { journalEntryId: result.id, replayed: result.replayed };
  }));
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


/**
 * Persist an immutable review-only snapshot of sponsorship revenue recognition.
 * The evidence payload is caller supplied and is deliberately labelled untrusted.
 * This function has no journal-posting side effect and never grants posting authority.
 */
export async function createSponsorshipRevenueRecognitionReview(input: {
  uid: string;
  opportunityId: string;
  agreementReference: string;
  currency: string;
  deferredBalanceMinorUnits: string;
  proposedRecognitionMinorUnits?: string | null;
  decisionStatus: 'eligible_for_owner_review' | 'blocked';
  blockers: string[];
  evidenceSnapshot: Record<string, unknown>;
}): Promise<{ reviewId: string; evidenceSnapshotSha256: string; replayed: boolean }> {
  const uid = input.uid?.trim();
  if (!uid) throw new Error('Authenticated owner is required.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.opportunityId)) {
    throw new Error('A valid sponsorship opportunity ID is required.');
  }
  if (!input.agreementReference?.trim() || input.agreementReference.length > 2048) {
    throw new Error('A bounded agreement reference is required.');
  }
  if (!/^[A-Z]{3}$/.test(input.currency ?? '')) throw new Error('An ISO currency code is required.');
  const validUnits = (value: string) => /^(0|[1-9][0-9]*)$/.test(value) && BigInt(value) <= 9_223_372_036_854_775_807n;
  if (!validUnits(input.deferredBalanceMinorUnits ?? '')) throw new Error('Deferred balance must be a non-negative BIGINT amount.');
  if (input.proposedRecognitionMinorUnits != null && !validUnits(input.proposedRecognitionMinorUnits)) {
    throw new Error('Proposed recognition amount must be a non-negative BIGINT amount.');
  }
  if (!['eligible_for_owner_review', 'blocked'].includes(input.decisionStatus)) throw new Error('Invalid review decision status.');
  if (!Array.isArray(input.blockers) || input.blockers.length > 100 || input.blockers.some(x => typeof x !== 'string' || x.length > 200)) {
    throw new Error('Review blockers must be a bounded string array.');
  }
  if (input.decisionStatus === 'eligible_for_owner_review') {
    if (input.blockers.length !== 0 || input.proposedRecognitionMinorUnits == null ||
        BigInt(input.proposedRecognitionMinorUnits) <= 0n ||
        BigInt(input.proposedRecognitionMinorUnits) > BigInt(input.deferredBalanceMinorUnits)) {
      throw new Error('Eligible review snapshots require no blockers and a positive proposed amount within the deferred balance.');
    }
  }
  if (!input.evidenceSnapshot || Array.isArray(input.evidenceSnapshot) || typeof input.evidenceSnapshot !== 'object') {
    throw new Error('Evidence snapshot must be an object.');
  }
  let snapshotJson: string;
  try {
    snapshotJson = JSON.stringify(input.evidenceSnapshot);
  } catch {
    throw new Error('Evidence snapshot must be serializable JSON.');
  }
  if (typeof snapshotJson !== 'string' || Buffer.byteLength(snapshotJson, 'utf8') > 256_000) {
    throw new Error('Evidence snapshot must be serializable JSON within 256 KB.');
  }
  // The idempotency fingerprint covers every persisted decision field, not
  // merely the evidence object. Reusing evidence with a changed agreement,
  // amount, status or blocker set must create a distinct immutable review.
  const fingerprintPayload = {
    agreementReference: input.agreementReference.trim(),
    currency: input.currency,
    deferredBalanceMinorUnits: input.deferredBalanceMinorUnits,
    proposedRecognitionMinorUnits: input.proposedRecognitionMinorUnits ?? null,
    decisionStatus: input.decisionStatus,
    blockers: input.blockers,
    evidenceSnapshot: JSON.parse(snapshotJson),
  };
  const fingerprintJson = JSON.stringify(fingerprintPayload);
  if (Buffer.byteLength(fingerprintJson, 'utf8') > 300_000) {
    throw new Error('Complete recognition review snapshot exceeds 300 KB.');
  }
  const snapshotSha256 = createHash('sha256').update(fingerprintJson, 'utf8').digest('hex');
  const reviewId = randomUUID();
  return transaction(async client => {
    const owner = await client.query('SELECT id FROM users WHERE uid=$1', [uid]);
    if (!owner.rowCount) throw new Error('Authenticated owner was not found.');
    const prior = await client.query(
      `SELECT review_id::text,evidence_snapshot_sha256
         FROM jerry_sponsorship_revenue_recognition_reviews
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND evidence_snapshot_sha256=$3`,
      [owner.rows[0].id,input.opportunityId,snapshotSha256],
    );
    if (prior.rowCount) return {
      reviewId: prior.rows[0].review_id as string,
      evidenceSnapshotSha256: snapshotSha256,
      replayed: true,
    };
    const inserted = await client.query(
      `INSERT INTO jerry_sponsorship_revenue_recognition_reviews
        (review_id,user_id,opportunity_id,agreement_reference,currency,
         deferred_balance_minor_units,proposed_recognition_minor_units,decision_status,
         blockers_json,evidence_snapshot_json,evidence_snapshot_sha256,
         evidence_trust_status,journal_posting_authorized,actor_uid)
       VALUES($1::uuid,$2,$3::uuid,$4,$5,$6::bigint,$7::bigint,$8,$9::jsonb,$10::jsonb,$11,
         'caller_supplied_unverified',false,$12)
       ON CONFLICT (user_id,opportunity_id,evidence_snapshot_sha256) DO NOTHING
       RETURNING review_id::text`,
      [reviewId,owner.rows[0].id,input.opportunityId,input.agreementReference.trim(),input.currency,
       input.deferredBalanceMinorUnits,input.proposedRecognitionMinorUnits ?? null,input.decisionStatus,
       JSON.stringify(input.blockers),snapshotJson,snapshotSha256,uid],
    );
    if (inserted.rowCount) return { reviewId, evidenceSnapshotSha256: snapshotSha256, replayed: false };
    const concurrentReplay = await client.query(
      `SELECT review_id::text FROM jerry_sponsorship_revenue_recognition_reviews
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND evidence_snapshot_sha256=$3`,
      [owner.rows[0].id,input.opportunityId,snapshotSha256],
    );
    if (!concurrentReplay.rowCount) throw new Error('Recognition review idempotency conflict could not be resolved.');
    return { reviewId: concurrentReplay.rows[0].review_id as string, evidenceSnapshotSha256: snapshotSha256, replayed: true };
  });
}

export async function listSponsorshipRevenueRecognitionReviews(uid: string, opportunityId: string): Promise<Array<Record<string, unknown>>> {
  if (!uid.trim()) throw new Error('Authenticated owner is required.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(opportunityId)) {
    throw new Error('A valid sponsorship opportunity ID is required.');
  }
  const result = await createPool().query(
    `SELECT r.review_id::text,r.agreement_reference,r.currency,
            r.deferred_balance_minor_units::text,r.proposed_recognition_minor_units::text,
            r.decision_status,r.blockers_json,r.evidence_snapshot_json,
            r.evidence_snapshot_sha256,r.evidence_trust_status,
            r.journal_posting_authorized,r.actor_uid,r.created_at
       FROM jerry_sponsorship_revenue_recognition_reviews r
       JOIN users u ON u.id=r.user_id
      WHERE u.uid=$1 AND r.opportunity_id=$2::uuid
      ORDER BY r.created_at DESC,r.review_id DESC
      LIMIT 100`,
    [uid.trim(),opportunityId],
  );
  return result.rows;
}

/**
 * Record the configured owner's decision on one immutable recognition snapshot.
 * This is a review decision only: it cannot elevate evidence trust or authorize posting.
 */
export async function recordSponsorshipRecognitionOwnerDecision(input: {
  uid: string;
  opportunityId: string;
  reviewId: string;
  evidenceSnapshotSha256: string;
  decision: 'approved_for_accounting_review' | 'rejected' | 'needs_more_evidence';
  note?: string;
}): Promise<{ eventId: string; recorded: true; journalPostingAuthorized: false }> {
  const uid = input.uid?.trim();
  if (!uid) throw new Error('Authenticated owner is required.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.opportunityId) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.reviewId)) {
    throw new Error('Valid opportunity and recognition review IDs are required.');
  }
  if (!/^[a-f0-9]{64}$/.test(input.evidenceSnapshotSha256)) throw new Error('Recognition evidence fingerprint is invalid.');
  if (!['approved_for_accounting_review','rejected','needs_more_evidence'].includes(input.decision)) {
    throw new Error('Unsupported owner recognition review decision.');
  }
  if (input.note !== undefined && (typeof input.note !== 'string' || input.note.length > 2000)) {
    throw new Error('Owner decision note exceeds the permitted length.');
  }
  const eventId = randomUUID();
  await transaction(async client => {
    const owner = await client.query('SELECT id FROM users WHERE uid=$1', [uid]);
    if (!owner.rowCount) throw new Error('Authenticated owner was not found.');
    const review = await client.query(
      `SELECT review_id,decision_status,evidence_snapshot_sha256,evidence_trust_status,journal_posting_authorized
         FROM jerry_sponsorship_revenue_recognition_reviews
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND review_id=$3::uuid
        FOR UPDATE`,
      [owner.rows[0].id,input.opportunityId,input.reviewId],
    );
    if (!review.rowCount) throw new Error('Recognition review snapshot was not found for this owner.');
    const row = review.rows[0];
    if (row.evidence_snapshot_sha256 !== input.evidenceSnapshotSha256) throw new Error('Recognition review fingerprint does not match the persisted snapshot.');
    if (input.decision === 'approved_for_accounting_review' && row.decision_status !== 'eligible_for_owner_review') {
      throw new Error('Blocked recognition snapshots cannot be approved for accounting review.');
    }
    if (row.evidence_trust_status !== 'caller_supplied_unverified' || row.journal_posting_authorized !== false) {
      throw new Error('Recognition snapshot trust or posting boundary is invalid.');
    }
    const prior = await client.query(
      `SELECT event_id FROM jerry_sponsorship_review_events
        WHERE user_id=$1 AND opportunity_id=$2::uuid
          AND details_json->>'recognitionReviewId'=$3`,
      [owner.rows[0].id,input.opportunityId,input.reviewId],
    );
    if (prior.rowCount) throw new Error('An owner decision has already been recorded for this recognition snapshot.');
    await client.query(
      `INSERT INTO jerry_sponsorship_review_events
        (event_id,user_id,opportunity_id,event_type,actor_uid,evidence_reference,details_json)
       VALUES($1::uuid,$2,$3::uuid,$4,$5,$6,$7::jsonb)`,
      [eventId,owner.rows[0].id,input.opportunityId,
       input.decision === 'rejected' ? 'owner_rejected' : input.decision === 'needs_more_evidence' ? 'eligibility_reviewed' : 'owner_approved',
       uid,input.evidenceSnapshotSha256,
       JSON.stringify({ recognitionReviewId:input.reviewId, evidenceSnapshotSha256:input.evidenceSnapshotSha256,
         decision:input.decision, note:input.note ?? null, reviewOnly:true,
         evidenceTrustStatus:'caller_supplied_unverified', journalPostingAuthorized:false })],
    );
  });
  return { eventId, recorded:true, journalPostingAuthorized:false };
}

/**
 * Verify fulfilment using a server-instantiated adapter, then append the exact
 * verified evidence to owner-scoped immutable history. No client route exposes
 * adapter injection; production callers must construct adapters from server config.
 */
export async function recordVerifiedSponsorshipFulfilment(input: {
  uid: string;
  opportunityId: string;
  claim: SponsorshipFulfilmentClaim;
  adapter: TrustedSponsorshipFulfilmentAdapter;
}): Promise<{ eventId: string; evidence: Awaited<ReturnType<typeof verifySponsorshipFulfilmentClaim>>; replayed: boolean }> {
  const uid = input.uid?.trim();
  if (!uid) throw new Error('Authenticated owner is required.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.opportunityId)) {
    throw new Error('A valid sponsorship opportunity ID is required.');
  }
  const evidence = await verifySponsorshipFulfilmentClaim(input.claim, input.adapter);
  if (evidence.agreementReference !== input.claim.agreementReference ||
      evidence.obligationId !== input.claim.obligationId) {
    throw new Error('Verified fulfilment evidence does not match the submitted obligation.');
  }
  const eventId = randomUUID();
  return transaction(async client => {
    const owner = await client.query('SELECT id FROM users WHERE uid=$1', [uid]);
    if (!owner.rowCount) throw new Error('Authenticated owner was not found.');
    const opportunity = await client.query(
      'SELECT id FROM sponsorship_opportunities WHERE user_id=$1 AND id=$2::uuid',
      [owner.rows[0].id,input.opportunityId],
    );
    if (!opportunity.rowCount) throw new Error('Sponsorship opportunity was not found for this owner.');
    const agreementEvent = await client.query(
      `SELECT details_json FROM jerry_sponsorship_review_events
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND event_type='agreement_verified'
          AND details_json->'agreementEvidence'->>'agreementReference'=$3
        ORDER BY created_at DESC,event_id DESC LIMIT 1 FOR SHARE`,
      [owner.rows[0].id,input.opportunityId,evidence.agreementReference],
    );
    if (!agreementEvent.rowCount) throw new Error('A matching independently verified executed agreement is required before fulfilment can be recorded.');
    const agreementEvidence = (agreementEvent.rows[0].details_json as {
      agreementEvidence?: { executed?:boolean; independentlyVerified?:boolean; currency?:string; maximumAmountMinorUnits?:string; agreementFingerprintSha256?:string };
    }).agreementEvidence;
    if (agreementEvidence?.executed !== true || agreementEvidence.independentlyVerified !== true ||
        !/^[a-f0-9]{64}$/.test(agreementEvidence.agreementFingerprintSha256 ?? '') ||
        agreementEvidence.currency !== evidence.currency ||
        !/^(0|[1-9][0-9]*)$/.test(agreementEvidence.maximumAmountMinorUnits ?? '') ||
        BigInt(evidence.allocatedAmountMinorUnits) > BigInt(agreementEvidence.maximumAmountMinorUnits)) {
      throw new Error('Fulfilment currency or allocation is not covered by the verified executed agreement.');
    }
    const existing = await client.query(
      `SELECT event_id::text,details_json FROM jerry_sponsorship_review_events
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND event_type='fulfilment_verified'
          AND details_json->>'agreementFingerprintSha256'=$3
          AND details_json->'fulfilmentEvidence'->>'fulfilmentFingerprintSha256'=$4
        LIMIT 1`,
      [owner.rows[0].id,input.opportunityId,agreementEvidence.agreementFingerprintSha256,evidence.fulfilmentFingerprintSha256],
    );
    if (existing.rowCount) return {
      eventId: existing.rows[0].event_id as string,
      evidence: (existing.rows[0].details_json as { fulfilmentEvidence: typeof evidence }).fulfilmentEvidence,
      replayed: true,
    };
    const inserted = await client.query(
      `INSERT INTO jerry_sponsorship_review_events
        (event_id,user_id,opportunity_id,event_type,actor_uid,evidence_reference,details_json)
       VALUES($1::uuid,$2,$3::uuid,'fulfilment_verified',$4,$5,$6::jsonb)
       ON CONFLICT (user_id,opportunity_id,(details_json->>'agreementFingerprintSha256'),(details_json->'fulfilmentEvidence'->>'fulfilmentFingerprintSha256'))
         WHERE event_type='fulfilment_verified'
       DO NOTHING
       RETURNING event_id::text`,
      [eventId,owner.rows[0].id,input.opportunityId,uid,evidence.fulfilmentFingerprintSha256,
       JSON.stringify({ fulfilmentEvidence:evidence,
         agreementFingerprintSha256:agreementEvidence.agreementFingerprintSha256,
         evidenceTrustBoundary:'trusted_server_adapter_contract',
         agreementVerification:'verified_and_bound', revenueRecognitionAuthorized:false,
         journalPostingAuthorized:false })],
    );
    if (inserted.rowCount) return { eventId, evidence, replayed:false };
    const concurrentReplay = await client.query(
      `SELECT event_id::text,details_json FROM jerry_sponsorship_review_events
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND event_type='fulfilment_verified'
          AND details_json->>'agreementFingerprintSha256'=$3
          AND details_json->'fulfilmentEvidence'->>'fulfilmentFingerprintSha256'=$4
        LIMIT 1`,
      [owner.rows[0].id,input.opportunityId,agreementEvidence.agreementFingerprintSha256,evidence.fulfilmentFingerprintSha256],
    );
    if (!concurrentReplay.rowCount) throw new Error('Fulfilment evidence idempotency conflict could not be resolved.');
    return {
      eventId: concurrentReplay.rows[0].event_id as string,
      evidence: (concurrentReplay.rows[0].details_json as { fulfilmentEvidence: typeof evidence }).fulfilmentEvidence,
      replayed:true,
    };
  });
}

/** Verify an executed agreement through a server-instantiated adapter and persist immutable evidence. */
export async function recordVerifiedSponsorshipAgreement(input: {
  uid:string;
  opportunityId:string;
  claim:Omit<SponsorshipAgreementVerificationClaim,'opportunityId'>;
  adapter:TrustedSponsorshipAgreementAdapter;
}): Promise<{eventId:string;evidence:Awaited<ReturnType<typeof verifySponsorshipAgreement>>;replayed:boolean}> {
  const uid=input.uid?.trim();
  if(!uid) throw new Error('Authenticated owner is required.');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.opportunityId)) {
    throw new Error('A valid sponsorship opportunity ID is required.');
  }
  const evidence=await verifySponsorshipAgreement({...input.claim,opportunityId:input.opportunityId},input.adapter);
  const eventId=randomUUID();
  return transaction(async client=>{
    const owner=await client.query('SELECT id FROM users WHERE uid=$1',[uid]);
    if(!owner.rowCount) throw new Error('Authenticated owner was not found.');
    const opportunity=await client.query(
      'SELECT id FROM sponsorship_opportunities WHERE user_id=$1 AND id=$2::uuid',
      [owner.rows[0].id,input.opportunityId],
    );
    if(!opportunity.rowCount) throw new Error('Sponsorship opportunity was not found for this owner.');
    const existing=await client.query(
      `SELECT event_id::text,details_json FROM jerry_sponsorship_review_events
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND event_type='agreement_verified'
          AND details_json->'agreementEvidence'->>'agreementFingerprintSha256'=$3 LIMIT 1`,
      [owner.rows[0].id,input.opportunityId,evidence.agreementFingerprintSha256],
    );
    if(existing.rowCount) return {
      eventId:existing.rows[0].event_id as string,
      evidence:(existing.rows[0].details_json as {agreementEvidence:typeof evidence}).agreementEvidence,
      replayed:true,
    };
    const inserted=await client.query(
      `INSERT INTO jerry_sponsorship_review_events
        (event_id,user_id,opportunity_id,event_type,actor_uid,evidence_reference,details_json)
       VALUES($1::uuid,$2,$3::uuid,'agreement_verified',$4,$5,$6::jsonb)
       ON CONFLICT (user_id,opportunity_id,(details_json->'agreementEvidence'->>'agreementFingerprintSha256'))
         WHERE event_type='agreement_verified'
       DO NOTHING RETURNING event_id::text`,
      [eventId,owner.rows[0].id,input.opportunityId,uid,evidence.agreementFingerprintSha256,
       JSON.stringify({agreementEvidence:evidence,evidenceTrustBoundary:'trusted_server_adapter_contract',
         revenueRecognitionAuthorized:false,journalPostingAuthorized:false})],
    );
    if(inserted.rowCount) return {eventId,evidence,replayed:false};
    const replay=await client.query(
      `SELECT event_id::text,details_json FROM jerry_sponsorship_review_events
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND event_type='agreement_verified'
          AND details_json->'agreementEvidence'->>'agreementFingerprintSha256'=$3 LIMIT 1`,
      [owner.rows[0].id,input.opportunityId,evidence.agreementFingerprintSha256],
    );
    if(!replay.rowCount) throw new Error('Agreement evidence idempotency conflict could not be resolved.');
    return {
      eventId:replay.rows[0].event_id as string,
      evidence:(replay.rows[0].details_json as {agreementEvidence:typeof evidence}).agreementEvidence,
      replayed:true,
    };
  });
}

/**
 * Build a recognition snapshot exclusively from persisted server-side agreement,
 * fulfilment and deferred-receipt journal-link records. No caller evidence booleans
 * are accepted. Until an independent bank reconciliation record exists, the result
 * is deliberately blocked and cannot be treated as earned revenue.
 */
export async function buildSponsorshipRecognitionReviewFromPersistedEvidence(input:{
  uid:string; opportunityId:string; agreementReference:string;
}):Promise<{reviewId:string;evidenceSnapshotSha256:string;decisionStatus:'eligible_for_owner_review'|'blocked';blockers:string[];replayed:boolean}> {
  const uid=input.uid?.trim();
  if(!uid) throw new Error('Authenticated owner is required.');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.opportunityId)) {
    throw new Error('A valid sponsorship opportunity ID is required.');
  }
  const agreementReference=input.agreementReference?.trim();
  if(!agreementReference || agreementReference.length>2048) throw new Error('A bounded agreement reference is required.');
  return transaction(async client=>{
    const owner=await client.query('SELECT id FROM users WHERE uid=$1',[uid]);
    if(!owner.rowCount) throw new Error('Authenticated owner was not found.');
    const agreementResult=await client.query(
      `SELECT event_id::text,details_json,created_at FROM jerry_sponsorship_review_events
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND event_type='agreement_verified'
          AND details_json->'agreementEvidence'->>'agreementReference'=$3
        ORDER BY created_at DESC,event_id DESC LIMIT 1 FOR SHARE`,
      [owner.rows[0].id,input.opportunityId,agreementReference],
    );
    const fulfilmentResult=await client.query(
      `SELECT event_id::text,evidence_reference,details_json,created_at
         FROM jerry_sponsorship_review_events
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND event_type='fulfilment_verified'
          AND details_json->'fulfilmentEvidence'->>'agreementReference'=$3
          AND details_json->>'agreementFingerprintSha256'=$4
        ORDER BY created_at,event_id FOR SHARE`,
      [owner.rows[0].id,input.opportunityId,agreementReference,String(agreementEvidence?.agreementFingerprintSha256 ?? '')],
    );
    const receiptResult=await client.query(
      `SELECT l.currency,COALESCE(SUM(l.amount_minor_units),0)::text AS deferred_balance_minor_units,
              COUNT(*)::int AS receipt_count,
              COUNT(*) FILTER (WHERE r.event_id IS NOT NULL)::int AS reconciled_receipt_count,
              ARRAY_REMOVE(ARRAY_AGG(DISTINCT r.event_id::text),NULL) AS reconciliation_event_ids
         FROM jerry_sponsorship_receipt_journal_links l
         LEFT JOIN jerry_sponsorship_review_events r
           ON r.user_id=l.user_id AND r.opportunity_id=l.opportunity_id
          AND r.event_type='settlement_reconciled'
          AND r.details_json->>'settlementEventId'=l.receipt_event_id::text
          AND r.details_json->>'reconciliationStatus'='matched'
          AND r.details_json->'bankEvidence'->>'verificationMethod'='authenticated_bank_feed'
        WHERE l.user_id=$1 AND l.opportunity_id=$2::uuid
        GROUP BY l.currency ORDER BY l.currency`,
      [owner.rows[0].id,input.opportunityId],
    );
    const agreementEvent=agreementResult.rows[0];
    const agreementEvidence=(agreementEvent?.details_json as {agreementEvidence?:Record<string,unknown>}|undefined)?.agreementEvidence;
    const currencies=[...new Set(receiptResult.rows.map(row=>String(row.currency)))];
    const currency=currencies.length===1?currencies[0]:'USD';
    const deferredBalance=currencies.length===1?String(receiptResult.rows[0].deferred_balance_minor_units):'0';
    const obligations=fulfilmentResult.rows.map(row=>{
      const evidence=(row.details_json as {fulfilmentEvidence?:Record<string,unknown>}).fulfilmentEvidence ?? {};
      return {
        obligationId:String(evidence.obligationId ?? ''),
        contractClauseReference:String(evidence.contractClauseReference ?? ''),
        allocatedAmountMinorUnits:String(evidence.allocatedAmountMinorUnits ?? ''),
        status:evidence.status === 'satisfied' ? 'satisfied' as const : 'incomplete' as const,
        recognitionBasis:evidence.recognitionBasis as 'sponsor_acceptance'|'objective_milestone_evidence'|'time_based_service_evidence',
        evidenceReference:String(evidence.fulfilmentFingerprintSha256 ?? row.evidence_reference ?? ''),
        evidenceSha256:String(evidence.evidenceSha256 ?? ''),
        evidencedAt:String(evidence.evidencedAt ?? ''),
        independentlyVerified:evidence.independentlyVerified===true &&
          typeof evidence.adapterId==='string' && !!evidence.adapterId.trim() &&
          typeof evidence.verifierReference==='string' && !!evidence.verifierReference.trim() &&
          typeof evidence.providerProofReference==='string' && !!evidence.providerProofReference.trim(),
        verifierReference:String(evidence.verifierReference ?? ''),
      };
    });
    const blockers:string[]=[];
    if(!agreementEvidence || agreementEvidence.executed!==true ||
       agreementEvidence.independentlyVerified!==true ||
       typeof agreementEvidence.documentSha256!=='string' ||
       !/^[a-f0-9]{64}$/.test(agreementEvidence.documentSha256)) {
      blockers.push('persisted_executed_agreement_verification_missing');
    }
    if(currencies.length!==1) blockers.push(currencies.length===0?'posted_deferred_receipt_missing':'mixed_deferred_receipt_currencies');
    if(currencies.length===1 && Number(receiptResult.rows[0].reconciled_receipt_count)!==Number(receiptResult.rows[0].receipt_count)) {
      blockers.push('independent_settlement_reconciliation_incomplete');
    }
    const decision=evaluateSponsorshipRevenueRecognition({
      agreementReference,
      agreementSha256:String(agreementEvidence?.documentSha256 ?? ''),
      agreementVerified:!!agreementEvidence && agreementEvidence.executed===true &&
        agreementEvidence.independentlyVerified===true &&
        typeof agreementEvidence.adapterId==='string' && !!agreementEvidence.adapterId.trim() &&
        typeof agreementEvidence.verifierIdentity==='string' && !!agreementEvidence.verifierIdentity.trim() &&
        typeof agreementEvidence.providerProofReference==='string' && !!agreementEvidence.providerProofReference.trim(),
      currency,
      deferredBalanceCurrency:currencies.length===1?currency:'',
      deferredBalanceMinorUnits:deferredBalance,
      obligations,
    });
    const allBlockers=[...new Set([...blockers,...decision.blockers])];
    const decisionStatus=allBlockers.length===0 && decision.status==='eligible_for_owner_review'
      ? 'eligible_for_owner_review' as const : 'blocked' as const;
    const proposedAmount=decisionStatus==='eligible_for_owner_review'?decision.amountMinorUnits:null;
    const evidenceSnapshot={
      evidenceOrigin:'server_persisted_owner_scoped_records',
      agreementEventId:agreementEvent?.event_id ?? null,
      agreementEvidence:agreementEvidence ?? null,
      fulfilmentEventIds:fulfilmentResult.rows.map(row=>row.event_id),
      fulfilmentEvidence:obligations,
      deferredReceiptJournalLinks:receiptResult.rows.map(row=>({
        currency:String(row.currency),amountMinorUnits:String(row.deferred_balance_minor_units),
        receiptCount:Number(row.receipt_count),reconciledReceiptCount:Number(row.reconciled_receipt_count),
        reconciliationEventIds:Array.isArray(row.reconciliation_event_ids)?row.reconciliation_event_ids:[],
      })),
      reconciliationStatus:receiptResult.rows.length===1 && Number(receiptResult.rows[0].reconciled_receipt_count)===Number(receiptResult.rows[0].receipt_count) && Number(receiptResult.rows[0].receipt_count)>0 ? 'all_posted_receipts_independently_reconciled' : 'incomplete',
      policyEvidenceSnapshotSha256:decision.evidenceSnapshotSha256,
      recognizedObligationIds:decisionStatus==='eligible_for_owner_review'?decision.recognizedObligationIds:[],
      journalPostingAuthorized:false,
    };
    const snapshotJson=JSON.stringify(evidenceSnapshot);
    if(Buffer.byteLength(snapshotJson,'utf8')>256_000) throw new Error('Persisted recognition evidence snapshot exceeds 256 KB.');
    const fingerprintJson=JSON.stringify({
      agreementReference,currency,deferredBalanceMinorUnits:deferredBalance,
      proposedRecognitionMinorUnits:proposedAmount,decisionStatus,blockers:allBlockers,
      evidenceSnapshot:JSON.parse(snapshotJson),
    });
    const digest=createHash('sha256').update(fingerprintJson,'utf8').digest('hex');
    const reviewId=randomUUID();
    const trustStatus=decisionStatus==='blocked'?'persisted_server_records_unreconciled':'persisted_server_verified';
    const inserted=await client.query(
      `INSERT INTO jerry_sponsorship_revenue_recognition_reviews
        (review_id,user_id,opportunity_id,agreement_reference,currency,
         deferred_balance_minor_units,proposed_recognition_minor_units,decision_status,
         blockers_json,evidence_snapshot_json,evidence_snapshot_sha256,
         evidence_trust_status,journal_posting_authorized,actor_uid)
       VALUES($1::uuid,$2,$3::uuid,$4,$5,$6::bigint,$7::bigint,$8,$9::jsonb,$10::jsonb,$11,$12,false,$13)
       ON CONFLICT(user_id,opportunity_id,evidence_snapshot_sha256) DO NOTHING
       RETURNING review_id::text`,
      [reviewId,owner.rows[0].id,input.opportunityId,agreementReference,currency,
       deferredBalance,proposedAmount,decisionStatus,JSON.stringify(allBlockers),snapshotJson,digest,trustStatus,uid],
    );
    if(inserted.rowCount) return {reviewId,evidenceSnapshotSha256:digest,decisionStatus,blockers:allBlockers,replayed:false};
    const prior=await client.query(
      `SELECT review_id::text FROM jerry_sponsorship_revenue_recognition_reviews
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND evidence_snapshot_sha256=$3`,
      [owner.rows[0].id,input.opportunityId,digest],
    );
    if(!prior.rowCount) throw new Error('Persisted recognition review idempotency conflict could not be resolved.');
    return {reviewId:prior.rows[0].review_id as string,evidenceSnapshotSha256:digest,decisionStatus,blockers:allBlockers,replayed:true};
  });
}

/** Reconcile one persisted provider settlement against an authenticated bank-feed transaction. */
export async function recordVerifiedSponsorshipBankReconciliation(input:{
  uid:string; opportunityId:string; settlementEventId:string;
  bankAccountRef:string; transactionReference:string;
  expectation:SponsorshipReconciliationExpectation;
  adapter:TrustedSponsorshipBankFeedAdapter;
}):Promise<{eventId:string;evidenceFingerprintSha256:string;replayed:boolean}> {
  const uid=input.uid?.trim();
  if(!uid) throw new Error('Authenticated owner is required.');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.opportunityId) ||
     !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.settlementEventId)) {
    throw new Error('Valid opportunity and settlement event IDs are required.');
  }
  // Read immutable provider settlement evidence first; never hold a database transaction
  // open while calling an external bank-feed provider.
  const stored=await createPool().query(
    `SELECT e.event_id::text,e.details_json
       FROM jerry_sponsorship_review_events e
       JOIN users u ON u.id=e.user_id
      WHERE u.uid=$1 AND e.opportunity_id=$2::uuid AND e.event_id=$3::uuid
        AND e.event_type='funds_received'`,
    [uid,input.opportunityId,input.settlementEventId],
  );
  if(!stored.rowCount) throw new Error('Verified provider settlement event was not found for this owner and opportunity.');
  const settlement=(stored.rows[0].details_json as {financialEvidence?:Record<string,unknown>}).financialEvidence;
  if(!settlement || settlement.settlementStatus!=='settled' ||
     typeof settlement.settlementReference!=='string' || typeof settlement.amountMinorUnits!=='string' ||
     typeof settlement.currency!=='string' || typeof settlement.settledAt!=='string' ||
     typeof settlement.providerEvidenceReference!=='string' || typeof settlement.evidenceSha256!=='string') {
    throw new Error('Persisted provider settlement evidence is incomplete.');
  }
  const verified=await verifySponsorshipBankReconciliation({
    settlement:{
      settlementReference:settlement.settlementReference,
      amountMinorUnits:settlement.amountMinorUnits,currency:settlement.currency,
      settledAt:settlement.settledAt,providerEvidenceReference:settlement.providerEvidenceReference,
      evidenceSha256:settlement.evidenceSha256,
    },
    bankAccountRef:input.bankAccountRef,transactionReference:input.transactionReference,
    expectation:input.expectation,
  },input.adapter);
  const details={
    settlementEventId:input.settlementEventId,
    settlementReference:settlement.settlementReference,
    providerEvidenceSha256:settlement.evidenceSha256,
    bankAccountRef:verified.bankEvidence.bankAccountRef,
    bankEvidence:verified.bankEvidence,
    adapterId:verified.adapterId,verifierIdentity:verified.verifierIdentity,
    providerProofReference:verified.providerProofReference,
    evidenceFingerprintSha256:verified.evidenceFingerprintSha256,
    reconciliationStatus:'matched',verifiedAt:new Date().toISOString(),
    journalPostingAuthorized:false,revenueRecognitionAuthorized:false,
  };
  const eventId=randomUUID();
  return transaction(async client=>{
    const owner=await client.query('SELECT id FROM users WHERE uid=$1',[uid]);
    if(!owner.rowCount) throw new Error('Authenticated owner was not found.');
    const stillExists=await client.query(
      `SELECT 1 FROM jerry_sponsorship_review_events
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND event_id=$3::uuid
          AND event_type='funds_received' AND evidence_reference=$4 FOR SHARE`,
      [owner.rows[0].id,input.opportunityId,input.settlementEventId,settlement.evidenceSha256],
    );
    if(!stillExists.rowCount) throw new Error('Provider settlement evidence changed or is no longer available.');
    const inserted=await client.query(
      `INSERT INTO jerry_sponsorship_review_events
        (event_id,user_id,opportunity_id,event_type,actor_uid,evidence_reference,details_json)
       VALUES($1::uuid,$2,$3::uuid,'settlement_reconciled',$4,$5,$6::jsonb)
       ON CONFLICT(user_id,opportunity_id,(details_json->>'settlementEventId'),(details_json->>'evidenceFingerprintSha256'))
         WHERE event_type='settlement_reconciled'
       DO NOTHING RETURNING event_id::text`,
      [eventId,owner.rows[0].id,input.opportunityId,uid,verified.evidenceFingerprintSha256,JSON.stringify(details)],
    );
    if(inserted.rowCount) return {eventId,evidenceFingerprintSha256:verified.evidenceFingerprintSha256,replayed:false};
    const prior=await client.query(
      `SELECT event_id::text FROM jerry_sponsorship_review_events
        WHERE user_id=$1 AND opportunity_id=$2::uuid AND event_type='settlement_reconciled'
          AND details_json->>'settlementEventId'=$3 AND details_json->>'evidenceFingerprintSha256'=$4`,
      [owner.rows[0].id,input.opportunityId,input.settlementEventId,verified.evidenceFingerprintSha256],
    );
    if(prior.rowCount) return {eventId:prior.rows[0].event_id as string,evidenceFingerprintSha256:verified.evidenceFingerprintSha256,replayed:true};
    throw new Error('Bank transaction was already reconciled to another settlement or idempotency conflict could not be resolved.');
  });
}
