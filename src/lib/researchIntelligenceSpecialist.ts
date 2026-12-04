import { searchLiveResearch, type LiveResearchOptions, type LiveResearchResult } from './liveResearch.ts';

export interface ResearchIntelligenceInput {
  query: string;
  signal?: AbortSignal;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

export interface ResearchIntelligenceReport extends LiveResearchResult {
  status: 'sources_found' | 'no_sources';
  sourceCount: number;
  evidenceWarning: string;
}

/**
 * First read-only Jerry workforce specialist. It retrieves bounded source
 * references; it does not decide truth, contact sources, or take external actions.
 */
export async function runResearchIntelligence(
  input: ResearchIntelligenceInput,
): Promise<ResearchIntelligenceReport> {
  const apiKey = input.apiKey ?? process.env.TAVILY_API_KEY ?? '';
  const options: LiveResearchOptions = {
    query: input.query,
    apiKey,
    maxResults: 5,
    timeoutMs: 10_000,
    ...(input.signal ? { signal: input.signal } : {}),
    ...(input.fetchImpl ? { fetchImpl: input.fetchImpl } : {}),
  };
  const result = await searchLiveResearch(options);
  return {
    ...result,
    status: result.sources.length ? 'sources_found' : 'no_sources',
    sourceCount: result.sources.length,
    evidenceWarning: 'Search results are leads for investigation, not independently verified facts. Check primary sources before relying on claims.',
  };
}
