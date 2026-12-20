import { createHash } from 'node:crypto';
import type { OpportunityAlert } from './types';

export type OpportunityTaskAction =
  | 'verify_official_source'
  | 'assess_eligibility'
  | 'prepare_offer'
  | 'prepare_sponsorship_proposal'
  | 'prepare_grant_application'
  | 'review_airdrop_requirements'
  | 'research_opportunity';

export interface OpportunityTaskPlanItem {
  id: string;
  idempotencyKey: string;
  ownerUid: string;
  opportunityId: string;
  opportunityType: NonNullable<OpportunityAlert['opportunityType']>;
  action: OpportunityTaskAction;
  title: string;
  status: 'ready' | 'blocked';
  requiresOwnerApproval: false;
  externalSideEffect: false;
  sourceUrls: string[];
  countryAvailability: string[];
  upfrontCostUsd: number | null;
  blockedReason: string | null;
}

function stableKey(ownerUid: string, opportunityId: string, action: OpportunityTaskAction): string {
  return createHash('sha256')
    .update(['jerry-opportunity-task-v1', ownerUid, opportunityId, action].join('\u0000'))
    .digest('hex');
}

/**
 * Converts a research finding into deterministic, owner-scoped preparation tasks.
 * It deliberately never treats retrieved URLs as official-source verification.
 * The returned plan is not persisted or executed by this pure adapter.
 */
export function buildOpportunityTaskPlan(input: {
  ownerUid: string;
  alert: OpportunityAlert;
}): OpportunityTaskPlanItem[] {
  const ownerUid = input.ownerUid.trim();
  if (!ownerUid || ownerUid.length > 256) throw new Error('A valid authenticated owner is required.');
  const alert = input.alert;
  if (!alert.id?.trim() || alert.id.length > 200) throw new Error('A valid opportunity identifier is required.');
  const type = alert.opportunityType ?? 'other';
  const supported = new Set(['paid_work','productized_service','sponsorship','grant','affiliate','free_airdrop','other']);
  if (!supported.has(type)) throw new Error('Unsupported opportunity type.');
  const sourceUrls = [...new Set((alert.sourceReferences ?? [])
    .map(source => source.uri)
    .filter(uri => typeof uri === 'string' && uri.startsWith('https://')))];
  const countryAvailability = [...new Set((alert.countryAvailability ?? [])
    .filter(code => /^[A-Z]{2}$/.test(code)))];
  const base = [
    { action: 'verify_official_source' as const, title: 'Verify official opportunity source', status: 'ready' as const, blockedReason: null },
    { action: 'assess_eligibility' as const, title: 'Verify country and owner eligibility', status: 'blocked' as const, blockedReason: 'Official source verification and authoritative eligibility evidence are still required.' },
  ];
  const prep = type === 'sponsorship'
    ? { action: 'prepare_sponsorship_proposal' as const, title: 'Prepare non-binding sponsorship proposal' }
    : type === 'grant'
      ? { action: 'prepare_grant_application' as const, title: 'Prepare non-binding grant application draft' }
      : type === 'free_airdrop'
        ? { action: 'review_airdrop_requirements' as const, title: 'Review free-airdrop claim requirements' }
        : type === 'paid_work' || type === 'productized_service' || type === 'affiliate'
          ? { action: 'prepare_offer' as const, title: 'Prepare a non-binding offer and delivery outline' }
          : { action: 'research_opportunity' as const, title: 'Research opportunity requirements and economics' };
  const steps = [...base, {
    ...prep,
    status: 'blocked' as const,
    blockedReason: 'Preparation requires independently verified official-source and eligibility evidence.',
  }];
  return steps.map(step => {
    const idempotencyKey = stableKey(ownerUid, alert.id, step.action);
    return {
      id: idempotencyKey.slice(0, 32),
      idempotencyKey,
      ownerUid,
      opportunityId: alert.id,
      opportunityType: type,
      action: step.action,
      title: step.title,
      status: step.status,
      requiresOwnerApproval: false as const,
      externalSideEffect: false as const,
      sourceUrls,
      countryAvailability,
      upfrontCostUsd: alert.upfrontCostUsd ?? null,
      blockedReason: step.blockedReason,
    };
  });
}
