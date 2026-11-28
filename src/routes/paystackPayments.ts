import { Router } from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  createPaystackPaymentOrder,
  getPaystackPaymentOrder,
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
