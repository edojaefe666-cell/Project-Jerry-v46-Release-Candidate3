import { createPool } from '../db/index.ts';
import { requireAuth } from '../middleware/auth.ts';
import { createGscCompetitorRouter } from './gscCompetitors.ts';

/**
 * Production adapter for Jerry's existing singleton PostgreSQL pool and Firebase auth.
 * Mount this router at /api/gsc from the Express server entrypoint.
 */
export const gscCompetitorRouter = createGscCompetitorRouter({
  pool: createPool(),
  requireAuth,
  // Explicit single-owner Firebase UID; absent configuration disables approval management.
  configuredOwnerUid: process.env.JERRY_OWNER_UID
});
