import { Router, type Request, type Response, type RequestHandler } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import type { AuthRequest } from '../middleware/authCore.ts';
import {
  PostgresGscCompetitorObservationRepository,
  type GscPostgresPool
} from '../db/gscCompetitorObservationRepository.ts';
import { ingestGscCompetitorObservations } from '../lib/gscCompetitorLedger.ts';
import { buildGscDailyOpportunityFeed, type GscDailyCandidate } from '../lib/gscDailyOpportunityEngine.ts';
import { auditGscSeoPage, type GscSeoPageSnapshot } from '../lib/gscSeoAuditEngine.ts';
import { buildGscSocialContentPlan, type GscSocialContentRequest } from '../lib/gscSocialContentEngine.ts';
import type { GscCompetitorOfferObservation } from '../lib/gscCompetitorIntelligence.ts';
import { PostgresGscSeoCrawlApprovalStore } from '../db/gscSeoCrawlApprovalRepository.ts';
import { PostgresGscSeoProspectRefreshQueue } from '../db/gscSeoProspectRefreshQueueRepository.ts';
import { validateGscSeoCrawlTarget } from '../lib/gscSeoAuditEngine.ts';
import { validateGscCountryEvidence, type GscCountryEvidenceEnvelope } from '../lib/gscCustomerCountryEvidence.ts';
import { PostgresGscCommerceOrderRepository } from '../db/gscCommerceOrderRepository.ts';
import { PostgresGscProspectRepository } from '../db/gscProspectRepository.ts';
import { PostgresGscSalesFollowUpDraftRepository } from '../db/gscSalesFollowUpDraftRepository.ts';
import { getGscDailyNetProfitReport } from '../db/gscDailyNetProfitReportStore.ts';
import { createSponsorshipProposalVersion, appendSponsorshipReviewEvent, listSponsorshipReviewHistory, listSponsorshipProposalVersions, listSponsorshipReceiptJournalLinks, listSponsorshipOpportunities, createSponsorshipOpportunity, recordSponsorshipRecognitionOwnerDecision, buildSponsorshipRecognitionReviewFromPersistedEvidence } from '../db/sponsorshipReviewStore.ts';
import { prepareOwnerSubmittedSponsorshipDraft } from '../lib/sponsorshipReviewPolicy.ts';
import { verifySponsorshipOfficialSource } from '../lib/sponsorshipOfficialSourceVerification.ts';
import { pinnedHttpsSourceTransport } from '../lib/primarySourceFetch.ts';
import { prepareSponsorshipClaimReview, type SponsorshipClaimDecision } from '../lib/sponsorshipClaimReview.ts';
import { evaluateSponsorshipProposalEvidenceGate } from '../lib/sponsorshipProposalEvidenceGate.ts';
import { buildSponsorshipLifecycleProjection } from '../lib/sponsorshipLifecycleProjection.ts';

export interface GscCompetitorRouterDependencies {
  /** Reuse the application's PostgreSQL pool; do not create a second pool per request. */
  pool: GscPostgresPool;
  /** Supply the application's Firebase requireAuth middleware. */
  requireAuth: RequestHandler;
  /** Exact Firebase UID configured for the single Jerry owner; absent means approval APIs fail closed. */
  configuredOwnerUid?: string;
  /** Server-only HMAC key for customer email identifiers; must be at least 32 bytes. */
  customerEmailHmacSecret?: string;
  now?: () => number;
  /** Explicitly owner-approved sponsor programme domains; empty means source verification is disabled. */
  officialSourceDomains?: string[];
}

function authenticatedOwnerUid(request: Request): string | null {
  const uid = (request as AuthRequest).user?.uid;
  return typeof uid === 'string' && uid.trim().length > 0 && uid.length <= 256
    ? uid.trim()
    : null;
}

/**
 * Authenticated competitor research endpoints.
 * Owner identity is read exclusively from the verified Firebase principal attached by requireAuth.
 * The request body is never trusted for tenant identity. These endpoints only record research;
 * they cannot publish campaigns, contact customers, spend money or authorize execution.
 */
export function createGscCompetitorRouter(dependencies: GscCompetitorRouterDependencies) {
  if (!dependencies?.pool || !dependencies.requireAuth) {
    throw new Error('A PostgreSQL pool and authentication middleware are required.');
  }

  const router = Router();
  const customerEmailHmacSecret = dependencies.customerEmailHmacSecret ?? process.env.JERRY_GSC_CUSTOMER_EMAIL_HMAC_SECRET ?? '';

  // Signed provider-to-server evidence ingestion; source-specific HMAC authenticates the upstream adapter.
  router.post('/commerce/country-evidence/ingest', (request: Request, response: Response): void => {
    const body = request.body as { envelope?: GscCountryEvidenceEnvelope; signature?: unknown } | null;
    const envelope = body?.envelope;
    const secret = envelope?.source === 'verified_provider_profile'
      ? process.env.JERRY_GSC_PROVIDER_PROFILE_WEBHOOK_SECRET
      : envelope?.source === 'verified_billing_profile'
        ? process.env.JERRY_GSC_BILLING_PROFILE_WEBHOOK_SECRET : undefined;
    try {
      const evidence = validateGscCountryEvidence({
        envelope: envelope as GscCountryEvidenceEnvelope,
        signature: typeof body?.signature === 'string' ? body.signature : '',
        secret: secret ?? '', now: dependencies.now?.() ?? Date.now(),
      });
      const ownerUid = dependencies.configuredOwnerUid?.trim();
      if (!ownerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
      void dependencies.pool.query(
        `INSERT INTO jerry_gsc_customer_country_evidence
          (owner_uid,customer_email_sha256,country_code,source,evidence_reference,verified_at)
         VALUES ($1,$2,$3,$4,$5,$6::timestamptz)
         ON CONFLICT (owner_uid,customer_email_sha256,source) DO UPDATE
           SET country_code=EXCLUDED.country_code, evidence_reference=EXCLUDED.evidence_reference,
               verified_at=EXCLUDED.verified_at
         WHERE jerry_gsc_customer_country_evidence.verified_at < EXCLUDED.verified_at`,
        [ownerUid, evidence.customerEmailSha256, evidence.countryCode, evidence.source, evidence.evidenceReference, evidence.verifiedAt],
      ).then(() => response.status(202).json({ accepted: true, source: evidence.source, countryCode: evidence.countryCode, customerIdentityMatched: true, checkoutEnabled: false }))
       .catch(() => response.status(503).json({ error: 'Country evidence could not be persisted.' }));
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Country evidence is invalid.' });
    }
  });

  router.use(dependencies.requireAuth);

  router.get('/commerce/checkout-readiness', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may inspect checkout readiness.' }); return; }
    const providerProfileConfigured = Boolean(process.env.JERRY_GSC_PROVIDER_PROFILE_WEBHOOK_SECRET?.trim());
    const billingProfileConfigured = Boolean(process.env.JERRY_GSC_BILLING_PROFILE_WEBHOOK_SECRET?.trim());
    try {
      const result = await dependencies.pool.query(`SELECT status, count(*)::int AS total FROM jerry_gsc_commerce_offers WHERE owner_uid=$1 GROUP BY status`, [ownerUid]);
      response.json({ offers: result.rows, countryEvidenceSources: { verifiedProviderProfile: providerProfileConfigured, verifiedBillingProfile: billingProfileConfigured }, countryEvidenceIngestionConfigured: providerProfileConfigured || billingProfileConfigured, customerCountryStillRequiredAtCheckout: true, checkoutEnabled: false, reason: 'Offer approval alone never enables checkout. Each customer requires fresh signed country evidence and independent checkout authorization.' });
    } catch { response.status(503).json({ error: 'Global Sales checkout readiness is unavailable.' }); }
  });

  // Owner-scoped Global Sales catalog. Creation never approves an offer or starts checkout.
  router.get('/commerce/offers', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured; commerce catalog is disabled.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may manage commerce offers.' }); return; }
    try {
      const result = await dependencies.pool.query(
        `SELECT offer_id AS id, brand, offer_type AS "offerType",
                sales_model AS "salesModel", title, status,
                amount_minor_units::text AS "amountMinorUnits", currency,
                eligible_countries AS "eligibleCountries", terms_version AS "termsVersion",
                terms.terms_content AS "termsContent", terms.terms_sha256 AS "termsSha256",
                offers.owner_approval_ref AS "ownerApprovalRef", offers.approved_at AS "approvedAt",
                offers.created_at AS "createdAt", offers.updated_at AS "updatedAt"
           FROM jerry_gsc_commerce_offers offers
           LEFT JOIN jerry_gsc_commerce_offer_terms terms
             ON terms.owner_uid=offers.owner_uid AND terms.offer_id=offers.offer_id
            AND terms.terms_version=offers.terms_version
          WHERE offers.owner_uid=$1
          ORDER BY offers.updated_at DESC, offers.offer_id LIMIT 200`,
        [ownerUid]
      );
      response.json({ offers: result.rows, checkoutEnabled: false });
    } catch {
      response.status(503).json({ error: 'Global Sales offer catalog is unavailable.' });
    }
  });

  router.post('/commerce/offers', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured; commerce catalog is disabled.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may create commerce offers.' }); return; }
    const body = request.body as {
      brand?: unknown; offerType?: unknown; salesModel?: unknown; title?: unknown;
      amountMinorUnits?: unknown; currency?: unknown; eligibleCountries?: unknown; termsVersion?: unknown; termsContent?: unknown;
    } | null;
    const brands = ['personal', 'company'];
    const offerTypes = ['digital_product', 'software', 'productized_service'];
    const salesModels = ['direct_digital', 'affiliate', 'reseller', 'dropshipping'];
    if (!body || !brands.includes(String(body.brand)) || !offerTypes.includes(String(body.offerType)) ||
        !salesModels.includes(String(body.salesModel)) || typeof body.title !== 'string' ||
        !body.title.trim() || body.title.trim().length > 200 ||
        typeof body.amountMinorUnits !== 'string' || !/^[1-9][0-9]*$/.test(body.amountMinorUnits) ||
        !Number.isSafeInteger(Number(body.amountMinorUnits)) ||
        (body.currency !== 'USD' && body.currency !== 'NGN') ||
        !Array.isArray(body.eligibleCountries) || body.eligibleCountries.length < 1 ||
        body.eligibleCountries.length > 100 ||
        !body.eligibleCountries.every(country => typeof country === 'string' && /^[A-Z]{2}$/.test(country)) ||
        new Set(body.eligibleCountries).size !== body.eligibleCountries.length ||
        typeof body.termsVersion !== 'string' || !body.termsVersion.trim() || body.termsVersion.length > 80 ||
        typeof body.termsContent !== 'string' || body.termsContent.trim().length < 20 || body.termsContent.trim().length > 50000) {
      response.status(400).json({ error: 'Provide valid offer details, a terms version, and canonical terms text between 20 and 50000 characters.' });
      return;
    }
    const offerId = randomUUID();
    const canonicalTerms = body.termsContent.trim();
    const termsSha256 = createHash('sha256').update(canonicalTerms, 'utf8').digest('hex');
    const client = await dependencies.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO jerry_gsc_commerce_offers
          (owner_uid,offer_id,brand,offer_type,sales_model,title,status,
           amount_minor_units,currency,eligible_countries,terms_version)
         VALUES ($1,$2,$3,$4,$5,$6,'draft',$7::bigint,$8,$9::text[],$10)`,
        [ownerUid, offerId, body.brand, body.offerType, body.salesModel,
         body.title.trim(), body.amountMinorUnits, body.currency,
         body.eligibleCountries, body.termsVersion.trim()]
      );
      await client.query(
        `INSERT INTO jerry_gsc_commerce_offer_terms
          (owner_uid,offer_id,terms_version,terms_content,terms_sha256,created_by_uid)
         VALUES ($1,$2,$3,$4,$5,$1)`,
        [ownerUid, offerId, body.termsVersion.trim(), canonicalTerms, termsSha256]
      );
      await client.query(
        `INSERT INTO jerry_gsc_commerce_offer_events
          (event_id, owner_uid, offer_id, event_type, actor_uid, details)
         VALUES ($1,$2,$3,'created',$2,$4::jsonb)`,
        [randomUUID(), ownerUid, offerId, JSON.stringify({
          currency: body.currency,
          eligibleCountries: body.eligibleCountries,
          termsVersion: body.termsVersion.trim(), termsSha256
        })]
      );
      await client.query('COMMIT');
      response.status(201).json({
        offer: {
          id: offerId, brand: body.brand, offerType: body.offerType,
          salesModel: body.salesModel, title: body.title.trim(), status: 'draft',
          amountMinorUnits: body.amountMinorUnits, currency: body.currency,
          eligibleCountries: body.eligibleCountries, termsVersion: body.termsVersion.trim(), termsSha256
        },
        checkoutEnabled: false
      });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      response.status(503).json({ error: 'Global Sales offer could not be stored.' });
    } finally {
      client.release();
    }
  });

  // Legacy approve endpoint is retained for compatibility, but remains audited and never enables checkout.
  router.post('/commerce/offers/:offerId/approve', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured; commerce approvals are disabled.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may approve commerce offers.' }); return; }
    const offerId = request.params.offerId;
    if (typeof offerId !== 'string' || !/^[0-9a-f-]{36}$/i.test(offerId)) {
      response.status(400).json({ error: 'A valid offer ID is required.' }); return;
    }
    const client = await dependencies.pool.connect();
    const approvalRef = randomUUID();
    try {
      await client.query('BEGIN');
      const current = await client.query<{ status: string; termsVersion: string }>(
        'SELECT status, terms_version AS "termsVersion" FROM jerry_gsc_commerce_offers WHERE owner_uid=$1 AND offer_id=$2 FOR UPDATE',
        [ownerUid, offerId]
      );
      if (current.rows[0]?.status !== 'draft') {
        await client.query('ROLLBACK');
        response.status(409).json({ error: 'Offer not found, not in draft state, or already approved.' });
        return;
      }
      const terms = await client.query<{ termsSha256: string }>(
        `SELECT terms_sha256 AS "termsSha256" FROM jerry_gsc_commerce_offer_terms
          WHERE owner_uid=$1 AND offer_id=$2 AND terms_version=$3`,
        [ownerUid, offerId, current.rows[0].termsVersion]
      );
      if (!terms.rows[0]?.termsSha256) {
        await client.query('ROLLBACK');
        response.status(409).json({ error: 'Offer cannot be approved without its immutable canonical terms artifact.' });
        return;
      }
      const result = await client.query(
        `UPDATE jerry_gsc_commerce_offers
            SET status='approved', owner_approval_ref=$3, approved_by_uid=$1,
                approved_at=now(), updated_at=now()
          WHERE owner_uid=$1 AND offer_id=$2 AND status='draft'
          RETURNING offer_id AS "offerId", status, owner_approval_ref AS "ownerApprovalRef",
                    approved_at AS "approvedAt"`,
        [ownerUid, offerId, approvalRef]
      );
      if (result.rows.length !== 1) {
        await client.query('ROLLBACK');
        response.status(409).json({ error: 'Offer could not be approved from its current state.' });
        return;
      }
      await client.query(
        `INSERT INTO jerry_gsc_commerce_offer_events
          (event_id, owner_uid, offer_id, event_type, actor_uid, approval_reference, details)
         VALUES ($1,$2,$3,'approved',$2,$4,$5::jsonb)`,
        [randomUUID(), ownerUid, offerId, approvalRef, JSON.stringify({ previousStatus: 'draft', newStatus: 'approved', termsVersion: current.rows[0].termsVersion, termsSha256: terms.rows[0].termsSha256 })]
      );
      await client.query('COMMIT');
      response.json({ offer: result.rows[0], checkoutEnabled: false });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      response.status(503).json({ error: 'Global Sales offer approval could not be recorded.' });
    } finally {
      client.release();
    }
  });

  // Prospect acquisition is part of GSC's existing customer funnel. These routes record evidence only;
  // they do not send messages, publish campaigns, incur spend or make commitments.
  router.post('/commerce/prospects', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may manage prospects.' }); return; }
    if (Buffer.byteLength(customerEmailHmacSecret, 'utf8') < 32) {
      response.status(503).json({ error: 'Prospect identity protection is not configured.' }); return;
    }
    try {
      const prospect = await new PostgresGscProspectRepository(dependencies.pool, ownerUid, customerEmailHmacSecret)
        .create(request.body as Parameters<PostgresGscProspectRepository['create']>[0]);
      response.status(201).json({ prospect, contactAttempted: false, spendAuthorized: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Prospect could not be stored.';
      response.status(/duplicate key|unique constraint/i.test(message) ? 409 : 400).json({ error: message });
    }
  });

  router.get('/commerce/prospects', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may view prospects.' }); return; }
    try {
      const limit = request.query.limit === undefined ? 100 : Number(request.query.limit);
      const stage = typeof request.query.stage === 'string' ? request.query.stage : undefined;
      const prospects = await new PostgresGscProspectRepository(dependencies.pool, ownerUid, customerEmailHmacSecret).list(stage, limit);
      response.json({ prospects, outboundMessagingEnabled: false });
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Prospect list is unavailable.' });
    }
  });

  router.post('/commerce/prospects/:prospectId/stage', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may update prospect stages.' }); return; }
    const body = request.body as { stage?: unknown; evidenceReference?: unknown } | null;
    try {
      if (typeof body?.stage !== 'string') throw new Error('A prospect stage is required.');
      const prospect = await new PostgresGscProspectRepository(dependencies.pool, ownerUid, customerEmailHmacSecret)
        .advanceStage(request.params.prospectId, body.stage as Parameters<PostgresGscProspectRepository['advanceStage']>[1],
          typeof body.evidenceReference === 'string' ? body.evidenceReference : undefined);
      response.json({ prospect, contactAttempted: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Prospect stage could not be updated.';
      response.status(/not found/i.test(message) ? 404 : /transition|suppressed/i.test(message) ? 409 : 400).json({ error: message });
    }
  });

  router.post('/commerce/prospects/:prospectId/suppress', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may suppress prospects.' }); return; }
    const body = request.body as { evidenceReference?: unknown } | null;
    try {
      if (typeof body?.evidenceReference !== 'string') throw new Error('Suppression evidence reference is required.');
      const prospect = await new PostgresGscProspectRepository(dependencies.pool, ownerUid, customerEmailHmacSecret)
        .suppress(request.params.prospectId, body.evidenceReference);
      response.json({ prospect, outboundContactBlocked: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Prospect could not be suppressed.';
      response.status(/not found/i.test(message) ? 404 : 400).json({ error: message });
    }
  });

  // Sales follow-up drafts are durable owner-review items, never outbound messages.
  router.post('/commerce/prospects/:prospectId/follow-up-drafts', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may create sales follow-up drafts.' }); return; }
    const body = request.body as { businessName?: unknown; recipientName?: unknown } | null;
    const idempotencyKey = String(request.header('Idempotency-Key') ?? '').trim();
    if (!idempotencyKey) { response.status(400).json({ error: 'Idempotency-Key header is required.' }); return; }
    try {
      if (typeof body?.businessName !== 'string') throw new Error('Business name is required.');
      if (body.recipientName !== undefined && typeof body.recipientName !== 'string') throw new Error('Recipient name must be text.');
      const draft = await new PostgresGscSalesFollowUpDraftRepository(dependencies.pool, ownerUid).createPending({
        prospectId: request.params.prospectId,
        businessName: body.businessName,
        recipientName: typeof body.recipientName === 'string' ? body.recipientName : undefined,
        idempotencyKey,
      });
      response.status(201).json({ draft, sendAllowed: false, contactAttempted: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sales follow-up draft could not be created.';
      response.status(/not found/i.test(message) ? 404 : /idempotency key/i.test(message) ? 409 : 400).json({ error: message });
    }
  });

  router.get('/commerce/follow-up-drafts', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may view sales follow-up drafts.' }); return; }
    try {
      const limit = request.query.limit === undefined ? 100 : Number(request.query.limit);
      const drafts = await new PostgresGscSalesFollowUpDraftRepository(dependencies.pool, ownerUid).listPending(limit);
      response.json({ drafts, sendAllowed: false });
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Sales follow-up review queue is unavailable.' });
    }
  });

  router.post('/commerce/follow-up-drafts/:draftId/review', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may review sales follow-up drafts.' }); return; }
    const body = request.body as { decision?: unknown; reviewNote?: unknown } | null;
    if (body?.decision !== 'approved' && body?.decision !== 'rejected') {
      response.status(400).json({ error: 'Decision must be approved or rejected.' }); return;
    }
    if (body.reviewNote !== undefined && typeof body.reviewNote !== 'string') {
      response.status(400).json({ error: 'Review note must be text.' }); return;
    }
    try {
      const draft = await new PostgresGscSalesFollowUpDraftRepository(dependencies.pool, ownerUid).decideReview({
        draftId: request.params.draftId,
        decision: body.decision,
        reviewNote: typeof body.reviewNote === 'string' ? body.reviewNote : undefined,
      });
      response.json({ draft, sendAllowed: false, contactAttempted: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sales follow-up review could not be recorded.';
      response.status(/not found/i.test(message) ? 404 : /already reviewed|race/i.test(message) ? 409 : 400).json({ error: message });
    }
  });

  // Customer and draft-order APIs: tenant identity is always derived from Firebase auth.
  router.post('/commerce/customers', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may manage customers.' }); return; }
    if (Buffer.byteLength(customerEmailHmacSecret, 'utf8') < 32) { response.status(503).json({ error: 'Customer email HMAC secret is not configured; customer creation is disabled.' }); return; }
    try {
      const customer = await new PostgresGscCommerceOrderRepository(dependencies.pool, ownerUid, customerEmailHmacSecret)
        .createCustomer(request.body as { displayName: string; email: string; countryCode: string; consentReference: string });
      response.status(201).json({ customer });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Customer could not be stored.';
      response.status(/duplicate key|unique constraint/i.test(message) ? 409 : 400)
        .json({ error: /duplicate key|unique constraint/i.test(message) ? 'A customer with this contact already exists.' : message });
    }
  });

  router.get('/commerce/customers', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may view customers.' }); return; }
    try {
      const limit = request.query.limit === undefined ? 100 : Number(request.query.limit);
      const customers = await new PostgresGscCommerceOrderRepository(dependencies.pool, ownerUid, customerEmailHmacSecret).listCustomers(limit);
      response.json({ customers });
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Customer list is unavailable.' });
    }
  });

  router.post('/commerce/orders', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may create orders.' }); return; }
    const idempotencyKey = request.header('Idempotency-Key') ?? '';
    try {
      const order = await new PostgresGscCommerceOrderRepository(dependencies.pool, ownerUid, customerEmailHmacSecret)
        .createDraftOrder({ ...(request.body as { customerId: string; offerId: string }), idempotencyKey });
      response.status(201).json({ order, paymentRequested: false, checkoutEnabled: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Order could not be created.';
      response.status(/duplicate key|unique constraint/i.test(message) ? 409 : /not found|approved offer/i.test(message) ? 404 : 400)
        .json({ error: message });
    }
  });

  router.post('/commerce/orders/:orderId/approve-proposal', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may approve proposals.' }); return; }
    try {
      const order = await new PostgresGscCommerceOrderRepository(dependencies.pool, ownerUid, customerEmailHmacSecret)
        .approveProposal(request.params.orderId, ownerUid);
      response.json({ order, customerContacted: false, paymentRequested: false, checkoutEnabled: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Proposal approval failed.';
      response.status(/not found/i.test(message) ? 404 : /transition|approval reference/i.test(message) ? 409 : 400)
        .json({ error: message });
    }
  });

  router.post('/commerce/orders/:orderId/cancel', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may cancel draft orders.' }); return; }
    const body = request.body as { reason?: unknown } | null;
    try {
      const order = await new PostgresGscCommerceOrderRepository(dependencies.pool, ownerUid, customerEmailHmacSecret)
        .cancelDraftOrder(request.params.orderId, ownerUid, typeof body?.reason === 'string' ? body.reason : '');
      response.json({ order, paymentActionTaken: false, refundIssued: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Order cancellation failed.';
      response.status(/not found/i.test(message) ? 404 : /transition/i.test(message) ? 409 : 400)
        .json({ error: message });
    }
  });

  router.post('/commerce/orders/:orderId/fulfillment/start', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may start fulfillment.' }); return; }
    try {
      const order = await new PostgresGscCommerceOrderRepository(dependencies.pool, ownerUid, customerEmailHmacSecret)
        .startFulfillment(request.params.orderId, ownerUid);
      response.json({ order, customerNotified: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Fulfillment could not be started.';
      response.status(/not found/i.test(message) ? 404 : /transition/i.test(message) ? 409 : 400).json({ error: message });
    }
  });

  router.post('/commerce/orders/:orderId/fulfillment/deliver', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may record delivery.' }); return; }
    const body = request.body as { deliverableReference?: unknown } | null;
    try {
      const order = await new PostgresGscCommerceOrderRepository(dependencies.pool, ownerUid, customerEmailHmacSecret)
        .markDelivered(request.params.orderId, ownerUid, typeof body?.deliverableReference === 'string' ? body.deliverableReference : '');
      response.json({ order, customerNotified: false, customerAcceptanceRecorded: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Delivery could not be recorded.';
      response.status(/not found/i.test(message) ? 404 : /transition/i.test(message) ? 409 : 400).json({ error: message });
    }
  });

  router.get('/commerce/orders', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may view orders.' }); return; }
    try {
      const limit = request.query.limit === undefined ? 100 : Number(request.query.limit);
      const orders = await new PostgresGscCommerceOrderRepository(dependencies.pool, ownerUid, customerEmailHmacSecret).listOrders(limit);
      response.json({ orders });
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Order list is unavailable.' });
    }
  });


  // Read-only daily net-profit report. The store queries Jerry's existing GSC,
  // Flutterwave settlement-allocation and journal tables; missing cost coverage
  // deliberately returns NOT_PROVEN instead of treating unknown costs as zero.
  router.get('/commerce/net-profit/daily', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may view net-profit evidence.' }); return; }
    const date = typeof request.query.date === 'string' ? request.query.date : '';
    const currency = request.query.currency === 'NGN' ? 'NGN' : request.query.currency === 'USD' ? 'USD' : null;
    if (!currency) { response.status(400).json({ error: 'Specify currency=USD or currency=NGN.' }); return; }
    try {
      const report = await getGscDailyNetProfitReport({ ownerUid, date, currency });
      response.json({ report, targetAchieved: report.status === 'TARGET_MET', evidenceOnly: true, withdrawalsAuthorized: false });
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Daily net-profit report is unavailable.' });
    }
  });

  router.get('/seo/crawl-approvals', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    if (!ownerUid) {
      response.status(401).json({ error: 'Authenticated owner identity is required.' });
      return;
    }
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!configuredOwnerUid) {
      response.status(503).json({ error: 'Jerry owner identity is not configured; crawl approvals are disabled.' });
      return;
    }
    if (ownerUid !== configuredOwnerUid) {
      response.status(403).json({ error: 'Only the configured Jerry owner may manage crawl approvals.' });
      return;
    }
    try {
      const approvals = await new PostgresGscSeoCrawlApprovalStore(dependencies.pool, configuredOwnerUid).list();
      response.json({ approvals, crawlStarted: false, executionAuthorized: false });
    } catch {
      response.status(500).json({ error: 'Crawl approvals could not be loaded.' });
    }
  });

  router.post('/seo/crawl-approvals', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    if (!ownerUid) {
      response.status(401).json({ error: 'Authenticated owner identity is required.' });
      return;
    }
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!configuredOwnerUid) {
      response.status(503).json({ error: 'Jerry owner identity is not configured; crawl approvals are disabled.' });
      return;
    }
    if (ownerUid !== configuredOwnerUid) {
      response.status(403).json({ error: 'Only the configured Jerry owner may manage crawl approvals.' });
      return;
    }

    const body = request.body as { approvalId?: unknown; url?: unknown; expiresAt?: unknown; maxRequests?: unknown } | null;
    if (!body || typeof body.approvalId !== 'string' ||
        typeof body.url !== 'string' || typeof body.expiresAt !== 'string' ||
        !Number.isInteger(body.maxRequests) || (body.maxRequests as number) < 1 || (body.maxRequests as number) > 100) {
      response.status(400).json({ error: 'Provide approvalId, canonical HTTPS url, ISO expiry, and a request quota from 1 to 100.' });
      return;
    }

    try {
      const target = validateGscSeoCrawlTarget(body.url);
      if (target.href !== body.url || target.hash) {
        response.status(400).json({ error: 'Crawl approval URL must be canonical HTTPS without a fragment.' });
        return;
      }
      const now = dependencies.now?.() ?? Date.now();
      const expiresAt = Date.parse(body.expiresAt);
      if (!Number.isSafeInteger(now) || !Number.isFinite(expiresAt) ||
          new Date(expiresAt).toISOString() !== body.expiresAt ||
          expiresAt <= now || expiresAt - now > 30 * 24 * 60 * 60 * 1000) {
        response.status(400).json({ error: 'Approval expiry must be a canonical ISO timestamp within the next 30 days.' });
        return;
      }
      const store = new PostgresGscSeoCrawlApprovalStore(dependencies.pool, configuredOwnerUid);
      await store.create({
        approvalId: body.approvalId,
        canonicalUrl: target.href,
        approvedAt: now,
        expiresAt,
        maxRequests: body.maxRequests as number
      });
      response.status(201).json({
        approval: { approvalId: body.approvalId, canonicalUrl: target.href, approvedAt: new Date(now).toISOString(), expiresAt: body.expiresAt, maxRequests: body.maxRequests },
        crawlStarted: false,
        executionAuthorized: false
      });
    } catch {
      response.status(400).json({ error: 'Crawl approval failed validation or could not be stored.' });
    }
  });

  // Queue one exact-URL, owner-approved public research refresh. This persists intent only;
  // a separately enabled worker must claim and execute it. It never sends outreach or spends.
  router.post('/seo/prospect-refresh-jobs', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!ownerUid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return; }
    if (!configuredOwnerUid) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return; }
    if (ownerUid !== configuredOwnerUid) { response.status(403).json({ error: 'Only the configured Jerry owner may queue prospect research.' }); return; }
    if (Buffer.byteLength(customerEmailHmacSecret, 'utf8') < 32) {
      response.status(503).json({ error: 'Prospect identity protection is not configured.' }); return;
    }
    const body = request.body as { prospectId?: unknown; approvalId?: unknown; url?: unknown; maxAttempts?: unknown } | null;
    const idempotencyKey = request.header('Idempotency-Key') ?? '';
    if (!body || typeof body.prospectId !== 'string' || typeof body.approvalId !== 'string' ||
        typeof body.url !== 'string' || !idempotencyKey.trim() ||
        (body.maxAttempts !== undefined && (!Number.isInteger(body.maxAttempts) || (body.maxAttempts as number) < 1 || (body.maxAttempts as number) > 5))) {
      response.status(400).json({ error: 'Provide prospectId, approvalId, canonical HTTPS url, Idempotency-Key and optional maxAttempts from 1 to 5.' }); return;
    }
    try {
      const target = validateGscSeoCrawlTarget(body.url);
      if (target.href !== body.url || target.hash) throw new Error('The refresh URL must be canonical HTTPS without a fragment.');
      const approval = await dependencies.pool.query<{ approval_id: string }>(
        `SELECT approval_id FROM jerry_gsc_seo_crawl_approvals
          WHERE owner_uid=$1 AND approved_by_uid=$1 AND approval_id=$2 AND canonical_url=$3
            AND status='active' AND approved_at<=now() AND expires_at>now()
            AND requests_used<max_requests`,
        [ownerUid, body.approvalId, target.href]
      );
      if (approval.rows.length !== 1) {
        response.status(409).json({ error: 'An active, unexpired owner approval with remaining quota must match this exact URL before queueing.' }); return;
      }
      const prospect = await new PostgresGscProspectRepository(dependencies.pool, ownerUid, customerEmailHmacSecret).get(body.prospectId);
      if (!prospect) { response.status(404).json({ error: 'Prospect was not found in the configured owner account.' }); return; }
      if (prospect.stage !== 'researched' || prospect.suppressed || prospect.sourceType !== 'public_web' || prospect.sourceReference !== target.href) {
        response.status(409).json({ error: 'Only an unsuppressed researched prospect with an exact matching public source URL can be queued.' }); return;
      }
      const queued = await new PostgresGscSeoProspectRefreshQueue(dependencies.pool, ownerUid).enqueue({
        prospectId: prospect.id, approvalId: body.approvalId, canonicalUrl: target.href,
        idempotencyKey, ...(body.maxAttempts === undefined ? {} : { maxAttempts: body.maxAttempts as number }),
      });
      response.status(queued.created ? 202 : 200).json({
        job: queued, queued: true, executionStarted: false, outreachAuthorized: false, spendingAuthorized: false,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Prospect refresh could not be queued.';
      response.status(/IDEMPOTENCY_CONFLICT/.test(message) ? 409 : 400).json({ error: message });
    }
  });

  router.post('/seo/crawl-approvals/:approvalId/revoke', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    if (!ownerUid) {
      response.status(401).json({ error: 'Authenticated owner identity is required.' });
      return;
    }
    const configuredOwnerUid = dependencies.configuredOwnerUid?.trim();
    if (!configuredOwnerUid) {
      response.status(503).json({ error: 'Jerry owner identity is not configured; crawl approvals are disabled.' });
      return;
    }
    if (ownerUid !== configuredOwnerUid) {
      response.status(403).json({ error: 'Only the configured Jerry owner may manage crawl approvals.' });
      return;
    }

    try {
      const store = new PostgresGscSeoCrawlApprovalStore(dependencies.pool, configuredOwnerUid);
      const revoked = await store.revoke(request.params.approvalId, dependencies.now?.() ?? Date.now());
      response.status(revoked ? 200 : 404).json({ revoked });
    } catch {
      response.status(400).json({ error: 'Crawl approval revocation failed validation.' });
    }
  });

  router.post('/social/content-plan', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    if (!ownerUid) {
      response.status(401).json({ error: 'Authenticated owner identity is required.' });
      return;
    }

    const body = request.body as { contentRequest?: unknown } | null;
    if (!body || !body.contentRequest || typeof body.contentRequest !== 'object' || Array.isArray(body.contentRequest)) {
      response.status(400).json({ error: 'A social content request object is required.' });
      return;
    }

    try {
      const plan = buildGscSocialContentPlan(
        body.contentRequest as GscSocialContentRequest,
        dependencies.now?.() ?? Date.now()
      );
      response.json({ plan, publishingAuthorized: false });
    } catch {
      response.status(400).json({ error: 'Social content request failed validation.' });
    }
  });

  router.post('/seo/audit', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    if (!ownerUid) {
      response.status(401).json({ error: 'Authenticated owner identity is required.' });
      return;
    }

    const body = request.body as { snapshot?: unknown } | null;
    if (!body || !body.snapshot || typeof body.snapshot !== 'object' || Array.isArray(body.snapshot)) {
      response.status(400).json({ error: 'A page snapshot object is required.' });
      return;
    }

    try {
      const audit = auditGscSeoPage(
        body.snapshot as GscSeoPageSnapshot,
        dependencies.now?.() ?? Date.now()
      );
      response.json({ audit, executionAuthorized: false });
    } catch {
      response.status(400).json({ error: 'SEO page snapshot failed validation.' });
    }
  });

  router.post('/opportunities/preview', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    if (!ownerUid) {
      response.status(401).json({ error: 'Authenticated owner identity is required.' });
      return;
    }

    const body = request.body as { candidates?: unknown } | null;
    if (!body || !Array.isArray(body.candidates) ||
        body.candidates.length < 1 || body.candidates.length > 200) {
      response.status(400).json({ error: 'Submit between 1 and 200 opportunity candidates.' });
      return;
    }

    try {
      const generatedAt = new Date(dependencies.now?.() ?? Date.now()).toISOString();
      const feed = buildGscDailyOpportunityFeed(body.candidates as GscDailyCandidate[], generatedAt);
      response.json({ feed, executionAuthorized: false });
    } catch {
      response.status(400).json({ error: 'Opportunity candidates failed validation.' });
    }
  });

  router.get('/competitors', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    if (!ownerUid) {
      response.status(401).json({ error: 'Authenticated owner identity is required.' });
      return;
    }

    const limitValue = typeof request.query.limit === 'string'
      ? Number(request.query.limit)
      : undefined;
    if (limitValue !== undefined && (!Number.isInteger(limitValue) || limitValue < 1 || limitValue > 1000)) {
      response.status(400).json({ error: 'History limit must be between 1 and 1000.' });
      return;
    }

    const repository = new PostgresGscCompetitorObservationRepository(dependencies.pool, ownerUid);
    try {
      const observations = await repository.list({
        countryCode: typeof request.query.countryCode === 'string'
          ? request.query.countryCode
          : undefined,
        competitorName: typeof request.query.competitorName === 'string'
          ? request.query.competitorName
          : undefined,
        limit: limitValue
      });
      response.json({ observations });
    } catch {
      response.status(500).json({ error: 'Competitor history could not be loaded.' });
    }
  });

  router.post('/competitors/observations', async (request: Request, response: Response): Promise<void> => {
    const ownerUid = authenticatedOwnerUid(request);
    if (!ownerUid) {
      response.status(401).json({ error: 'Authenticated owner identity is required.' });
      return;
    }

    const body = request.body as { observations?: unknown } | null;
    if (!body || !Array.isArray(body.observations) ||
        body.observations.length < 1 || body.observations.length > 100) {
      response.status(400).json({ error: 'Submit between 1 and 100 competitor observations.' });
      return;
    }

    const repository = new PostgresGscCompetitorObservationRepository(dependencies.pool, ownerUid);
    try {
      const result = await ingestGscCompetitorObservations(
        repository,
        body.observations as GscCompetitorOfferObservation[],
        dependencies.now?.() ?? Date.now()
      );
      response.status(201).json(result);
    } catch {
      response.status(500).json({ error: 'Competitor observations could not be stored.' });
    }
  });


  // Sponsorship drafts and review history are owner-only. These endpoints never submit an application.
  const requireConfiguredSponsorshipOwner = (request: Request, response: Response): string | null => {
    const uid = authenticatedOwnerUid(request);
    const configured = dependencies.configuredOwnerUid?.trim();
    if (!uid) { response.status(401).json({ error: 'Authenticated owner identity is required.' }); return null; }
    if (!configured) { response.status(503).json({ error: 'Jerry owner identity is not configured.' }); return null; }
    if (uid !== configured) { response.status(403).json({ error: 'Only the configured Jerry owner may review sponsorship proposals.' }); return null; }
    return uid;
  };
  const validOpportunityId = (value: unknown): value is string =>
    typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

  router.post('/sponsorship/opportunities', async (request: Request, response: Response): Promise<void> => {
    const uid = requireConfiguredSponsorshipOwner(request, response);
    if (!uid) return;
    const body = request.body as { sponsorName?: unknown; programName?: unknown; sourceUrl?: unknown; geography?: unknown; deadlineAt?: unknown } | null;
    if (!body || typeof body.sponsorName !== 'string' || typeof body.programName !== 'string' ||
        typeof body.sourceUrl !== 'string' ||
        (body.geography !== undefined && body.geography !== null && typeof body.geography !== 'string') ||
        (body.deadlineAt !== undefined && body.deadlineAt !== null && typeof body.deadlineAt !== 'string')) {
      response.status(400).json({ error: 'Sponsor, programme and official HTTPS source are required.' }); return;
    }
    try {
      const result = await createSponsorshipOpportunity({
        uid, sponsorName: body.sponsorName, programName: body.programName,
        sourceUrl: body.sourceUrl, geography: body.geography as string | null | undefined,
        deadlineAt: body.deadlineAt as string | null | undefined,
      });
      response.status(201).json({ ...result, eligibilityStatus: 'unknown', status: 'discovered', applicationSubmitted: false });
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Sponsorship opportunity could not be saved.' });
    }
  });

  router.get('/sponsorship/opportunities', async (request: Request, response: Response): Promise<void> => {
    const uid = requireConfiguredSponsorshipOwner(request, response);
    if (!uid) return;
    try {
      const opportunities = await listSponsorshipOpportunities(uid);
      response.json({ opportunities, submissionsEnabled: false });
    } catch {
      response.status(503).json({ error: 'Sponsorship opportunity list is unavailable.' });
    }
  });

  router.post('/sponsorship/opportunities/:opportunityId/verify-source', async (request: Request, response: Response): Promise<void> => {
    const uid = requireConfiguredSponsorshipOwner(request, response);
    if (!uid) return;
    if (!validOpportunityId(request.params.opportunityId)) { response.status(400).json({ error: 'A valid sponsorship opportunity ID is required.' }); return; }
    try {
      const opportunities = await listSponsorshipOpportunities(uid);
      const opportunity = opportunities.find(item => item.id === request.params.opportunityId);
      if (!opportunity) { response.status(404).json({ error: 'Sponsorship opportunity was not found for this owner.' }); return; }
      const configuredDomains = dependencies.officialSourceDomains ??
        (process.env.JERRY_SPONSOR_OFFICIAL_SOURCE_DOMAINS ?? '').split(',').map(value => value.trim()).filter(Boolean);
      const evidence = await verifySponsorshipOfficialSource({
        url: String(opportunity.source_url),
        sponsorName: String(opportunity.sponsor_name),
        programmeName: String(opportunity.program_name),
        approvedDomains: configuredDomains,
        transport: pinnedHttpsSourceTransport,
      });
      const eventId = await appendSponsorshipReviewEvent({
        uid, opportunityId: request.params.opportunityId, eventType: 'source_checked',
        evidenceReference: evidence.contentSha256,
        details: { verification: evidence },
      });
      response.json({ evidence, eventId, persisted: true, eligibilityVerified: false, submissionAuthorized: false });
    } catch (error) {
      response.status(422).json({ error: error instanceof Error ? error.message : 'Official source verification failed closed.', submissionAuthorized: false });
    }
  });

  router.get('/sponsorship/opportunities/:opportunityId/proposals', async (request: Request, response: Response): Promise<void> => {
    const uid = requireConfiguredSponsorshipOwner(request, response);
    if (!uid) return;
    if (!validOpportunityId(request.params.opportunityId)) { response.status(400).json({ error: 'A valid sponsorship opportunity ID is required.' }); return; }
    try {
      const versions = await listSponsorshipProposalVersions(uid, request.params.opportunityId);
      response.json({ versions, submissionAuthorized: false });
    } catch {
      response.status(503).json({ error: 'Sponsorship proposal versions are unavailable.' });
    }
  });

  router.get('/sponsorship/opportunities/:opportunityId/history', async (request: Request, response: Response): Promise<void> => {
    const uid = requireConfiguredSponsorshipOwner(request, response);
    if (!uid) return;
    if (!validOpportunityId(request.params.opportunityId)) { response.status(400).json({ error: 'A valid sponsorship opportunity ID is required.' }); return; }
    try {
      const events = await listSponsorshipReviewHistory(uid, request.params.opportunityId);
      response.json({ events, submissionAuthorized: false });
    } catch {
      response.status(503).json({ error: 'Sponsorship review history is unavailable.' });
    }
  });

  router.get('/sponsorship/opportunities/:opportunityId/lifecycle', async (request: Request, response: Response): Promise<void> => {
    const uid = requireConfiguredSponsorshipOwner(request, response);
    if (!uid) return;
    if (!validOpportunityId(request.params.opportunityId)) { response.status(400).json({ error: 'A valid sponsorship opportunity ID is required.' }); return; }
    try {
      const [events, versions, receiptJournalLinks] = await Promise.all([
        listSponsorshipReviewHistory(uid, request.params.opportunityId),
        listSponsorshipProposalVersions(uid, request.params.opportunityId),
        listSponsorshipReceiptJournalLinks(uid, request.params.opportunityId),
      ]);
      const lifecycle = buildSponsorshipLifecycleProjection(events, versions);
      response.json({
        lifecycle,
        receiptJournalLinks,
        evidenceBoundary: 'Receipt-to-journal links prove only that a provider-verified receipt was posted to deferred income. They do not prove bank reconciliation, earned revenue, profit or withdrawable funds.',
      });
    } catch {
      response.status(503).json({ error: 'Sponsorship lifecycle projection is unavailable.' });
    }
  });

  router.post('/sponsorship/opportunities/:opportunityId/proposals', async (request: Request, response: Response): Promise<void> => {
    const uid = requireConfiguredSponsorshipOwner(request, response);
    if (!uid) return;
    if (!validOpportunityId(request.params.opportunityId)) { response.status(400).json({ error: 'A valid sponsorship opportunity ID is required.' }); return; }
    const body = request.body as { proposalText: unknown; sourceCheckedAt: unknown; fitScore?: unknown; evidence?: unknown } | null;
    if (!body || typeof body.proposalText !== 'string' || typeof body.sourceCheckedAt !== 'string') {
      response.status(400).json({ error: 'Proposal text and owner-attested source-check timestamp are required.' }); return;
    }
    let draft: ReturnType<typeof prepareOwnerSubmittedSponsorshipDraft>;
    try {
      draft = prepareOwnerSubmittedSponsorshipDraft(body);
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Proposal draft is invalid.' }); return;
    }
    try {
      const history = await listSponsorshipReviewHistory(uid, request.params.opportunityId);
      const claimGate = evaluateSponsorshipProposalEvidenceGate(history, uid);
      if (!claimGate.ready || !claimGate.snapshot) {
        response.status(409).json({
          error: 'Proposal saving is blocked until every required claim in the latest official-source capture has a valid owner confirmation.',
          blockers: claimGate.blockers,
          submissionAuthorized: false,
        });
        return;
      }
      draft.evidence = {
        ...draft.evidence,
        claimReviewGate: claimGate.snapshot,
      };
      const version = await createSponsorshipProposalVersion({
        uid, opportunityId: request.params.opportunityId, ...draft,
      });
      response.status(201).json({ ...version, savedForOwnerReview: true, submissionAuthorized: false });
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Sponsorship proposal could not be saved.' });
    }
  });

  router.post('/sponsorship/opportunities/:opportunityId/claim-reviews', async (request: Request, response: Response): Promise<void> => {
    const uid = requireConfiguredSponsorshipOwner(request, response);
    if (!uid) return;
    if (!validOpportunityId(request.params.opportunityId)) { response.status(400).json({ error: 'A valid sponsorship opportunity ID is required.' }); return; }
    const body = request.body as { sourceEventId?: unknown; sourceContentSha256?: unknown; candidateIndex?: unknown; decision?: unknown; note?: unknown } | null;
    if (!body || typeof body.sourceEventId !== 'string' || typeof body.sourceContentSha256 !== 'string' ||
        !Number.isInteger(body.candidateIndex) || typeof body.decision !== 'string' ||
        (body.note !== undefined && typeof body.note !== 'string')) {
      response.status(400).json({ error: 'A source event, content digest, candidate index and owner decision are required.' }); return;
    }
    try {
      const history = await listSponsorshipReviewHistory(uid, request.params.opportunityId);
      const review = prepareSponsorshipClaimReview({
        sourceEventId: body.sourceEventId,
        sourceContentSha256: body.sourceContentSha256,
        candidateIndex: body.candidateIndex as number,
        decision: body.decision as SponsorshipClaimDecision,
        note: body.note as string | undefined,
      }, history);
      const eventId = await appendSponsorshipReviewEvent({
        uid, opportunityId: request.params.opportunityId, eventType: 'eligibility_reviewed',
        evidenceReference: review.excerptSha256,
        details: { claimReview: review },
      });
      response.status(201).json({ eventId, review, recorded: true, submissionAuthorized: false });
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Claim review could not be recorded.' });
    }
  });

  router.post('/sponsorship/opportunities/:opportunityId/recognition-reviews/build', async (request: Request, response: Response): Promise<void> => {
    const uid = requireConfiguredSponsorshipOwner(request, response);
    if (!uid) return;
    if (!validOpportunityId(request.params.opportunityId)) {
      response.status(400).json({ error: 'A valid sponsorship opportunity ID is required.' }); return;
    }
    const body = request.body as { agreementReference?: unknown } | null;
    if (!body || typeof body.agreementReference !== 'string' || !body.agreementReference.trim() || body.agreementReference.length > 2048) {
      response.status(400).json({ error: 'A bounded persisted agreement reference is required.' }); return;
    }
    try {
      const result = await buildSponsorshipRecognitionReviewFromPersistedEvidence({
        uid, opportunityId:request.params.opportunityId, agreementReference:body.agreementReference,
      });
      response.status(201).json({ ...result, evidenceOrigin:'server_persisted_records',
        accountingReviewOnly:true, journalPostingAuthorized:false, withdrawalAuthorized:false });
    } catch (error) {
      response.status(400).json({ error:error instanceof Error?error.message:'Persisted recognition review could not be built.' });
    }
  });

  router.post('/sponsorship/opportunities/:opportunityId/recognition-reviews/:reviewId/owner-decision', async (request: Request, response: Response): Promise<void> => {
    const uid = requireConfiguredSponsorshipOwner(request, response);
    if (!uid) return;
    if (!validOpportunityId(request.params.opportunityId) || !validOpportunityId(request.params.reviewId)) {
      response.status(400).json({ error: 'Valid opportunity and recognition review IDs are required.' }); return;
    }
    const body = request.body as { evidenceSnapshotSha256?: unknown; decision?: unknown; note?: unknown } | null;
    if (!body || typeof body.evidenceSnapshotSha256 !== 'string' || typeof body.decision !== 'string' ||
        (body.note !== undefined && typeof body.note !== 'string')) {
      response.status(400).json({ error: 'Evidence fingerprint and owner decision are required.' }); return;
    }
    try {
      const result = await recordSponsorshipRecognitionOwnerDecision({
        uid, opportunityId: request.params.opportunityId, reviewId: request.params.reviewId,
        evidenceSnapshotSha256: body.evidenceSnapshotSha256,
        decision: body.decision as 'approved_for_accounting_review' | 'rejected' | 'needs_more_evidence',
        note: body.note as string | undefined,
      });
      response.status(201).json({ ...result, accountingReviewOnly: true, submissionAuthorized: false });
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Recognition owner decision could not be recorded.' });
    }
  });

  router.post('/sponsorship/opportunities/:opportunityId/review-events', async (request: Request, response: Response): Promise<void> => {
    const uid = requireConfiguredSponsorshipOwner(request, response);
    if (!uid) return;
    if (!validOpportunityId(request.params.opportunityId)) { response.status(400).json({ error: 'A valid sponsorship opportunity ID is required.' }); return; }
    const body = request.body as { eventType?: unknown; proposalVersion?: unknown; evidenceReference?: unknown; details?: unknown } | null;
    // Source checks and fit scores are emitted only by trusted server-side paths.
    // The owner-facing endpoint may record manual eligibility review and decisions only.
    const allowed = ['eligibility_reviewed','owner_approved','owner_rejected'];
    if (!body || typeof body.eventType !== 'string' || !allowed.includes(body.eventType) ||
        (body.proposalVersion !== undefined && body.proposalVersion !== null && (!Number.isInteger(body.proposalVersion) || (body.proposalVersion as number) < 1)) ||
        (body.evidenceReference !== undefined && body.evidenceReference !== null && typeof body.evidenceReference !== 'string') ||
        (body.details !== undefined && (!body.details || Array.isArray(body.details) || typeof body.details !== 'object' || JSON.stringify(body.details).length > 20_000 || Object.prototype.hasOwnProperty.call(body.details, 'claimReview')))) {
      response.status(400).json({ error: 'Only manual eligibility review and owner decision events may be recorded here; source and fit events are server-generated.' }); return;
    }
    try {
      const eventId = await appendSponsorshipReviewEvent({
        uid, opportunityId: request.params.opportunityId,
        eventType: body.eventType as 'eligibility_reviewed' | 'owner_approved' | 'owner_rejected',
        proposalVersion: body.proposalVersion as number | null | undefined,
        evidenceReference: body.evidenceReference as string | null | undefined,
        details: body.details as Record<string, unknown> | undefined,
      });
      response.status(201).json({ eventId, recorded: true, submissionAuthorized: false });
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Sponsorship review event could not be recorded.' });
    }
  });

  return router;
}
