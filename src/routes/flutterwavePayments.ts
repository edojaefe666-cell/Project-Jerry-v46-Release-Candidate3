import { Router } from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  parseFlutterwaveIntentInput,
  matchesFlutterwaveIntent,
} from '../lib/flutterwavePaymentIntent.ts';
import {
  parseFlutterwaveSuccessfulCharge,
  verifyFlutterwaveTransaction,
} from '../lib/flutterwaveChargeVerification.ts';
import { verifyFlutterwaveWebhookSignature } from '../lib/flutterwaveRefundVerification.ts';
import {
  createFlutterwavePaymentIntent,
  getFlutterwavePaymentIntentForOwner,
  getFlutterwavePaymentIntentByReference,
  recordFlutterwaveWebhookReceipt,
  finishFlutterwaveWebhookReceipt,
  recordVerifiedFlutterwaveSettlement,
} from '../db/flutterwavePaymentIntentStore.ts';

type RawBodyRequest = AuthRequest & { rawBody?: Buffer };
export const flutterwavePaymentsRouter = Router();

flutterwavePaymentsRouter.post('/intents', requireAuth, async (req: AuthRequest, res) => {
  const input = parseFlutterwaveIntentInput(req.body);
  if (!input) {
    res.status(400).json({ error: 'A positive minor-unit amount, USD or NGN currency, and valid purpose are required.' });
    return;
  }
  try {
    const intent = await createFlutterwavePaymentIntent({
      ownerUid: req.user!.uid,
      amountMinor: input.amountMinor,
      currency: input.currency,
      purpose: input.purpose,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.status(201).json({ intent });
  } catch {
    res.status(503).json({ error: 'A payment intent could not be created safely.' });
  }
});

flutterwavePaymentsRouter.get('/intents/:intentId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const intent = await getFlutterwavePaymentIntentForOwner(req.user!.uid, req.params.intentId);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    if (!intent) {
      res.status(404).json({ error: 'Payment intent was not found.' });
      return;
    }
    res.json({ intent });
  } catch {
    res.status(503).json({ error: 'Payment intent lookup is temporarily unavailable.' });
  }
});

/**
 * V3 webhook only. The raw body is authenticated with the configured verif-hash,
 * then the transaction is independently re-fetched before any settlement write.
 */
flutterwavePaymentsRouter.post('/webhook', async (req, res) => {
  const rawBody = (req as RawBodyRequest).rawBody;
  const secretHash = process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH;
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0 || rawBody.length > 1024 * 1024 || !secretHash) {
    res.status(503).json({ error: 'Flutterwave V3 webhook verification is not configured.' });
    return;
  }
  if (!verifyFlutterwaveWebhookSignature(rawBody, req.header('verif-hash'), secretHash, 'v3-verif-hash')) {
    res.status(401).json({ error: 'Invalid Flutterwave webhook signature.' });
    return;
  }
  const event = parseFlutterwaveSuccessfulCharge(rawBody);
  if (!event) {
    res.sendStatus(200);
    return;
  }
  const secretKey = process.env.FLUTTERWAVE_SECRET_KEY;
  if (!secretKey) {
    res.status(503).json({ error: 'Flutterwave transaction verification is not configured.' });
    return;
  }

  let inbox: { inboxId: string; duplicate: boolean };
  try {
    inbox = await recordFlutterwaveWebhookReceipt({
      eventKey: 'charge.completed:' + String(event.transactionId),
      rawBody,
    });
    if (inbox.duplicate) {
      res.sendStatus(200);
      return;
    }
    const intent = await getFlutterwavePaymentIntentByReference(event.transactionReference);
    if (!intent) {
      await finishFlutterwaveWebhookReceipt({
        inboxId: inbox.inboxId, status: 'rejected', rejectionCode: 'unknown_intent',
      });
      res.sendStatus(200);
      return;
    }
    const eventFacts = {
      transactionReference: event.transactionReference,
      amountMinor: (() => {
        const [whole, fraction = ''] = event.amount.split('.');
        return (BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2))).toString();
      })(),
      currency: event.currency,
      status: 'successful' as const,
      paidAt: null,
    };
    const intentFacts = {
      txRef: intent.txRef, amountMinor: intent.amountMinor, currency: intent.currency,
      purpose: intent.purpose, status: intent.status, createdAt: intent.createdAt,
      expiresAt: intent.expiresAt,
    };
    if (eventFacts.amountMinor !== intent.amountMinor || eventFacts.currency !== intent.currency ||
        !['created', 'pending'].includes(intent.status) ||
        Date.parse(intent.expiresAt) <= Date.now()) {
      await finishFlutterwaveWebhookReceipt({
        inboxId: inbox.inboxId, status: 'rejected', rejectionCode: 'intent_mismatch_or_expired',
      });
      res.sendStatus(200);
      return;
    }

    const verified = await verifyFlutterwaveTransaction({ webhook: event, secretKey });
    if (!matchesFlutterwaveIntent(intentFacts, verified)) {
      await finishFlutterwaveWebhookReceipt({
        inboxId: inbox.inboxId, status: 'rejected', rejectionCode: 'provider_verification_mismatch',
      });
      res.sendStatus(200);
      return;
    }
    await recordVerifiedFlutterwaveSettlement({
      txRef: intent.txRef,
      charge: { ...verified, transactionId: event.transactionId },
    });
    await finishFlutterwaveWebhookReceipt({ inboxId: inbox.inboxId, status: 'processed' });
    res.sendStatus(200);
  } catch {
    // Keep a non-terminal inbox row retryable; never record a receipt from an
    // unverified provider response or expose provider payloads to the caller.
    res.status(503).json({ error: 'Flutterwave receipt verification is temporarily unavailable.' });
  }
});
