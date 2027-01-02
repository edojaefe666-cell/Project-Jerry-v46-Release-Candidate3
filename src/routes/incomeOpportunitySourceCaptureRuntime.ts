import { appendIncomeOpportunitySourceCapture, listIncomeOpportunities } from '../db/incomeOpportunityStore.ts';
import { captureIncomeOpportunityOfficialSource } from '../lib/incomeOpportunityOfficialSourceVerification.ts';
import { pinnedHttpsSourceTransport } from '../lib/primarySourceFetch.ts';
import { requireAuth } from '../middleware/auth.ts';
import { createIncomeOpportunitySourceCaptureRouter } from './incomeOpportunitySourceCaptureRoutes.ts';

const approvedDomains = (process.env.JERRY_OFFICIAL_OPPORTUNITY_DOMAINS ?? '')
  .split(',')
  .map(domain => domain.trim())
  .filter(Boolean);

/** Owner-only capture runtime; domains must be explicitly configured by the operator. */
export const incomeOpportunitySourceCaptureRouter = createIncomeOpportunitySourceCaptureRouter({
  requireAuth,
  configuredOwnerUid: process.env.JERRY_OWNER_UID?.trim() || undefined,
  approvedDomains,
  list: listIncomeOpportunities,
  capture: input => captureIncomeOpportunityOfficialSource({
    ...input,
    transport: pinnedHttpsSourceTransport,
  }),
  persist: appendIncomeOpportunitySourceCapture,
});
