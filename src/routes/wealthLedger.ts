import { Router } from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { getOwnerBusinessFinancialLedgerSummary } from '../db/paystackPaymentOrderStore.ts';
import { submitSelfDevelopmentProposal, listSelfDevelopmentProposals } from '../lib/selfDevelopmentProposal.ts';
import type { SelfDevelopmentUpgradeProposal } from '../lib/selfDevelopmentProposalTypes.ts';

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


/**
 * Prepare a proposal using the authoritative server-side ledger snapshot.
 * Client-supplied balances, reconciliation flags and budget ceilings are
 * explicitly rejected. The approval created here remains pending.
 */
wealthLedgerRouter.post('/self-development/proposals', requireAuth, async (req: AuthRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const allowed = new Set([
    'id','title','capabilityGap','proposedChange','vendor','recipient','purpose',
    'amountUsd','recurringCostUsd','durationMonths','expectedBenefit','risks',
    'alternatives','successCriteria','rollbackPlan','fundingSource',
  ]);
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !allowed.has(key)) ||
      Object.keys(body).length !== allowed.size ||
      body.fundingSource !== 'verified_business_surplus') {
    res.status(400).json({ error: 'A complete self-development proposal is required; client-supplied financial snapshots are not accepted.' });
    return;
  }
  try {
    const summary = await getOwnerBusinessFinancialLedgerSummary(req.user!.uid);
    if (!summary.totals.reconciled) {
      res.status(503).json({ error: 'The financial ledger cannot currently support a proposal.' });
      return;
    }
    const proposal = body as unknown as SelfDevelopmentUpgradeProposal;
    const result = await submitSelfDevelopmentProposal({
      ownerUid: req.user!.uid,
      proposal,
      fundSnapshot: {
        reconciled: summary.totals.reconciled,
        settledBusinessReceiptsUsd: summary.totals.verifiedSettledReceiptsUsd,
        refundsAndChargebacksUsd: summary.totals.refundsAndChargebacksUsd,
        providerAndBankFeesUsd: summary.totals.providerAndBankFeesUsd,
        operatingExpensesUsd: summary.totals.operatingExpensesUsd,
        taxObligationsUsd: summary.totals.taxObligationsUsd,
        protectedWorkingCapitalAndReservesUsd: summary.totals.protectedReservesUsd,
        existingCommitmentsUsd: summary.totals.existingCommitmentsUsd,
      },
    });
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({
      proposal: result.proposal,
      fundCeilingUsd: result.fundCeilingUsd,
      approval: result.approval,
      executionAuthorized: false,
      message: 'Proposal recorded for owner review. No payment or purchase was made.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/exceeds the reconciled|proposal with this owner-scoped ID|invalid|requires/i.test(message)) {
      res.status(400).json({ error: message });
      return;
    }
    res.status(503).json({ error: 'The proposal could not be safely recorded.' });
  }
});

wealthLedgerRouter.get('/self-development/proposals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const proposals = await listSelfDevelopmentProposals(req.user!.uid);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ proposals, executionAuthorized: false });
  } catch {
    res.status(503).json({ error: 'Self-development proposals are temporarily unavailable.' });
  }
});
