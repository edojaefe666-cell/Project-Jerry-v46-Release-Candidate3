import type { OpportunityAlert } from './types';

export const GLOBAL_DISCOVERY_REGIONS = [
  'United States', 'Nigeria', 'United Kingdom', 'European Union',
  'Canada', 'India', 'South Africa', 'Kenya', 'Ghana',
  'Singapore', 'Australia', 'worldwide and remote-first markets',
] as const;

export const GLOBAL_OPPORTUNITY_MODELS = [
  'white-label AI and workflow fulfilment for agencies and consultants',
  'document conversion, spreadsheet cleanup and data-quality services',
  'API integration, migration and business-system setup',
  'website, technical SEO and local-business visibility audits',
  'digital templates, calculators, reports and licensed business assets',
  'paid AI evaluation, data annotation and expert research tasks',
  'open-source issue bounties and paid developer contribution programmes',
  'recurring software maintenance, monitoring and workflow support retainers',
  'micro-SaaS utilities solving one validated business problem',
  'productized automation implementation with fixed scope and acceptance tests',
  'marketplace-ready workflow templates and reusable integrations',
] as const;

const DAILY_FOCUS = [
  'white-label delivery partnerships with agencies and consultants',
  'document conversion, spreadsheet cleanup and data-quality services',
  'API integrations, system migrations and workflow implementation',
  'technical SEO audits and local-business visibility improvements',
  'digital templates, calculators and reusable assets for licensing',
  'paid AI evaluation, research tasks and open-source contribution rewards',
  'recurring maintenance, monitoring and micro-SaaS validation',
] as const;

export interface GlobalDiscoveryBrief {
  date: string;
  dailyFocus: string;
  regions: readonly string[];
  models: readonly string[];
  query: string;
  safeguards: readonly string[];
}

export interface DailyExecutionAction {
  id: string;
  opportunityId: string;
  opportunityTitle: string;
  priority: 'quick_validation' | 'build_and_offer' | 'longer_term';
  action: string;
  completionEvidence: string;
  estimatedEffort: '15-30 minutes' | '1-2 hours' | '2-4 hours';
  executionAuthorized: false;
  revenueStatus: 'not_earned';
}

export interface DailyOpportunityExecutionPlan {
  generatedAt: string;
  targetDailyNetProfitUsd: 1440;
  targetRateUsdPerMinute: 1;
  targetDisclaimer: 'aspirational_not_guaranteed';
  actions: readonly DailyExecutionAction[];
  excludedInvestmentIdeas: number;
  disclaimer: string;
}

function validDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value + 'T00:00:00.000Z'))) {
    throw new Error('Discovery date must be a valid YYYY-MM-DD date.');
  }
  return value;
}

/** Deterministic, daily-rotating global research brief; actual retrieval requires a configured provider. */
export function buildGlobalDiscoveryBrief(
  interests: readonly string[],
  date = new Date().toISOString().slice(0, 10),
): GlobalDiscoveryBrief {
  const day = validDate(date);
  const dayIndex = Math.floor(Date.parse(day + 'T00:00:00.000Z') / 86_400_000) % DAILY_FOCUS.length;
  const topics = interests.map(item => item.trim()).filter(Boolean).slice(0, 12);
  const topicText = topics.length ? topics.join('; ') : 'AI automation, business productivity and digital services';
  const dailyFocus = DAILY_FOCUS[dayIndex];
  const query = [
    'Global incremental earning opportunities: US first, Nigeria second, then worldwide (UK/EU, Canada, India, Africa, Asia-Pacific, remote).',
    'Daily focus: ' + dailyFocus + '.',
    'Find white-label agency work, data cleanup, API integration, SEO audits, licensed templates, paid AI evaluation/research, open-source bounties and maintenance retainers.',
    'Verify buyer demand, eligibility, fees, pricing, costs and payout terms. Topics: ' + topicText.slice(0, 35) + '.',
  ].join(' ');
  return {
    date: day,
    dailyFocus,
    regions: GLOBAL_DISCOVERY_REGIONS,
    models: GLOBAL_OPPORTUNITY_MODELS,
    query: query.slice(0, 500),
    safeguards: [
      'Use official programme or buyer sources where possible; a search result is not independent verification.',
      'No paid application, deposit, token purchase, inventory purchase or ad spend.',
      'No investment, trading, gambling, deceptive, prohibited or unlawful opportunity.',
      'Prefer incremental channels; do not merely repeat Jerry existing sponsorship, airdrop, prospect CRM, offer/order or checkout features.',
      'Separate source facts from estimates; verify country eligibility, buyer demand, pricing, fees and payout rules.',
      'Do not contact prospects, publish content, accept terms, submit applications or spend without explicit owner authorization.',
      'A plan or forecast is not revenue. Count only accepted delivery, settled receipts and reconciled costs as net profit.',
    ],
  };
}

/**
 * Converts already source-bound business findings into a short, varied daily
 * work queue. It proposes measurable work but never dispatches, contacts or spends.
 */
export function buildDailyOpportunityExecutionPlan(
  alerts: readonly OpportunityAlert[],
  date = new Date().toISOString(),
): DailyOpportunityExecutionPlan {
  const generated = new Date(date);
  if (!Number.isFinite(generated.getTime())) throw new Error('Execution plan timestamp must be valid.');
  const business = alerts.filter(alert => alert.kind === 'Business' && alert.status !== 'dismissed');
  const sorted = [...business].sort((a, b) =>
    Number(a.estimatedCapitalUsd > 0) - Number(b.estimatedCapitalUsd > 0) ||
    a.estimatedCapitalUsd - b.estimatedCapitalUsd ||
    a.title.localeCompare(b.title)
  );
  const actions = sorted.slice(0, 3).map((alert, index): DailyExecutionAction => {
    const priority: DailyExecutionAction['priority'] = index === 0 ? 'quick_validation' :
      alert.estimatedCapitalUsd <= 100 ? 'build_and_offer' : 'longer_term';
    const action = index === 0
      ? 'Validate one real buyer problem: identify three suitable businesses from public sources, confirm the problem and record a source-backed willingness-to-pay signal. Do not message them without permission.'
      : alert.estimatedCapitalUsd <= 100
        ? 'Prepare a tiny demonstration or sample deliverable, calculate delivery time and direct costs, and draft a fixed-scope offer for owner review.'
        : 'Verify official eligibility, required capital, fees, customer acquisition route and payout terms; reject any route that requires unapproved spending.';
    return {
      id: `daily-${generated.toISOString().slice(0, 10)}-${alert.id}`,
      opportunityId: alert.id,
      opportunityTitle: alert.title,
      priority,
      action,
      completionEvidence: 'Attach dated source URLs, buyer/problem validation notes, a sample or demo reference, time spent and a cost estimate; mark complete only when evidence exists.',
      estimatedEffort: index === 0 ? '15-30 minutes' : alert.estimatedCapitalUsd <= 100 ? '1-2 hours' : '2-4 hours',
      executionAuthorized: false,
      revenueStatus: 'not_earned',
    };
  });
  return {
    generatedAt: generated.toISOString(),
    targetDailyNetProfitUsd: 1440,
    targetRateUsdPerMinute: 1,
    targetDisclaimer: 'aspirational_not_guaranteed',
    actions,
    excludedInvestmentIdeas: alerts.filter(alert => alert.kind === 'Investment').length,
    disclaimer: 'The $1/minute target equals $1,440/day net profit. This plan does not create customers, complete delivery, authorize outreach or guarantee earnings. Only reconciled net profit counts.',
  };
}
