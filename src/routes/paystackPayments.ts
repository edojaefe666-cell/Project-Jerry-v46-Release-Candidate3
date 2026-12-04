import { Router } from 'express';
import { initializePaystackTransaction } from '../lib/paystackPaymentInitialization.ts';
import { parsePaystackProcessedRefund, parsePaystackSuccessfulCharge, verifyPaystackRefund, verifyPaystackSigningSecret, verifyPaystackTransaction } from '../lib/paystackWebhook.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { withSharedExecutionLease } from '../db/executionControl.ts';
import { listPaystackRefundsForOwnerReview, linkPaystackRefundAfterOwnerReview } from '../db/paystackRefundReview.ts';
import {
  createPaystackPaymentOrder,
  getPaystackPaymentOrder,
  preparePaystackPaymentOrderInitialization,
  getPaystackOrderByProviderReference,
  recordPaystackWebhookReceipt,
  recordVerifiedPaystackSettlement,
  recordVerifiedPaystackRefund,
  finishPaystackWebhookReceipt,
} from '../db/paystackPaymentOrderStore.ts';


export const paystackPaymentsRouter = Router();

// Creates an owner-scoped NGN payment intent only. No provider charge is
// initiated here, and the owner identity is always taken from Firebase auth.
paystackPaymentsRouter.post('/orders', requireAuth, async (req: AuthRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => key !== 'amountMinor' && key !== 'purpose') ||
      !Number.isSafeInteger(body.amountMinor) || (body.amountMinor as number) <= 0 ||
      typeof body.purpose !== 'string' || body.purpose.trim().length < 5 ||
      body.purpose.trim().length > 1000) {
    res.status(400).json({ error: 'A positive NGN amount in kobo and a valid purpose are required.' });
    return;
  }
  try {
    const order = await createPaystackPaymentOrder({
      ownerUid: req.user!.uid,
      amountMinor: body.amountMinor as number,
      currency: 'NGN',
      purpose: body.purpose,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.status(201).json({ order });
  } catch {
    res.status(503).json({ error: 'A payment order could not be created safely.' });
  }
});

paystackPaymentsRouter.get('/refunds/review', requireAuth, async (req: AuthRequest, res) => {
  if (!req.user?.email) {
    res.status(403).json({ error: 'A verified owner email is required for refund review.' });
    return;
  }
  try {
    const items = await listPaystackRefundsForOwnerReview({
      uid: req.user!.uid,
      email: req.user!.email,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.json({ items });
  } catch {
    res.status(503).json({ error: 'Refund review queue is temporarily unavailable.' });
  }
});

paystackPaymentsRouter.post('/refunds/:refundEventId/link', requireAuth, async (req: AuthRequest, res) => {
  if (!req.user?.email) {
    res.status(403).json({ error: 'A verified owner email is required for refund review.' });
    return;
  }
  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => key !== 'confirm') || body.confirm !== 'LINK_VERIFIED_REFUND') {
    res.status(400).json({ error: 'Explicit owner confirmation is required to link this refund.' });
    return;
  }
  try {
    const result = await linkPaystackRefundAfterOwnerReview({
      uid: req.user!.uid,
      email: req.user!.email,
      refundEventId: req.params.refundEventId,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.json({ linked: true, result });
  } catch {
    res.status(409).json({ error: 'Refund could not be linked; retain it for manual reconciliation.' });
  }
});

paystackPaymentsRouter.get('/orders/:orderId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const order = await getPaystackPaymentOrder(req.user!.uid, req.params.orderId);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    if (!order) {
      res.status(404).json({ error: 'Payment order was not found.' });
      return;
    }
    res.json({ order });
  } catch {
    res.status(503).json({ error: 'Payment order lookup is temporarily unavailable.' });
  }
});

paystackPaymentsRouter.post('/orders/:orderId/initialize', requireAuth, async (req: AuthRequest, res) => {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey || !secretKey.trim()) {
    res.status(503).json({ error: 'Paystack payments are not configured.' });
    return;
  }
  try {
    const prepared = await preparePaystackPaymentOrderInitialization(
      req.user!.uid,
      req.params.orderId,
    );
    // The shared row lease serializes this external provider request with STOP.
    // If STOP is already engaged, admission fails before Paystack is contacted.
    const checkout = await withSharedExecutionLease(() => initializePaystackTransaction({
      amountKobo: prepared.order.amountMinor,
      email: prepared.email,
      reference: prepared.order.providerReference,
      secretKey,
    }));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.status(200).json({
      orderId: prepared.order.id,
      reference: checkout.reference,
      authorizationUrl: checkout.authorizationUrl,
    });
  } catch {
    res.status(409).json({ error: 'The payment order could not be initialized safely.' });
  }
});

/**
 * Public Paystack callback. Signature is checked against exact raw bytes;
 * the event itself is never treated as proof of payment. Paystack's verify
 * API is queried before any settlement or ledger evidence is recorded.
 */
paystackPaymentsRouter.post('/webhook', async (req, res) => {
  const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody;
  const configured = process.env.PAYSTACK_WEBHOOK_SIGNING_SECRETS_JSON;
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0 || rawBody.length > 1024 * 1024 ||
      !configured) {
    res.status(503).json({ error: 'Paystack webhook verification is not configured.' });
    return;
  }
  let secrets: Array<{ secret: string }>;
  try {
    const parsed = JSON.parse(configured);
    if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 4 ||
        parsed.some((item) => typeof item !== 'string')) throw new Error('Invalid secret configuration.');
    secrets = parsed.map((secret) => ({ secret }));
  } catch {
    res.status(503).json({ error: 'Paystack webhook verification is not configured.' });
    return;
  }
  const keyId = verifyPaystackSigningSecret(
    rawBody,
    req.header('paystack-signature'),
    secrets,
  );
  if (!keyId) {
    res.status(401).json({ error: 'Invalid Paystack webhook signature.' });
    return;
  }
  const refund = parsePaystackProcessedRefund(rawBody);
  if (refund) {
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) {
      res.status(503).json({ error: 'Paystack refund verification is not configured.' });
      return;
    }
    try {
      const inbox = await recordPaystackWebhookReceipt({
        eventKey: `refund.processed:${refund.refundReference}`,
        rawBody,
      });
      if (inbox.duplicate) {
        res.sendStatus(200);
        return;
      }
      const verified = await verifyPaystackRefund({
        refundReference: refund.refundReference,
        transactionReference: refund.transactionReference,
        amountMinor: refund.amountMinor,
        currency: refund.currency,
        secretKey,
      });
      const recorded = await recordVerifiedPaystackRefund({ refund: verified, signatureKeyId: keyId });
      if (recorded.linkRequiresOwnerReview) {
        await finishPaystackWebhookReceipt({
          inboxId: inbox.inboxId,
          status: 'rejected',
          rejectionCode: 'refund_link_requires_owner_review',
        });
      } else {
        await finishPaystackWebhookReceipt({ inboxId: inbox.inboxId, status: 'processed' });
      }
      res.sendStatus(200);
    } catch {
      // Leave the inbox event retryable. No ledger fact is written unless the
      // provider API and the owner-scoped original receipt both verify.
      res.status(503).json({ error: 'Paystack refund verification is temporarily unavailable.' });
    }
    return;
  }
  const charge = parsePaystackSuccessfulCharge(rawBody);
  if (!charge) {
    // Authenticated but unsupported/malformed events are acknowledged without
    // ever changing payment or revenue records.
    res.sendStatus(200);
    return;
  }
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    res.status(503).json({ error: 'Paystack provider verification is not configured.' });
    return;
  }
  let inbox: { inboxId: string; duplicate: boolean };
  try {
    inbox = await recordPaystackWebhookReceipt({
      eventKey: `charge.success:${charge.reference}`,
      rawBody,
    });
    if (inbox.duplicate) {
      res.sendStatus(200);
      return;
    }

    const order = await getPaystackOrderByProviderReference(charge!.reference);
    if (!order) {
      await finishPaystackWebhookReceipt({
        inboxId: inbox.inboxId,
        status: 'rejected',
        rejectionCode: 'unknown_order',
      });
      res.sendStatus(200);
      return;
    }
    if (charge!.amountKobo !== order.amountMinor || charge!.currency !== order.currency) {
      await finishPaystackWebhookReceipt({
        inboxId: inbox.inboxId,
        status: 'rejected',
        rejectionCode: 'event_order_mismatch',
      });
      res.sendStatus(200);
      return;
    }
    const verified = await verifyPaystackTransaction({
      reference: order.providerReference,
      expectedAmountKobo: order.amountMinor,
      secretKey,
    });
    if (verified.providerTransactionId <= 0 ||
        verified.paidAt !== charge.paidAt) {
      throw new Error('Webhook event and provider verification do not agree.');
    }
    await recordVerifiedPaystackSettlement({
      providerReference: verified.reference,
      transactionId: verified.providerTransactionId,
      amountMinor: verified.amountKobo,
      currency: verified.currency,
      paidAt: verified.paidAt,
      evidenceReference: `paystack:transaction:${verified.providerTransactionId}`,
      verifiedPayload: {
        reference: verified.reference,
        transactionId: verified.providerTransactionId,
        amount: verified.amountKobo,
        currency: verified.currency,
        paidAt: verified.paidAt,
        signatureKeyId: keyId,
      },
    });
    await finishPaystackWebhookReceipt({ inboxId: inbox.inboxId, status: 'processed' });
    res.sendStatus(200);
  } catch {
    // Keep inbox status as received so Paystack's retry can safely resume.
    res.status(503).json({ error: 'Paystack settlement verification is temporarily unavailable.' });
  }
});
