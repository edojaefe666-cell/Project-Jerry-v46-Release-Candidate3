import express, { type RequestHandler } from 'express';
import type { AuthRequest } from '../middleware/authCore.ts';
import {
  listIncomeOpportunities,
  recordIncomeOpportunityOwnerReview,
  type IncomeOpportunityOwnerDecision,
} from '../db/incomeOpportunityStore.ts';

export interface IncomeOpportunityReviewRouterDependencies {
  requireAuth: RequestHandler;
  configuredOwnerUid?: string;
  list?: typeof listIncomeOpportunities;
  review?: typeof recordIncomeOpportunityOwnerReview;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DIGEST = /^[a-f0-9]{64}$/;

export function createIncomeOpportunityReviewRouter(dependencies: IncomeOpportunityReviewRouterDependencies) {
  const router = express.Router();
  router.use(dependencies.requireAuth);

  function ownerUid(req: AuthRequest, res: express.Response): string | null {
    const uid = req.user?.uid;
    if (!dependencies.configuredOwnerUid || !uid || uid !== dependencies.configuredOwnerUid) {
      res.status(403).json({ error: 'Only the configured Jerry owner may review income opportunities.' });
      return null;
    }
    return uid;
  }

  router.get('/income-opportunities', async (req: AuthRequest, res) => {
    const uid = ownerUid(req, res);
    if (!uid) return;
    try {
      const rows = await (dependencies.list ?? listIncomeOpportunities)(uid);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ opportunities: rows });
    } catch {
      res.status(503).json({ error: 'Income opportunities are unavailable.' });
    }
  });

  router.post('/income-opportunities/:opportunityId/reviews', async (req: AuthRequest, res) => {
    const uid = ownerUid(req, res);
    if (!uid) return;
    const opportunityId = req.params.opportunityId;
    const body = req.body ?? {};
    if (!UUID.test(opportunityId) || !UUID.test(String(body.captureId ?? '')) ||
        !DIGEST.test(String(body.sourceSha256 ?? '')) ||
        !Number.isInteger(body.candidateIndex) || body.candidateIndex < 0 ||
        !['confirmed_by_owner', 'rejected_by_owner', 'needs_more_evidence'].includes(body.decision) ||
        (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 2000))) {
      res.status(400).json({ error: 'A valid source-bound owner review decision is required.' });
      return;
    }
    try {
      const result = await (dependencies.review ?? recordIncomeOpportunityOwnerReview)({
        uid,
        opportunityId,
        captureId: body.captureId,
        sourceSha256: body.sourceSha256,
        candidateIndex: body.candidateIndex,
        decision: body.decision as IncomeOpportunityOwnerDecision,
        note: body.note,
      });
      res.status(201).json({ reviewEventId: result.reviewEventId, automatedVerification: 'not_verified' });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const stale = /stale|digest|latest|candidate|capture/i.test(message);
      res.status(stale ? 409 : 400).json({ error: message.slice(0, 240) || 'Owner review could not be recorded.' });
    }
  });

  return router;
}
