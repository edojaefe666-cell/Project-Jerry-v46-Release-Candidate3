import { Router, type Request, type Response, type RequestHandler } from 'express';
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

export interface GscCompetitorRouterDependencies {
  /** Reuse the application's PostgreSQL pool; do not create a second pool per request. */
  pool: GscPostgresPool;
  /** Supply the application's Firebase requireAuth middleware. */
  requireAuth: RequestHandler;
  now?: () => number;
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
  router.use(dependencies.requireAuth);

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

  return router;
}
