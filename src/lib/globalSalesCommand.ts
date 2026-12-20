export type GscSalesModel = 'direct_digital' | 'affiliate' | 'reseller' | 'dropshipping';
export type GscOfferType = 'digital_product' | 'software' | 'productized_service';
export type GscBrand = 'personal' | 'company';
export type GscApprovalStatus = 'draft' | 'pending_owner_approval' | 'approved' | 'rejected' | 'paused';

export interface GscBusinessConfig {
  brands: readonly GscBrand[];
  offerTypes: readonly GscOfferType[];
  salesModels: readonly GscSalesModel[];
  market: 'worldwide';
  mobileFirst: true;
}

export interface GscEvidence {
  source: string;
  observedAt: string;
  confidence: number;
}

export interface GscOpportunity {
  id: string;
  title: string;
  customerProblem: string;
  market: string;
  offerType: GscOfferType;
  salesModel: GscSalesModel;
  evidence: readonly GscEvidence[];
  estimatedValueMinor?: number;
  currency?: string;
  approvalStatus: GscApprovalStatus;
  nextAction: string;
}

export interface GscExecutionScope {
  approved: boolean;
  campaignId: string;
  allowedChannels: readonly string[];
  maxSpendMinor: number;
  currency: string;
  expiresAt: string;
}

/** Initial owner-selected business configuration; it grants no execution permissions. */
export const GLOBAL_SALES_COMMAND_CONFIG: GscBusinessConfig = Object.freeze({
  brands: ['personal', 'company'] as const,
  offerTypes: ['digital_product', 'software', 'productized_service'] as const,
  salesModels: ['direct_digital', 'affiliate', 'reseller', 'dropshipping'] as const,
  market: 'worldwide',
  mobileFirst: true
});

/** Reject malformed opportunities rather than silently turning estimates into facts. */
export function validateGscOpportunity(value: GscOpportunity): void {
  if (!value || !value.id?.trim() || !value.title?.trim() ||
      !value.customerProblem?.trim() || !value.market?.trim() ||
      !value.nextAction?.trim()) throw new Error('Opportunity identity and business context are required.');
  if (!GLOBAL_SALES_COMMAND_CONFIG.offerTypes.includes(value.offerType) ||
      !GLOBAL_SALES_COMMAND_CONFIG.salesModels.includes(value.salesModel)) {
    throw new Error('Unsupported offer type or sales model.');
  }
  if (!Array.isArray(value.evidence) || value.evidence.length === 0) {
    throw new Error('At least one traceable evidence item is required.');
  }
  for (const item of value.evidence) {
    if (!item.source?.trim() || !Number.isFinite(Date.parse(item.observedAt)) ||
        !Number.isFinite(item.confidence) || item.confidence < 0 || item.confidence > 1) {
      throw new Error('Evidence source, timestamp and confidence must be valid.');
    }
  }
  if (value.estimatedValueMinor !== undefined &&
      (!Number.isSafeInteger(value.estimatedValueMinor) || value.estimatedValueMinor < 0)) {
    throw new Error('Estimated value must be a non-negative integer in minor currency units.');
  }
  if (value.currency !== undefined && !/^[A-Z]{3}$/.test(value.currency)) {
    throw new Error('Currency must be a three-letter ISO-style code.');
  }
}

/** Deterministic prioritization only; this is not a sales forecast or guarantee. */
export function scoreGscOpportunity(value: GscOpportunity, now = Date.now()): number {
  validateGscOpportunity(value);
  if (!Number.isFinite(now)) throw new Error('A valid scoring timestamp is required.');
  const newest = Math.max(...value.evidence.map(item => Date.parse(item.observedAt)));
  const ageDays = Math.max(0, (now - newest) / 86_400_000);
  const freshness = Math.max(0, 1 - ageDays / 30);
  const evidenceConfidence = value.evidence.reduce((sum, item) => sum + item.confidence, 0) / value.evidence.length;
  const approvalFactor = value.approvalStatus === 'approved' ? 1 : 0.75;
  return Math.round(100 * freshness * evidenceConfidence * approvalFactor);
}

/** A budget scope is necessary but never sufficient to bypass owner approval. */
export function mayExecuteGscCampaign(scope: GscExecutionScope, input: {
  campaignId: string; channel: string; spendMinor: number; currency: string; now?: number;
}): boolean {
  const now = input.now ?? Date.now();
  if (!scope || !input || scope.approved !== true || !scope.campaignId ||
      scope.campaignId !== input.campaignId || !scope.allowedChannels.includes(input.channel) ||
      !Number.isSafeInteger(scope.maxSpendMinor) || scope.maxSpendMinor < 0 ||
      !Number.isSafeInteger(input.spendMinor) || input.spendMinor < 0 ||
      input.spendMinor > scope.maxSpendMinor || scope.currency !== input.currency ||
      !/^[A-Z]{3}$/.test(scope.currency) || !Number.isFinite(now)) return false;
  const expiry = Date.parse(scope.expiresAt);
  return Number.isFinite(expiry) && expiry > now;
}

/** Financial commitments always require a fresh, explicit owner decision. */
export const GSC_OWNER_APPROVAL_REQUIRED = Object.freeze([
  'spend', 'purchase', 'subscription', 'supplier_commitment', 'contract',
  'payout', 'financial_transfer', 'paid_promotion', 'paid_infrastructure'
] as const);
