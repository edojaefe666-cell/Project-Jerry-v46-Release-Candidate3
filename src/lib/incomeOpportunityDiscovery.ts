import {
  INCOME_OPPORTUNITY_CHANNELS,
  type IncomeOpportunityChannel,
} from './incomeOpportunityChannels';
import type { LiveResearchResult, ResearchSource } from './liveResearch';

export interface IncomeChannelSearch {
  (options: { query: string; apiKey: string; maxResults: number; signal?: AbortSignal }): Promise<LiveResearchResult>;
}
export interface IncomeChannelDiscoveryOptions {
  apiKey: string;
  search: IncomeChannelSearch;
  interests?: string[];
  signal?: AbortSignal;
  maxResultsPerChannel?: number;
}
export interface IncomeChannelSource {
  channel: IncomeOpportunityChannel;
  source: ResearchSource;
}
export interface IncomeChannelDiscoveryResult {
  sources: IncomeChannelSource[];
  searchedChannels: IncomeOpportunityChannel[];
  failedChannels: Array<{ channel: IncomeOpportunityChannel; reason: string }>;
}
const CHANNEL_QUERIES: Record<IncomeOpportunityChannel, string> = {
  freelance_marketplace: 'freelance marketplace paid projects clients hiring freelancers',
  remote_employment: 'remote jobs international applicants paid employment hiring',
  contract_and_procurement: 'open tenders procurement contracts request for proposal suppliers',
  open_source_bounty: 'open source paid bounties issue rewards developer tasks',
  paid_research_and_evaluation: 'paid research studies user testing evaluation data annotation tasks',
  affiliate_and_referral: 'affiliate programs referral commissions partner programs terms',
  digital_product_and_licensing: 'digital product licensing royalties templates paid marketplace',
  productized_service: 'fixed scope productized services retainers clients purchasing services',
  grant_and_accelerator: 'business grants accelerator programs funding application eligibility',
  sponsorship_and_pilot: 'startup sponsorship pilot programs paid pilots partnership opportunities',
};
function canonicalUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    url.hash = '';
    return url.toString();
  } catch { return null; }
}

/**
 * Runs a bounded, sequential search pass for every income channel. Provider
 * failures are isolated per channel so one outage does not erase other results.
 * Search results remain unverified references and never trigger applications.
 */
export async function discoverIncomeChannels(
  options: IncomeChannelDiscoveryOptions,
): Promise<IncomeChannelDiscoveryResult> {
  if (!options.apiKey.trim()) throw new Error('Income discovery provider is not configured.');
  const maxResults = Math.min(3, Math.max(1, Math.floor(options.maxResultsPerChannel ?? 2)));
  const interests = (options.interests ?? []).map(x => x.trim()).filter(Boolean).slice(0, 8);
  const sources: IncomeChannelSource[] = [];
  const searchedChannels: IncomeOpportunityChannel[] = [];
  const failedChannels: IncomeChannelDiscoveryResult['failedChannels'] = [];
  const seen = new Set<string>();
  for (const channel of INCOME_OPPORTUNITY_CHANNELS) {
    if (options.signal?.aborted) throw options.signal.reason ?? new Error('Income discovery cancelled.');
    const query = [CHANNEL_QUERIES[channel], interests.length ? 'relevant to: ' + interests.join(', ') : ''].filter(Boolean).join(' ');
    try {
      const result = await options.search({
        query, apiKey: options.apiKey, maxResults, signal: options.signal,
      });
      searchedChannels.push(channel);
      for (const source of result.sources) {
        const url = canonicalUrl(source.url);
        if (!url) continue;
        const key = channel + '|' + url;
        if (seen.has(key)) continue;
        seen.add(key);
        sources.push({ channel, source: { ...source, url } });
      }
    } catch (error) {
      failedChannels.push({
        channel,
        reason: error instanceof Error ? error.message.slice(0, 240) : 'Provider search failed.',
      });
    }
  }
  return { sources, searchedChannels, failedChannels };
}
