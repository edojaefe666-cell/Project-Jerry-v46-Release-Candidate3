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
  discoveryCoverage: { regions: readonly string[]; models: readonly string[]; distinctBusinessPaths: number };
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
    'Global opportunities: US first, Nigeria second, worldwide (UK/EU, Canada, India, Africa, Asia-Pacific, remote).',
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
  const unique = [...new Map(business.map(alert => [alert.id, alert])).values()];
  const sorted = [...unique].sort((a, b) =>
    Number(a.estimatedCapitalUsd > 0) - Number(b.estimatedCapitalUsd > 0) ||
    a.estimatedCapitalUsd - b.estimatedCapitalUsd ||
    a.title.localeCompare(b.title)
  );
  const classify = (alert: OpportunityAlert): string => {
    const text = `${alert.title} ${alert.summary} ${alert.nextAction}`.toLowerCase();
    if (/white.?label|agency|reseller|partner|consult/.test(text)) return 'partner_fulfilment';
    if (/document|spreadsheet|data.?clean|convert|extract|research|annotation|evaluation/.test(text)) return 'data_and_research';
    if (/api|integrat|migration|workflow|automation/.test(text)) return 'integration_and_automation';
    if (/seo|website|search visibility|local business/.test(text)) return 'website_and_visibility';
    if (/template|digital product|calculator|report|asset|licen[cs]/.test(text)) return 'digital_assets';
    if (/bounty|open.?source|developer|issue reward/.test(text)) return 'paid_contribution';
    if (/maintenance|monitoring|support|retainer|recurring/.test(text)) return 'recurring_support';
    return 'buyer_validation';
  };
  const playbooks: Record<string, { action: string; effort: DailyExecutionAction['estimatedEffort']; priority: DailyExecutionAction['priority'] }> = {
    partner_fulfilment: { action: 'Find one agency or consultant with a documented delivery gap; prepare a white-label sample, fixed wholesale scope, hand-off checklist and margin calculation. Save a permission-based partner introduction for owner review.', effort: '1-2 hours', priority: 'quick_validation' },
    data_and_research: { action: 'Create a before/after sample from non-sensitive public or synthetic data, measure rows/pages processed and error rate, calculate delivery time and draft a fixed-price service offer.', effort: '15-30 minutes', priority: 'quick_validation' },
    integration_and_automation: { action: 'Build a small reproducible integration demo using test data, document setup and rollback, estimate maintenance burden and draft a paid pilot with explicit acceptance tests.', effort: '1-2 hours', priority: 'build_and_offer' },
    website_and_visibility: { action: 'Run a bounded audit of one public website, capture three reproducible technical/content issues, estimate impact conservatively and prepare a sample remediation plan for owner review.', effort: '15-30 minutes', priority: 'quick_validation' },
    digital_assets: { action: 'Create one narrowly scoped reusable template or calculator, test it with sample inputs, write usage instructions and validate buyer demand before publishing or paying for distribution.', effort: '1-2 hours', priority: 'build_and_offer' },
    paid_contribution: { action: 'Verify an official bounty or paid-task listing, acceptance criteria, eligible countries, deadline and payout method; reproduce the issue/task locally before committing effort.', effort: '15-30 minutes', priority: 'quick_validation' },
    recurring_support: { action: 'Define a measurable monthly monitoring/maintenance package, response boundaries, service checklist and direct-cost ceiling; validate renewal demand before offering a retainer.', effort: '1-2 hours', priority: 'build_and_offer' },
    buyer_validation: { action: 'Validate one real buyer problem: identify three suitable businesses from public sources, confirm the problem and record source-backed willingness-to-pay evidence. Do not message anyone without permission.', effort: '15-30 minutes', priority: 'quick_validation' },
  };
  const selectedPaths = new Set<string>();
  const actions: DailyExecutionAction[] = [];
  for (const alert of sorted) {
    const path = classify(alert);
    if (selectedPaths.has(path)) continue;
    selectedPaths.add(path);
    const playbook = playbooks[path];
    actions.push({
      id: `daily-${generated.toISOString().slice(0, 10)}-${alert.id}`,
      opportunityId: alert.id,
      opportunityTitle: alert.title,
      priority: alert.estimatedCapitalUsd > 0 && alert.estimatedCapitalUsd > 100 ? 'longer_term' : playbook.priority,
      action: alert.estimatedCapitalUsd > 0 && alert.estimatedCapitalUsd > 100
        ? 'First verify whether a no-spend route exists. Record official eligibility, fees, required capital, buyer access and payout terms; do not proceed with any unapproved spending.'
        : playbook.action,
      completionEvidence: 'Record dated source URLs, a reproducible sample/demo, buyer validation, acceptance criteria, time spent, direct-cost estimate and owner decision. Mark work complete only when evidence exists.',
      estimatedEffort: playbook.effort,
      executionAuthorized: false,
      revenueStatus: 'not_earned',
    });
    if (actions.length === 5) break;
  }
  return {
    generatedAt: generated.toISOString(),
    targetDailyNetProfitUsd: 1440,
    targetRateUsdPerMinute: 1,
    targetDisclaimer: 'aspirational_not_guaranteed',
    actions,
    discoveryCoverage: { regions: GLOBAL_DISCOVERY_REGIONS, models: GLOBAL_OPPORTUNITY_MODELS, distinctBusinessPaths: selectedPaths.size },
    excludedInvestmentIdeas: alerts.filter(alert => alert.kind === 'Investment').length,
    disclaimer: 'The $1/minute target equals $1,440/day net profit. This plan prioritizes up to five distinct, low-capital business paths, but does not create customers, complete delivery, authorize outreach or guarantee earnings. Only reconciled net profit counts.',
  };
}
