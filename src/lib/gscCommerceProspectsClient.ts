import { apiJson } from './apiClient';

export type GscProspectStage = 'researched' | 'qualified' | 'engaged' | 'opportunity' | 'disqualified';
export type GscProspectPermission = 'unknown' | 'opted_in' | 'opted_out' | 'public_business_contact';
export type GscProspectSource = 'public_web' | 'inbound' | 'referral' | 'interview' | 'partner' | 'community';

export interface GscCommerceProspect {
  id: string;
  sourceType: GscProspectSource;
  sourceReference: string;
  sourceObservedAt: string;
  evidenceSummary: string;
  confidenceScore: number;
  countryCode: string;
  customerSegment: string;
  buyerProblem: string;
  stage: GscProspectStage;
  contactPermissionStatus: GscProspectPermission;
  suppressed: boolean;
  nextAction: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateGscProspectInput {
  sourceType: GscProspectSource;
  sourceReference: string;
  sourceObservedAt: string;
  evidenceSummary: string;
  confidenceScore: number;
  countryCode: string;
  customerSegment: string;
  buyerProblem: string;
  contactEmail?: string;
  contactPermissionStatus?: GscProspectPermission;
  contactPermissionEvidenceRef?: string;
  contactPermissionRecordedAt?: string;
  nextAction?: string;
}

export const listGscCommerceProspects = (limit = 100) =>
  apiJson<{ prospects: GscCommerceProspect[]; outboundMessagingEnabled: false }>(
    `/api/gsc/commerce/prospects?limit=${limit}`,
  );

export const createGscCommerceProspect = (input: CreateGscProspectInput) =>
  apiJson<{ prospect: GscCommerceProspect; contactAttempted: false; spendAuthorized: false }>(
    '/api/gsc/commerce/prospects',
    { method: 'POST', body: JSON.stringify(input) },
  );

export const advanceGscCommerceProspect = (id: string, stage: GscProspectStage, evidenceReference?: string) =>
  apiJson<{ prospect: GscCommerceProspect; contactAttempted: false }>(
    `/api/gsc/commerce/prospects/${encodeURIComponent(id)}/stage`,
    { method: 'POST', body: JSON.stringify({ stage, evidenceReference }) },
  );

export const suppressGscCommerceProspect = (id: string, evidenceReference: string) =>
  apiJson<{ prospect: GscCommerceProspect; outboundContactBlocked: true }>(
    `/api/gsc/commerce/prospects/${encodeURIComponent(id)}/suppress`,
    { method: 'POST', body: JSON.stringify({ evidenceReference }) },
  );


export interface QueueGscProspectRefreshInput {
  prospectId: string;
  approvalId: string;
  url: string;
  maxAttempts?: number;
}

/** Queue an exact-URL owner-approved research refresh; this does not start the worker. */
export const queueGscProspectResearchRefresh = (
  input: QueueGscProspectRefreshInput,
  idempotencyKey: string,
) => apiJson<{
  job: { jobId: string; status: string; created: boolean };
  queued: true;
  executionStarted: false;
  outreachAuthorized: false;
  spendingAuthorized: false;
}>(
  '/api/gsc/seo/prospect-refresh-jobs',
  { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: JSON.stringify(input) },
);
