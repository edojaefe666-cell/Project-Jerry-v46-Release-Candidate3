import express, { type RequestHandler } from 'express';
import type { AuthRequest } from '../middleware/authCore.ts';
import { listIncomeOpportunities, appendIncomeOpportunitySourceCapture } from '../db/incomeOpportunityStore.ts';
import { captureIncomeOpportunityOfficialSource } from '../lib/incomeOpportunityOfficialSourceVerification.ts';

export interface IncomeOpportunitySourceCaptureRouterDependencies {
  requireAuth: RequestHandler;
  configuredOwnerUid?: string;
  approvedDomains: string[];
  list?: typeof listIncomeOpportunities;
  capture?: typeof captureIncomeOpportunityOfficialSource;
  persist?: typeof appendIncomeOpportunitySourceCapture;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createIncomeOpportunitySourceCaptureRouter(dependencies: IncomeOpportunitySourceCaptureRouterDependencies) {
  const router = express.Router();
  router.use(dependencies.requireAuth);

  router.post('/income-opportunities/:opportunityId/source-captures', async (req: AuthRequest, res) => {
    const uid = req.user?.uid;
    if (!dependencies.configuredOwnerUid || !uid || uid !== dependencies.configuredOwnerUid) {
      res.status(403).json({ error: 'Only the configured Jerry owner may capture official opportunity sources.' });
      return;
    }
    const opportunityId = req.params.opportunityId;
    if (!UUID.test(opportunityId)) {
      res.status(400).json({ error: 'A valid income opportunity ID is required.' });
      return;
    }
    if (!dependencies.approvedDomains.length) {
      res.status(503).json({ error: 'Owner-approved official opportunity domains are not configured.' });
      return;
    }
    try {
      const opportunities = await (dependencies.list ?? listIncomeOpportunities)(uid);
      const opportunity = opportunities.find(row => row.opportunity_id === opportunityId);
      if (!opportunity) {
        res.status(404).json({ error: 'Income opportunity was not found for this owner.' });
        return;
      }
      const sourceUrl = opportunity.source_url;
      const operatorName = opportunity.operator_name;
      const listingTitle = opportunity.listing_title;
      if (typeof sourceUrl !== 'string' || typeof operatorName !== 'string' || typeof listingTitle !== 'string') {
        res.status(409).json({ error: 'Stored opportunity source details are incomplete; no capture was attempted.' });
        return;
      }
      const capture = await (dependencies.capture ?? captureIncomeOpportunityOfficialSource)({
        url: sourceUrl,
        operatorName,
        listingTitle,
        approvedDomains: dependencies.approvedDomains,
      });
      const stored = await (dependencies.persist ?? appendIncomeOpportunitySourceCapture)({
        uid, opportunityId, capture,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({
        captureId: stored.captureId,
        inserted: stored.inserted,
        status: capture.status,
        contentSha256: capture.contentSha256,
        fetchedAt: capture.fetchedAt,
        sourceTrust: 'unknown',
        claimVerification: 'not_performed',
        claims: capture.claims,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const unavailable = /database|pool|connection|timeout|unavailable/i.test(message);
      res.status(unavailable ? 503 : 422).json({
        error: message.slice(0, 240) || 'Official opportunity source capture failed.',
      });
    }
  });

  return router;
}
