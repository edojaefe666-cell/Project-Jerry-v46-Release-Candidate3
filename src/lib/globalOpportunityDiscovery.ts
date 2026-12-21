import type { OpportunityAlert } from './types';

export const GLOBAL_DISCOVERY_REGIONS = [
  'United States', 'Nigeria', 'United Kingdom', 'European Union',
  'Canada', 'India', 'South Africa', 'Kenya', 'Ghana',
  'Singapore', 'Australia', 'worldwide and remote-first markets',
] as const;

export const GLOBAL_OPPORTUNITY_MODELS = [
  'productized AI and workflow services sold directly to businesses',
  'small fixed-scope automation pilots with clear acceptance criteria',
  'document, spreadsheet and data-cleaning services',
  'website, SEO and local-business operations improvements',
  'software integration, API setup and migration services',
  'digital templates, reports and reusable business assets',
  'official affiliate and referral programmes with published country eligibility and payout terms',
  'paid research, evaluation and expert-task marketplaces with verified payment terms',
  'open-source bounties and paid developer tasks with official reward terms',
  'cloud credits, grants, sponsorships and corporate innovation pilots',
  'micro-SaaS and recurring maintenance offers validated by paid customer demand',
] as const;

const DAILY_FOCUS = [
  'quick fixed-scope services and same-week customer validation',
  'business workflow pain points and paid automation pilots',
  'official bounties, developer tasks and research marketplaces',
  'affiliate, reseller and referral programmes with transparent payout terms',
  'digital products, templates and reusable assets',
  'SME website, search visibility and data-quality services',
  'sponsorships, grants, cloud credits and innovation pilots',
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
    'United States opportunities first, Nigeria second, then worldwide; global revenue discovery for a small AI software team.',
    'Today focus: ' + dailyFocus + '.',
    'Search US, Nigeria, UK, EU, Canada, India, South Africa, Kenya, Ghana, Singapore, Australia and remote-first markets.',
    'Find zero-upfront-cost paid pilots, AI/workflow services, data cleanup, API integration, SEO, digital products, official affiliate terms, paid research, open-source bounties, grants, sponsorships and cloud credits.',
    'Verify buyer demand, official eligibility, pricing, costs, fees and payout terms. Interests: ' + topicText + '.',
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
