import { requireAuth } from '../middleware/auth.ts';
import { createIncomeOpportunityReviewRouter } from './incomeOpportunityReviewRoutes.ts';

/** Production adapter for the authenticated owner-only income opportunity review API. */
export const incomeOpportunityReviewRouter = createIncomeOpportunityReviewRouter({
  requireAuth,
  configuredOwnerUid: process.env.JERRY_OWNER_UID?.trim() || undefined,
});
