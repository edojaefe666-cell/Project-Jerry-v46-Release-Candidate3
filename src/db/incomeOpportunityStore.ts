import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { createPool } from './index.ts';
import type { IncomeOpportunityOfficialSourceCapture } from '../lib/incomeOpportunityOfficialSourceVerification.ts';

export type IncomeOpportunityChannel =
  | 'freelance_marketplace' | 'remote_employment' | 'contract_and_procurement'
  | 'open_source_bounty' | 'paid_research_and_evaluation' | 'affiliate_and_referral'
  | 'digital_product_and_licensing' | 'productized_service' | 'grant_and_accelerator'
  | 'sponsorship_and_pilot';
export type IncomeOpportunityOwnerDecision =
  | 'confirmed_by_owner' | 'rejected_by_owner' | 'needs_more_evidence';

const CHANNELS = new Set<IncomeOpportunityChannel>([
  'freelance_marketplace','remote_employment','contract_and_procurement','open_source_bounty',
  'paid_research_and_evaluation','affiliate_and_referral','digital_product_and_licensing',
  'productized_service','grant_and_accelerator','sponsorship_and_pilot',
]);

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await createPool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function canonicalUrl(value: string): string {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('Opportunity URL is invalid.');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Opportunity URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new Error('Opportunity URL must use HTTPS without credentials or a non-standard port.');
  }
  url.hash = '';
  url.pathname = url.pathname.replace(/\/{2,}/g, '/').replace(/\/$/, '') || '/';
  return url.toString();
}

function requireOwner(uid: string): string {
  const value = uid?.trim();
  if (!value || value.length > 200) throw new Error('Authenticated owner identity is required.');
  return value;
}

/** Idempotently creates the generic opportunity record, scoped by owner and canonical source URL. */
export async function upsertIncomeOpportunity(input: {
  uid: string; channel: IncomeOpportunityChannel; sourceUrl: string;
  operatorName: string; listingTitle: string; discovery?: Record<string, unknown>;
}): Promise<{ opportunityId: string; created: boolean }> {
  const uid = requireOwner(input.uid);
  if (!CHANNELS.has(input.channel)) throw new Error('Unsupported income opportunity channel.');
  const sourceUrl = canonicalUrl(input.sourceUrl);
  const operatorName = input.operatorName?.trim();
  const listingTitle = input.listingTitle?.trim();
  if (!operatorName || operatorName.length > 200) throw new Error('Operator name must contain 1–200 characters.');
  if (!listingTitle || listingTitle.length > 300) throw new Error('Listing title must contain 1–300 characters.');
  const discovery = input.discovery ?? {};
  if (!discovery || Array.isArray(discovery) || typeof discovery !== 'object') throw new Error('Discovery metadata must be an object.');
  return inTransaction(async client => {
    const owner = await client.query('SELECT uid FROM users WHERE uid=$1', [uid]);
    if (!owner.rowCount) throw new Error('Authenticated owner was not found.');
    const id = randomUUID();
    const result = await client.query(
      `INSERT INTO jerry_income_opportunities
        (opportunity_id,owner_uid,channel,canonical_url,source_url,operator_name,listing_title,discovery_json)
       VALUES($1,$2,$3,$4,$4,$5,$6,$7::jsonb)
       ON CONFLICT(owner_uid,canonical_url) DO UPDATE SET
         updated_at=now(), discovery_json=jerry_income_opportunities.discovery_json || EXCLUDED.discovery_json
       RETURNING opportunity_id,(xmax=0) AS created`,
      [id,uid,input.channel,sourceUrl,operatorName,listingTitle,JSON.stringify(discovery)],
    );
    return { opportunityId: String(result.rows[0].opportunity_id), created: result.rows[0].created === true };
  });
}

/** Persists a source capture once per owner/opportunity/content digest. */
export async function appendIncomeOpportunitySourceCapture(input: {
  uid: string; opportunityId: string; capture: IncomeOpportunityOfficialSourceCapture;
}): Promise<{ captureId: string; inserted: boolean }> {
  const uid = requireOwner(input.uid);
  const capture = input.capture;
  if (!/^[a-f0-9]{64}$/.test(capture.contentSha256) ||
      capture.sourceTrust !== 'unknown' || capture.claimVerification !== 'not_performed' ||
      capture.claims?.sourceContentSha256 !== capture.contentSha256) {
    throw new Error('Only a bounded, explicitly unverified official-source capture can be persisted.');
  }
  const capturedAt = new Date(capture.fetchedAt);
  if (!Number.isFinite(capturedAt.getTime()) || capturedAt.getTime() > Date.now() + 60_000) {
    throw new Error('Source capture timestamp is invalid or future-dated.');
  }
  const requestedUrl = canonicalUrl(capture.requestedUrl);
  const finalUrl = canonicalUrl(capture.finalUrl);
  const captureId = randomUUID();
  return inTransaction(async client => {
    const opportunity = await client.query(
      'SELECT opportunity_id FROM jerry_income_opportunities WHERE owner_uid=$1 AND opportunity_id=$2 FOR UPDATE',
      [uid,input.opportunityId],
    );
    if (!opportunity.rowCount) throw new Error('Income opportunity was not found for this owner.');
    const result = await client.query(
      `INSERT INTO jerry_income_opportunity_source_captures
        (capture_id,owner_uid,opportunity_id,requested_url,final_url,content_sha256,captured_at,capture_json)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
       ON CONFLICT(owner_uid,opportunity_id,content_sha256) DO NOTHING RETURNING capture_id`,
      [captureId,uid,input.opportunityId,requestedUrl,finalUrl,capture.contentSha256,capturedAt.toISOString(),JSON.stringify(capture)],
    );
    if (result.rowCount) return { captureId: String(result.rows[0].capture_id), inserted: true };
    const existing = await client.query(
      'SELECT capture_id FROM jerry_income_opportunity_source_captures WHERE owner_uid=$1 AND opportunity_id=$2 AND content_sha256=$3',
      [uid,input.opportunityId,capture.contentSha256],
    );
    if (!existing.rowCount) throw new Error('Source capture idempotency conflict could not be reconciled.');
    return { captureId: String(existing.rows[0].capture_id), inserted: false };
  });
}

/** Records one owner decision against the latest exact source capture; decisions never alter automated verification. */
export async function recordIncomeOpportunityOwnerReview(input: {
  uid: string; opportunityId: string; captureId: string; sourceSha256: string;
  candidateIndex: number; decision: IncomeOpportunityOwnerDecision; note?: string;
}): Promise<{ reviewEventId: string }> {
  const uid = requireOwner(input.uid);
  if (!/^[a-f0-9]{64}$/.test(input.sourceSha256)) throw new Error('A valid source content digest is required.');
  if (!Number.isInteger(input.candidateIndex) || input.candidateIndex < 0) throw new Error('Claim candidate index is invalid.');
  if (!['confirmed_by_owner','rejected_by_owner','needs_more_evidence'].includes(input.decision)) throw new Error('Unsupported owner decision.');
  const note = input.note?.trim() ?? '';
  if (note.length > 2000) throw new Error('Owner review note must be no longer than 2,000 characters.');
  const eventId = randomUUID();
  return inTransaction(async client => {
    // Serialize owner review with source-capture writes and qualification writes.
    // Those paths lock the same parent opportunity row before changing evidence.
    const opportunity = await client.query(
      'SELECT opportunity_id FROM jerry_income_opportunities WHERE owner_uid=$1 AND opportunity_id=$2 FOR UPDATE',
      [uid,input.opportunityId],
    );
    if (!opportunity.rowCount) throw new Error('Income opportunity was not found for this owner.');
    const latest = await client.query(
      `SELECT c.capture_id,c.content_sha256,c.capture_json
         FROM jerry_income_opportunity_source_captures c
        WHERE c.owner_uid=$1 AND c.opportunity_id=$2
        ORDER BY c.captured_at DESC,c.created_at DESC LIMIT 1`,
      [uid,input.opportunityId],
    );
    if (!latest.rowCount || latest.rows[0].capture_id !== input.captureId) {
      throw new Error('The source capture is missing or stale; refresh the official listing before review.');
    }
    const row = latest.rows[0];
    if (String(row.content_sha256).trim() !== input.sourceSha256) throw new Error('Source digest does not match the latest persisted capture.');
    const capture = row.capture_json as IncomeOpportunityOfficialSourceCapture;
    const candidates = capture.claims?.candidates;
    if (!Array.isArray(candidates) || input.candidateIndex >= candidates.length) throw new Error('Claim candidate was not found in the persisted capture.');
    const candidate = candidates[input.candidateIndex];
    if (candidate.verificationStatus !== 'not_verified' || candidate.reviewStatus !== 'human_verification_required') {
      throw new Error('Only unverified candidates awaiting owner review can receive a decision.');
    }
    const excerpt = candidate.excerpt;
    if (!excerpt || excerpt.length > 500) throw new Error('Stored claim excerpt is invalid.');
    const excerptSha256 = createHash('sha256').update(excerpt,'utf8').digest('hex');
    await client.query(
      `INSERT INTO jerry_income_opportunity_review_events
        (review_event_id,owner_uid,opportunity_id,capture_id,candidate_index,source_sha256,
         category,excerpt_sha256,decision,reviewer_uid,note,reviewed_at,automated_verification)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$2,$10,now(),'not_verified')`,
      [eventId,uid,input.opportunityId,input.captureId,input.candidateIndex,input.sourceSha256,
       candidate.category,excerptSha256,input.decision,note || null],
    );
    return { reviewEventId: eventId };
  });
}

/** Lists only this owner's opportunities; callers must supply the authenticated UID. */
export async function listIncomeOpportunities(uidInput: string): Promise<Array<Record<string, unknown>>> {
  const uid = requireOwner(uidInput);
  const result = await createPool().query(
    `SELECT opportunity_id,channel,canonical_url,source_url,operator_name,listing_title,
            discovery_json,created_at,updated_at
       FROM jerry_income_opportunities WHERE owner_uid=$1
      ORDER BY updated_at DESC LIMIT 500`,
    [uid],
  );
  return result.rows;
}
