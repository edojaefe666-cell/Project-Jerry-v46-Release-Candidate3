import type { OpportunityAlert } from './types';
import {
  assessIncomeOpportunity,
  deduplicateIncomeOpportunities,
  type IncomeOpportunityAssessment,
  type IncomeOpportunityCandidate,
  type IncomeOpportunityChannel,
} from './incomeOpportunityChannels';

export interface IncomeOpportunityIntakeOptions {
  alerts: readonly OpportunityAlert[];
  applicantCountry: string;
  now?: Date;
}

/** Maps source-bound business findings into the channel-neutral qualification pipeline.
 * Model estimates are deliberately not promoted to compensation, fees or payout facts.
 */
export function assessDiscoveredIncomeOpportunities(
  options: IncomeOpportunityIntakeOptions,
): IncomeOpportunityAssessment[] {
  const candidates: IncomeOpportunityCandidate[] = options.alerts
    .filter(alert => alert.kind === 'Business' && alert.status !== 'dismissed')
    .flatMap(alert => {
      const reference = alert.sourceReferences?.[0];
      if (!reference) return [];
      const searchable = [alert.title, alert.summary, alert.nextAction].join(' ').toLowerCase();
      const channel = classifyIncomeChannel(searchable);
      return [{
        title: alert.title,
        channel,
        sourceUrl: reference.uri,
        sourceTitle: reference.title,
        // A search result is not proof that the page is the buyer's official listing.
        sourceTrust: 'unknown',
        discoveredAt: alert.createdAt,
        eligibleCountries: [],
        upfrontFeeUsd: null,
        // estimatedCapitalUsd is startup capital, not expected compensation.
        estimatedGrossUsd: null,
        estimatedDirectCostUsd: null,
        estimatedHours: null,
        evidence: [
          ...(alert.sourceSupportedObservations ?? []),
          `Retrieved source reference: ${reference.title} (${reference.uri})`,
        ].filter(Boolean),
        buyerOrProvider: undefined,
        payoutTermsKnown: false,
        applicationOrContactRequired: true,
      } satisfies IncomeOpportunityCandidate];
    });
  return deduplicateIncomeOpportunities(candidates).map(candidate =>
    assessIncomeOpportunity(candidate, {
      applicantCountry: options.applicantCountry,
      now: options.now,
    }),
  );
}

function classifyIncomeChannel(text: string): IncomeOpportunityChannel {
  if (/freelanc|gig platform|marketplace project/.test(text)) return 'freelance_marketplace';
  if (/remote job|remote employment|full.time role|salary|hiring/.test(text)) return 'remote_employment';
  if (/procurement|tender|contract award|request for proposal|\brfp\b/.test(text)) return 'contract_and_procurement';
  if (/bounty|open.source|issue reward|bug reward/.test(text)) return 'open_source_bounty';
  if (/paid research|user research|evaluation task|data annotation|expert interview/.test(text)) return 'paid_research_and_evaluation';
  if (/affiliate|referral commission|partner commission/.test(text)) return 'affiliate_and_referral';
  if (/template|digital product|licensing|royalt|downloadable asset/.test(text)) return 'digital_product_and_licensing';
  if (/retainer|maintenance|managed service|productized|fixed.scope service/.test(text)) return 'productized_service';
  if (/grant|accelerator|incubator|fellowship/.test(text)) return 'grant_and_accelerator';
  if (/sponsor|sponsorship|pilot programme|pilot program/.test(text)) return 'sponsorship_and_pilot';
  return 'productized_service';
}
