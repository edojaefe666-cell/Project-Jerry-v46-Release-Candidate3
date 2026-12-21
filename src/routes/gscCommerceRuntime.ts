import { createHash, createHmac } from 'node:crypto';
import express, { type RequestHandler } from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { pool } from '../db/index.ts';
import { PostgresGscProspectRepository } from '../db/gscProspectRepository.ts';
import { PostgresGscCommerceOrderRepository } from '../db/gscCommerceOrderRepository.ts';
import { PostgresGscBuyerCheckoutTokenStore } from '../db/gscBuyerCheckoutTokenStore.ts';
import type { GscBuyerCheckoutClaim } from '../db/gscBuyerCheckoutTokenStore.ts';
import { createGscUnsubscribeToken, verifyGscUnsubscribeToken } from '../lib/gscUnsubscribeToken.ts';
import type { GscPostgresPool } from '../db/gscCompetitorObservationRepository.ts';

export interface GscCommerceRuntimeDependencies {
  pool: GscPostgresPool;
  requireAuth: RequestHandler;
  configuredOwnerUid?: string;
  emailHmacSecret: string;
  unsubscribeSecret: string;
  buyerCheckoutEnabled?: () => boolean | Promise<boolean>;
  initializeBuyerCheckout?: (input: {
    claim: GscBuyerCheckoutClaim;
    customerEmail: string;
  }) => Promise<{ paymentOrderId: string; checkoutUrl: string }>;
}

export function createGscCommerceRouter(dependencies: GscCommerceRuntimeDependencies) {
  const router = express.Router();

  // Public RFC 8058 one-click endpoint. It intentionally precedes requireAuth:
  // possession of a short-lived signed token authorizes suppression only.
  router.post('/public/unsubscribe/:token', express.urlencoded({ extended: false, limit: '2kb' }), async (req, res) => {
    const claims = verifyGscUnsubscribeToken(req.params.token, dependencies.unsubscribeSecret);
    if (!claims) {
      res.status(400).json({ error: 'Unsubscribe link is invalid or expired.' });
      return;
    }
    if (req.body?.['List-Unsubscribe'] !== 'One-Click') {
      res.status(400).json({ error: 'A valid one-click unsubscribe request is required.' });
      return;
    }
    try {
      const prospects = new PostgresGscProspectRepository(dependencies.pool, claims.ownerUid, dependencies.emailHmacSecret);
      const evidenceReference = `one-click:${createHash('sha256').update(req.params.token, 'utf8').digest('hex')}`;
      const result = await prospects.suppressFromRecipient(claims.prospectId, evidenceReference);
      res.status(200).json({ unsubscribed: true, alreadySuppressed: result.alreadySuppressed });
    } catch {
      res.status(503).json({ error: 'Unsubscribe could not be recorded. Please retry.' });
    }
  });

  router.post('/public/checkout/preview', async (req, res) => {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    if (!dependencies.configuredOwnerUid || !token) {
      res.status(400).json({ error: 'A buyer checkout token is required.' });
      return;
    }
    try {
      const preview = await new PostgresGscBuyerCheckoutTokenStore(dependencies.pool).preview({
        token, expectedOwnerUid: dependencies.configuredOwnerUid,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
      res.status(200).json({
        offer: { title: preview.title, amountMinorUnits: preview.amountMinorUnits, currency: preview.currency,
          termsVersion: preview.termsVersion, termsText: preview.termsText },
        expiresAt: preview.expiresAt,
      });
    } catch {
      res.status(404).json({ error: 'Buyer checkout preview is unavailable or expired.' });
    }
  });

  router.post('/public/checkout', async (req, res) => {
    const customerEmail = typeof req.body?.customerEmail === 'string' ? req.body.customerEmail.trim().toLowerCase() : '';
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const acceptedTermsVersion = typeof req.body?.acceptedTermsVersion === 'string' ? req.body.acceptedTermsVersion.trim() : '';
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) || customerEmail.length > 254 ||
        !acceptedTermsVersion || acceptedTermsVersion.length > 80) {
      res.status(400).json({ error: 'A valid customer email and accepted offer terms version are required.' });
      return;
    }
    if (Buffer.byteLength(dependencies.emailHmacSecret, 'utf8') < 32) {
      res.status(503).json({ error: 'Secure customer identity matching is not configured.' });
      return;
    }
    if (!dependencies.initializeBuyerCheckout || !(await dependencies.buyerCheckoutEnabled?.())) {
      res.status(503).json({ error: 'Buyer checkout is disabled until the owner-approved payment provider configuration is ready.' });
      return;
    }
    if (!dependencies.configuredOwnerUid) {
      res.status(503).json({ error: 'Configured Jerry owner identity is unavailable.' });
      return;
    }
    const emailHmac = createHmac('sha256', dependencies.emailHmacSecret).update(customerEmail, 'utf8').digest('hex');
    const emailSha256 = createHash('sha256').update(customerEmail, 'utf8').digest('hex');
    const store = new PostgresGscBuyerCheckoutTokenStore(dependencies.pool);
    let claim: GscBuyerCheckoutClaim;
    try {
      claim = await store.claim({
        token,
        expectedOwnerUid: dependencies.configuredOwnerUid,
        customerEmailHmac: emailHmac,
        customerEmailSha256: emailSha256,
        acceptedTermsVersion,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const expectedRejection = /invalid|revoked|expired|identity|approved|terms|country|allowlist|owner|reconciliation|initializing|checkout link/i.test(message);
      res.status(expectedRejection ? 409 : 503).json({
        error: message.slice(0, 240) || 'Buyer checkout link could not be validated.',
      });
      return;
    }
    try {
      const result = await dependencies.initializeBuyerCheckout({ claim, customerEmail });
      if (claim.kind === 'initialize') await store.markCheckoutReady({
        tokenDigest: claim.tokenDigest,
        paymentOrderId: result.paymentOrderId,
      });
      else if (claim.paymentOrderId !== result.paymentOrderId) {
        throw new Error('Existing checkout payment order did not match the buyer token.');
      }
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
      res.status(claim.kind === 'existing' ? 200 : 201).json({
        checkoutUrl: result.checkoutUrl,
        paymentOrderId: result.paymentOrderId,
        status: 'checkout_pending',
        reused: claim.kind === 'existing',
      });
    } catch {
      if (claim.kind === 'initialize') {
        await store.markNeedsReview({
          tokenDigest: claim.tokenDigest,
          reason: 'Buyer checkout initialization did not return a confirmed provider session.',
        }).catch(() => undefined);
      }
      res.status(503).json({ error: 'Buyer checkout could not be confirmed. The existing payment intent must be reconciled before retry.' });
    }
  });

  router.use(dependencies.requireAuth);

  function ownerAllowed(req: AuthRequest, res: express.Response): boolean {
    if (!dependencies.configuredOwnerUid || req.user?.uid !== dependencies.configuredOwnerUid) {
      res.status(403).json({ error: 'Only the configured Jerry owner may manage Global Sales records.' });
      return false;
    }
    return true;
  }

  function repositories(ownerUid: string) {
    if (!dependencies.emailHmacSecret || Buffer.byteLength(dependencies.emailHmacSecret, 'utf8') < 32) {
      throw new Error('Global Sales email HMAC secret is not configured.');
    }
    return {
      prospects: new PostgresGscProspectRepository(dependencies.pool, ownerUid, dependencies.emailHmacSecret),
      orders: new PostgresGscCommerceOrderRepository(dependencies.pool, ownerUid, dependencies.emailHmacSecret),
    };
  }

  async function loadOrder(ownerUid: string, orderId: string) {
    const result = await dependencies.pool.query<{
      id: string; status: string; amountMinorUnits: string; currency: 'USD' | 'NGN';
      termsVersion: string; createdAt: string;
    }>(
      `SELECT order_id AS id,status,amount_minor_units::text AS "amountMinorUnits",
              currency,terms_version AS "termsVersion",created_at AS "createdAt"
         FROM jerry_gsc_commerce_orders
        WHERE owner_uid=$1 AND order_id=$2 LIMIT 1`,
      [ownerUid, orderId],
    );
    return result.rows[0] ?? null;
  }

  router.post('/commerce/prospects/:prospectId/unsubscribe-token', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      if (!dependencies.unsubscribeSecret || Buffer.byteLength(dependencies.unsubscribeSecret, 'utf8') < 32) {
        res.status(503).json({ error: 'Unsubscribe signing is not configured.' });
        return;
      }
      const prospectId = req.params.prospectId;
      const found = await dependencies.pool.query<{ prospect_id: string }>(
        'SELECT prospect_id FROM jerry_gsc_prospects WHERE owner_uid=$1 AND prospect_id=$2 LIMIT 1',
        [req.user!.uid, prospectId],
      );
      if (!found.rows[0]) {
        res.status(404).json({ error: 'Prospect was not found in this owner account.' });
        return;
      }
      const token = createGscUnsubscribeToken({ ownerUid: req.user!.uid, prospectId }, dependencies.unsubscribeSecret);
      res.status(201).json({
        token,
        postPath: `/api/gsc/public/unsubscribe/${token}`,
        expiresInSeconds: 90 * 24 * 60 * 60,
        listUnsubscribePost: 'List-Unsubscribe=One-Click',
      });
    } catch {
      res.status(503).json({ error: 'Unsubscribe token could not be issued.' });
    }
  });

  function limitFromQuery(value: unknown): number {
    if (value === undefined) return 100;
    const parsed = typeof value === 'string' ? Number(value) : Number.NaN;
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) throw new Error('Limit must be between 1 and 200.');
    return parsed;
  }

  function errorResponse(res: express.Response, error: unknown, fallback: string): void {
    const message = error instanceof Error ? error.message : '';
    if (/invalid|must be|required|not found|not permitted|not available/i.test(message)) {
      res.status(400).json({ error: message.slice(0, 240) });
      return;
    }
    if (/idempotency|already|transition|cannot/i.test(message)) {
      res.status(409).json({ error: message.slice(0, 240) });
      return;
    }
    res.status(503).json({ error: fallback });
  }

  router.get('/commerce/prospects', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const { prospects } = repositories(req.user!.uid);
      const rows = await prospects.list(undefined, limitFromQuery(req.query.limit));
      res.status(200).json({ prospects: rows, outboundMessagingEnabled: false });
    } catch (error) {
      errorResponse(res, error, 'Global Sales prospects are unavailable.');
    }
  });

  router.post('/commerce/prospects', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const { prospects } = repositories(req.user!.uid);
      const prospect = await prospects.create(req.body ?? {});
      res.status(201).json({ prospect, contactAttempted: false, spendAuthorized: false });
    } catch (error) {
      errorResponse(res, error, 'Global Sales prospect could not be saved.');
    }
  });

  router.post('/commerce/prospects/:prospectId/stage', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const stage = req.body?.stage;
      if (typeof stage !== 'string') {
        res.status(400).json({ error: 'A prospect stage is required.' });
        return;
      }
      const { prospects } = repositories(req.user!.uid);
      const prospect = await prospects.advanceStage(req.params.prospectId, stage as import('../db/gscProspectRepository.ts').GscProspectStage, req.body?.evidenceReference);
      res.status(200).json({ prospect, contactAttempted: false });
    } catch (error) {
      errorResponse(res, error, 'Global Sales prospect stage could not be updated.');
    }
  });

  router.post('/commerce/prospects/:prospectId/suppress', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const evidenceReference = req.body?.evidenceReference;
      if (typeof evidenceReference !== 'string' || !evidenceReference.trim()) {
        res.status(400).json({ error: 'Suppression evidence is required.' });
        return;
      }
      const { prospects } = repositories(req.user!.uid);
      const prospect = await prospects.suppress(req.params.prospectId, evidenceReference);
      res.status(200).json({ prospect, outboundContactBlocked: true });
    } catch (error) {
      errorResponse(res, error, 'Global Sales prospect suppression could not be recorded.');
    }
  });

  router.get('/commerce/customers', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const { orders } = repositories(req.user!.uid);
      const customers = await orders.listCustomers(limitFromQuery(req.query.limit));
      res.status(200).json({ customers });
    } catch (error) {
      errorResponse(res, error, 'Global Sales customers are unavailable.');
    }
  });

  router.post('/commerce/customers', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const { orders } = repositories(req.user!.uid);
      const customer = await orders.createCustomer(req.body ?? {});
      res.status(201).json({ customer });
    } catch (error) {
      errorResponse(res, error, 'Global Sales customer could not be saved.');
    }
  });

  router.get('/commerce/orders', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const { orders } = repositories(req.user!.uid);
      const rows = await orders.listOrders(limitFromQuery(req.query.limit));
      res.status(200).json({ orders: rows });
    } catch (error) {
      errorResponse(res, error, 'Global Sales orders are unavailable.');
    }
  });

  router.post('/commerce/orders', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const idempotencyKey = req.header('Idempotency-Key')?.trim();
      if (!idempotencyKey) {
        res.status(400).json({ error: 'An Idempotency-Key header is required.' });
        return;
      }
      const { orders } = repositories(req.user!.uid);
      const order = await orders.createDraftOrder({
        customerId: req.body?.customerId,
        offerId: req.body?.offerId,
        idempotencyKey,
      });
      res.status(201).json({ order, paymentRequested: false, checkoutEnabled: false });
    } catch (error) {
      errorResponse(res, error, 'Global Sales order could not be saved.');
    }
  });

  router.post('/commerce/orders/:orderId/approve-proposal', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const { orders } = repositories(req.user!.uid);
      await orders.approveProposal(req.params.orderId, req.user!.uid);
      const order = await loadOrder(req.user!.uid, req.params.orderId);
      if (!order) throw new Error('Order was not found after proposal approval.');
      res.status(200).json({ order, customerContacted: false, paymentRequested: false, checkoutEnabled: false });
    } catch (error) {
      errorResponse(res, error, 'Global Sales proposal could not be approved.');
    }
  });

  router.post('/commerce/orders/:orderId/buyer-checkout-token', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    if (!dependencies.initializeBuyerCheckout || !(await dependencies.buyerCheckoutEnabled?.())) {
      res.status(503).json({ error: 'Buyer checkout is not configured or the shared emergency stop is active.' });
      return;
    }
    try {
      const issued = await new PostgresGscBuyerCheckoutTokenStore(dependencies.pool).issue({
        ownerUid: req.user!.uid,
        orderId: req.params.orderId,
        actorUid: req.user!.uid,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
      res.status(201).json({
        token: issued.token,
        checkoutPagePath: `/checkout#token=${issued.token}`,
        expiresAt: issued.expiresAt,
        customerContacted: false,
      });
    } catch (error) {
      errorResponse(res, error, 'Buyer checkout link could not be issued.');
    }
  });

  router.post('/commerce/orders/:orderId/cancel', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const reason = req.body?.reason;
      if (typeof reason !== 'string' || !reason.trim()) {
        res.status(400).json({ error: 'A cancellation reason is required.' });
        return;
      }
      const { orders } = repositories(req.user!.uid);
      await orders.cancelDraftOrder(req.params.orderId, req.user!.uid, reason);
      const order = await loadOrder(req.user!.uid, req.params.orderId);
      if (!order) throw new Error('Order was not found after cancellation.');
      res.status(200).json({ order, paymentActionTaken: false, refundIssued: false });
    } catch (error) {
      errorResponse(res, error, 'Global Sales order could not be cancelled.');
    }
  });

  router.post('/commerce/orders/:orderId/fulfillment/start', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const { orders } = repositories(req.user!.uid);
      await orders.startFulfillment(req.params.orderId, req.user!.uid);
      const order = await loadOrder(req.user!.uid, req.params.orderId);
      if (!order) throw new Error('Order was not found after fulfillment start.');
      res.status(200).json({ order, customerNotified: false });
    } catch (error) {
      errorResponse(res, error, 'Global Sales fulfillment could not be started.');
    }
  });

  router.post('/commerce/orders/:orderId/fulfillment/deliver', async (req: AuthRequest, res) => {
    if (!ownerAllowed(req, res)) return;
    try {
      const reference = req.body?.deliverableReference;
      if (typeof reference !== 'string' || !reference.trim()) {
        res.status(400).json({ error: 'A persisted deliverable reference is required.' });
        return;
      }
      const { orders } = repositories(req.user!.uid);
      await orders.markDelivered(req.params.orderId, req.user!.uid, reference);
      const order = await loadOrder(req.user!.uid, req.params.orderId);
      if (!order) throw new Error('Order was not found after delivery recording.');
      res.status(200).json({ order, customerNotified: false, customerAcceptanceRecorded: false });
    } catch (error) {
      errorResponse(res, error, 'Global Sales delivery could not be recorded.');
    }
  });

  return router;
}

