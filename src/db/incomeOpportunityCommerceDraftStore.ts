import { randomUUID } from 'node:crypto';
import type { GscPostgresPool } from './gscCompetitorObservationRepository.ts';
import { parsePersistedIncomeOpportunityQualificationCandidate } from '../lib/incomeOpportunityQualificationCandidate.ts';
import { buildIncomeOpportunityCommerceOfferDraft } from '../lib/incomeOpportunityCommerceBridge.ts';

interface SourceEvidenceRow {
  candidate_json: unknown;
  candidate_index: number;
  source_sha256: string;
  capture_id: string;
  content_sha256: string;
  captured_at: string | Date;
  final_url: string;
}

interface OwnerReviewRow {
  review_event_id: string;
  decision: string;
  reviewer_uid: string;
  reviewed_at: string | Date;
}

interface OfferRow {
  id: string;
  brand: 'personal' | 'company';
  offerType: 'digital_product' | 'productized_service';
  salesModel: 'direct_digital' | 'affiliate' | 'reseller' | 'dropshipping';
  title: string;
  status: 'draft';
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  eligibleCountries: string[];
  termsVersion: string;
  termsText: string;
  sourceOpportunityId: string;
  sourceCaptureId: string;
  sourceSha256: string;
  sourceCandidateIndex: number;
  draftCreationApprovalRef: string;
}

function requiredText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max ||
      /[\u0000-\u001f\u007f]/.test(value)) throw new Error(label + '_INVALID');
  return value.trim();
}

function iso(value: string | Date, label: string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error(label + '_INVALID');
  return date.toISOString();
}

function sameCountries(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * Persists one source-bound GSC draft inside the existing commerce catalog.
 * The caller must pass the authenticated UID and explicit action confirmation.
 * No offer approval, buyer contact, order, checkout or payment is performed.
 */
export async function createIncomeOpportunityCommerceDraft(input: {
  pool: GscPostgresPool;
  authenticatedOwnerUid: string;
  opportunityId: string;
  captureId: string;
  sourceSha256: string;
  candidateIndex: number;
  action: 'create_commerce_offer_draft';
  confirmDraftCreation: true;
  offerTitle: string;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  eligibleCountries: string[];
  termsVersion: string;
  termsText: string;
  brand: 'personal' | 'company';
  salesModel: 'direct_digital' | 'affiliate' | 'reseller' | 'dropshipping';
  now?: () => Date;
}): Promise<{ offer: OfferRow; created: boolean; sourceTrust: 'unknown'; sourceClaimsVerified: false }> {
  const ownerUid = requiredText(input.authenticatedOwnerUid, 'OWNER_UID', 200);
  const opportunityId = requiredText(input.opportunityId, 'OPPORTUNITY_ID', 200);
  const captureId = requiredText(input.captureId, 'CAPTURE_ID', 200);
  const sourceSha256 = requiredText(input.sourceSha256, 'SOURCE_SHA256', 64);
  if (!/^[a-f0-9]{64}$/.test(sourceSha256)) throw new Error('SOURCE_SHA256_INVALID');
  if (input.action !== 'create_commerce_offer_draft' || input.confirmDraftCreation !== true) {
    throw new Error('EXPLICIT_DRAFT_CREATION_APPROVAL_REQUIRED');
  }
  if (!Number.isInteger(input.candidateIndex) || input.candidateIndex < 0 || input.candidateIndex >= 500) {
    throw new Error('CANDIDATE_INDEX_INVALID');
  }
  if (!input.pool || typeof input.pool.connect !== 'function') throw new Error('POSTGRES_POOL_REQUIRED');

  const client = await input.pool.connect();
  try {
    await client.query('BEGIN');
    const source = await client.query<SourceEvidenceRow>(
      `SELECT q.candidate_json,q.candidate_index,q.source_sha256,c.capture_id,
              c.content_sha256,c.captured_at,c.final_url
         FROM jerry_income_opportunities o
         JOIN jerry_income_opportunity_source_captures c
           ON c.owner_uid=o.owner_uid AND c.opportunity_id=o.opportunity_id
         JOIN jerry_income_opportunity_qualification_candidates q
           ON q.owner_uid=o.owner_uid AND q.opportunity_id=o.opportunity_id
          AND q.capture_id=c.capture_id
        WHERE o.owner_uid=$1 AND o.opportunity_id=$2 AND c.capture_id=$3
          AND q.candidate_index=$4 AND q.source_sha256=$5
          AND c.capture_id=(
            SELECT latest.capture_id
              FROM jerry_income_opportunity_source_captures latest
             WHERE latest.owner_uid=o.owner_uid AND latest.opportunity_id=o.opportunity_id
             ORDER BY latest.captured_at DESC,latest.created_at DESC LIMIT 1
          )
        FOR UPDATE OF o,c,q`,
      [ownerUid,opportunityId,captureId,input.candidateIndex,sourceSha256],
    );
    const row = source.rows[0];
    if (!row) throw new Error('CURRENT_OWNER_SOURCE_CANDIDATE_NOT_FOUND');
    if (String(row.source_sha256).trim() !== sourceSha256 ||
        String(row.content_sha256).trim() !== sourceSha256 ||
        String(row.capture_id) !== captureId ||
        Number(row.candidate_index) !== input.candidateIndex) {
      throw new Error('SOURCE_CAPTURE_BINDING_MISMATCH');
    }
    const qualification = parsePersistedIncomeOpportunityQualificationCandidate(row.candidate_json);
    if (qualification.applicantCountryEvidence.ownerUid !== ownerUid ||
        qualification.sourceCapture.captureId !== captureId ||
        qualification.sourceCapture.contentSha256 !== sourceSha256 ||
        iso(qualification.sourceCapture.capturedAt, 'CANDIDATE_CAPTURED_AT') !== iso(row.captured_at, 'DB_CAPTURED_AT') ||
        qualification.sourceCapture.finalUrl !== row.final_url) {
      throw new Error('PERSISTED_QUALIFICATION_EVIDENCE_MISMATCH');
    }

    const reviewResult = await client.query<OwnerReviewRow>(
      `SELECT review_event_id,decision,reviewer_uid,reviewed_at
         FROM jerry_income_opportunity_review_events
        WHERE owner_uid=$1 AND opportunity_id=$2 AND capture_id=$3
          AND candidate_index=$4 AND source_sha256=$5
        LIMIT 1 FOR SHARE`,
      [ownerUid,opportunityId,captureId,input.candidateIndex,sourceSha256],
    );
    const reviewRow = reviewResult.rows[0];
    if (!reviewRow || reviewRow.decision !== 'confirmed_by_owner' || reviewRow.reviewer_uid !== ownerUid) {
      throw new Error('OWNER_SOURCE_REVIEW_REQUIRED');
    }

    const now = (input.now?.() ?? new Date()).toISOString();
    const approvalRef = randomUUID();
    const offerId = randomUUID();
    const handoff = buildIncomeOpportunityCommerceOfferDraft({
      authenticatedOwnerUid: ownerUid,
      opportunityId,
      captureId,
      sourceSha256,
      candidateIndex: input.candidateIndex,
      candidate: qualification.candidate,
      review: {
        reviewEventId: reviewRow.review_event_id,
        ownerUid,
        opportunityId,
        captureId,
        sourceSha256,
        candidateIndex: input.candidateIndex,
        decision: 'confirmed_by_owner',
        reviewerUid: reviewRow.reviewer_uid,
        reviewedAt: iso(reviewRow.reviewed_at, 'OWNER_REVIEWED_AT'),
      },
      authorization: {
        ownerUid,
        opportunityId,
        captureId,
        sourceSha256,
        candidateIndex: input.candidateIndex,
        action: input.action,
        approvalRef,
        approvedByUid: ownerUid,
        approvedAt: now,
        offerTitle: input.offerTitle,
        amountMinorUnits: input.amountMinorUnits,
        currency: input.currency,
        eligibleCountries: input.eligibleCountries,
        termsVersion: input.termsVersion,
        termsText: input.termsText,
        brand: input.brand,
        salesModel: input.salesModel,
        offerId,
      },
    });

    const priorResult = await client.query<OfferRow>(
      `SELECT offer_id AS id,brand,offer_type AS "offerType",sales_model AS "salesModel",
              title,status,amount_minor_units::text AS "amountMinorUnits",currency,
              eligible_countries AS "eligibleCountries",terms_version AS "termsVersion",
              terms_text AS "termsText",source_opportunity_id AS "sourceOpportunityId",
              source_capture_id AS "sourceCaptureId",source_sha256 AS "sourceSha256",
              source_candidate_index AS "sourceCandidateIndex",
              draft_creation_approval_ref AS "draftCreationApprovalRef"
         FROM jerry_gsc_commerce_offers
        WHERE owner_uid=$1 AND source_opportunity_id=$2 AND source_capture_id=$3
          AND source_candidate_index=$4
        LIMIT 1 FOR UPDATE`,
      [ownerUid,opportunityId,captureId,input.candidateIndex],
    );
    if (priorResult.rows[0]) {
      const prior = priorResult.rows[0];
      const sameRequest = prior.title === handoff.offer.title &&
        prior.brand === handoff.offer.brand && prior.offerType === handoff.offer.offerType &&
        prior.salesModel === handoff.offer.salesModel &&
        prior.amountMinorUnits === handoff.offer.amountMinorUnits &&
        prior.currency === handoff.offer.currency &&
        prior.termsVersion === handoff.offer.termsVersion &&
        prior.termsText === handoff.offer.termsText &&
        sameCountries(prior.eligibleCountries, handoff.offer.eligibleCountries) &&
        prior.sourceSha256.trim() === sourceSha256;
      if (!sameRequest) throw new Error('INCOME_CANDIDATE_ALREADY_HAS_DIFFERENT_COMMERCE_DRAFT');
      await client.query('COMMIT');
      return { offer: prior, created: false, sourceTrust: 'unknown', sourceClaimsVerified: false };
    }

    const inserted = await client.query<OfferRow>(
      `INSERT INTO jerry_gsc_commerce_offers
        (owner_uid,offer_id,brand,offer_type,sales_model,title,status,
         amount_minor_units,currency,eligible_countries,terms_version,terms_text,
         source_opportunity_id,source_capture_id,source_sha256,source_candidate_index,
         draft_creation_approval_ref)
       VALUES($1,$2,$3,$4,$5,$6,'draft',$7::bigint,$8,$9::text[],$10,$11,$12,$13,$14,$15,$16)
       RETURNING offer_id AS id,brand,offer_type AS "offerType",sales_model AS "salesModel",
         title,status,amount_minor_units::text AS "amountMinorUnits",currency,
         eligible_countries AS "eligibleCountries",terms_version AS "termsVersion",
         terms_text AS "termsText",source_opportunity_id AS "sourceOpportunityId",
         source_capture_id AS "sourceCaptureId",source_sha256 AS "sourceSha256",
         source_candidate_index AS "sourceCandidateIndex",
         draft_creation_approval_ref AS "draftCreationApprovalRef"`,
      [ownerUid,handoff.offer.id,handoff.offer.brand,handoff.offer.offerType,handoff.offer.salesModel,
       handoff.offer.title,handoff.offer.amountMinorUnits,handoff.offer.currency,
       handoff.offer.eligibleCountries,handoff.offer.termsVersion,handoff.offer.termsText,
       opportunityId,captureId,sourceSha256,input.candidateIndex,approvalRef],
    );
    if (!inserted.rows[0]) throw new Error('COMMERCE_DRAFT_INSERT_FAILED');
    await client.query(
      `INSERT INTO jerry_gsc_commerce_offer_events
        (event_id,owner_uid,offer_id,event_type,actor_uid,approval_reference,details)
       VALUES($1,$2,$3,'created',$2,$4,$5::jsonb)`,
      [randomUUID(),ownerUid,handoff.offer.id,approvalRef,JSON.stringify({
        action: 'create_commerce_offer_draft',
        sourceOpportunityId: opportunityId,
        sourceCaptureId: captureId,
        sourceSha256,
        sourceCandidateIndex: input.candidateIndex,
        sourceReviewEventId: reviewRow.review_event_id,
        sourceTrust: 'unknown',
        sourceClaimsVerified: false,
        offerStatus: 'draft',
      })],
    );
    await client.query('COMMIT');
    return { offer: inserted.rows[0], created: true, sourceTrust: 'unknown', sourceClaimsVerified: false };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
