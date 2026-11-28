import { Router } from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { getOwnerBusinessFinancialLedgerSummary } from '../db/paystackPaymentOrderStore.ts';

export const wealthLedgerRouter = Router();

/** Authenticated, owner-scoped, read-only accounting projection. */
wealthLedgerRouter.get('/ledger/summary', requireAuth, async (req: AuthRequest, res) => {
  try {
    const summary = await getOwnerBusinessFinancialLedgerSummary(req.user!.uid);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.status(200).json({
      summary,
      financialExecutionAuthorized: false,
      note: 'Accounting visibility is not spending or transaction authority.',
    });
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).json({ error: 'The authoritative financial ledger is unavailable or cannot be reconciled.' });
  }
});
