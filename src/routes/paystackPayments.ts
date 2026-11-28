import { Router } from 'express';
import { initializePaystackTransaction } from '../lib/paystackPaymentInitialization.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  createPaystackPaymentOrder,
  getPaystackPaymentOrder,
  preparePaystackPaymentOrderInitialization,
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
    const checkout = await initializePaystackTransaction({
      amountKobo: prepared.order.amountMinor,
      email: prepared.email,
      reference: prepared.order.providerReference,
      secretKey,
    });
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
