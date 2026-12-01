import { runResearchIntelligence, type ResearchIntelligenceInput, type ResearchIntelligenceReport } from './researchIntelligenceSpecialist.ts';
import { convertMarketPriceToUsd, isIsoCalendarDate, type UsdPriceComparison } from './marketCurrency.ts';
import { assessMarketEvidenceQuality, type MarketEvidenceQualityReport } from './marketEvidenceQuality.ts';

export type MarketValidationCategory = 'customer_demand' | 'competitors' | 'pricing' | 'regulatory';
export interface MarketValidationAssumptions {
  customerDemand?: string;
  competitorLandscape?: string;
  targetPriceUsd?: number;
  regulatoryPosition?: string;
}
export interface MarketValidationInput {
  businessDescription: string;
  targetMarket?: string;
  compareMarkets?: string[];
  sector: string;
  targetCustomers?: string;
  assumptions?: MarketValidationAssumptions;
  priceObservations?: Array<{ amount: number; currency: string; label: string; sourceUrl: string; usdPerUnit: number; rateDate: string; fxSourceUrl: string }>;
  fxAsOfDate?: string;
}
export interface MarketValidationSection {
  category: MarketValidationCategory;
  coverage: 'source_leads_found' | 'limited_source_leads' | 'no_source_leads';
  sourceUrls: string[];
  observations: string[];
}
export interface MarketValidationReport {
  status: 'completed' | 'no_sources';
  currency: 'USD';
  geography: string;
  marketComparisons: Array<{ market: string; coverage: 'source_leads_found' | 'limited_source_leads' | 'no_source_leads'; sourceUrls: string[]; note: string }>;
  convertedPriceObservations: UsdPriceComparison[];
  evidenceQuality: MarketEvidenceQualityReport;
  query: string;
  sections: MarketValidationSection[];
  assumptionComparison: Array<{
    area: MarketValidationCategory;
    ownerAssumption: string | number;
    comparison: 'research_leads_available' | 'no_comparable_source_leads';
    sourceUrls: string[];
    evidenceScore: number;
    evidenceConfidence: 'low' | 'moderate';
    conflictCount: number;
    evidenceExcerpts: Array<{ title: string; sourceUrl: string; excerpt: string }>;
    reviewStatus: 'owner_review_required' | 'untested_no_source_leads';
    note: string;
  }>;
  sources: ResearchIntelligenceReport['sources'];
  sourceCount: number;
  evidenceStatus: 'live_search_leads_not_independently_verified';
  limitations: string[];
}
const RULES: Record<MarketValidationCategory, RegExp[]> = {
  customer_demand: [/demand|customer|consumer|buyer|search interest|sales|purchase|survey|adoption|market size|growth/i],
  competitors: [/competitor|competition|market share|alternative|provider|brand|rival|landscape/i],
  pricing: [/price|pricing|cost|fee|tariff|subscription|rate|discount|\$/i],
  regulatory: [/regulat|law|legal|licen[cs]|permit|compliance|tax|standard|authority|data protection/i],
};
const CATEGORIES: MarketValidationCategory[] = ['customer_demand', 'competitors', 'pricing', 'regulatory'];
function clean(value: unknown, name: string, max: number, required = false): string | undefined {
  if (value === undefined && !required) return undefined;
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${name} must contain 1–${max} characters.`);
  return value.trim();
}
export function validateMarketValidationInput(input: MarketValidationInput): MarketValidationInput {
  if (!input || typeof input !== 'object') throw new Error('Market validation input is required.');
  const businessDescription = clean(input.businessDescription, 'Business description', 1000, true)!;
  const targetMarket = clean(input.targetMarket, 'Target market', 160) ?? 'Worldwide';
  const sector = clean(input.sector, 'Sector', 120, true)!;
  const targetCustomers = clean(input.targetCustomers, 'Target customers', 300);
  const fxAsOfDate = clean(input.fxAsOfDate, 'FX comparison date', 10);
  if (fxAsOfDate && !isIsoCalendarDate(fxAsOfDate)) throw new Error('FX comparison date must use YYYY-MM-DD.');
  if (input.compareMarkets !== undefined && (!Array.isArray(input.compareMarkets) || input.compareMarkets.length < 1 || input.compareMarkets.length > 5)) {
    throw new Error('Compare markets must contain 1–5 markets.');
  }
  const compareMarkets = input.compareMarkets?.map((market, index) => clean(market, `Comparison market ${index + 1}`, 100, true)!) ?? [targetMarket];
  if (new Set(compareMarkets.map((market) => market.toLowerCase())).size !== compareMarkets.length) {
    throw new Error('Comparison markets must be unique.');
  }
  if (input.priceObservations !== undefined && (!Array.isArray(input.priceObservations) || input.priceObservations.length > 20)) {
    throw new Error('Price observations must contain at most 20 entries.');
  }
  if (input.priceObservations?.length && !input.fxAsOfDate) throw new Error('An FX comparison date is required when converting observed prices.');
  const assumptions = input.assumptions ?? {};
  if (!assumptions || typeof assumptions !== 'object' || Array.isArray(assumptions)) throw new Error('Owner assumptions must be an object.');
  if (assumptions.targetPriceUsd !== undefined &&
      (typeof assumptions.targetPriceUsd !== 'number' || !Number.isFinite(assumptions.targetPriceUsd) ||
       assumptions.targetPriceUsd < 0 || assumptions.targetPriceUsd > 1_000_000_000)) {
    throw new Error('Owner target price must be a finite non-negative USD amount.');
  }
  const normalized: MarketValidationAssumptions = {
    ...(assumptions.customerDemand !== undefined ? { customerDemand: clean(assumptions.customerDemand, 'Customer-demand assumption', 1000, true)! } : {}),
    ...(assumptions.competitorLandscape !== undefined ? { competitorLandscape: clean(assumptions.competitorLandscape, 'Competitor assumption', 1000, true)! } : {}),
    ...(assumptions.regulatoryPosition !== undefined ? { regulatoryPosition: clean(assumptions.regulatoryPosition, 'Regulatory assumption', 1000, true)! } : {}),
    ...(assumptions.targetPriceUsd !== undefined ? { targetPriceUsd: assumptions.targetPriceUsd } : {}),
  };
  return { businessDescription, targetMarket, sector, compareMarkets, ...(targetCustomers ? { targetCustomers } : {}), assumptions: normalized, ...(input.priceObservations ? { priceObservations: input.priceObservations } : {}), ...(fxAsOfDate ? { fxAsOfDate } : {}) };
}
function categorize(source: ResearchIntelligenceReport['sources'][number]): MarketValidationCategory[] {
  const sourceText = `${source.title} ${source.content}`;
  return CATEGORIES.filter((category) => RULES[category].some((pattern) => pattern.test(sourceText)));
}
function explicitlyMentionsMarket(source: ResearchIntelligenceReport['sources'][number], market: string): boolean {
  const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const normalizedMarket = normalize(market);
  if (!normalizedMarket) return false;
  const normalizedText = ` ${normalize(`${source.title} ${source.content}`)} `;
  return normalizedText.includes(` ${normalizedMarket} `);
}

/** Keep provider queries within liveResearch's hard 500-character limit while preserving the regulatory check. */
export function buildMarketValidationQuery(input: MarketValidationInput, marketOverride?: string): string {
  const normalized = validateMarketValidationInput(input);
  const instruction = 'Find evidence for demand, competitors, current prices with currency, and primary laws/licences/tax/regulator sources. Always include a separate Nigeria-specific regulatory check as an additional jurisdiction. Return source dates; invent no statistics.';
  const context = [
    `Business: ${normalized.businessDescription.slice(0, 100)}`,
    `Sector: ${normalized.sector.slice(0, 32)}`,
    `Market: ${(marketOverride ?? normalized.compareMarkets!.join(', ')).slice(0, 80)}`,
    ...(normalized.targetCustomers ? [`Customers: ${normalized.targetCustomers.slice(0, 55)}`] : []),
  ].join(' ');
  return `${context.slice(0, Math.max(0, 499 - instruction.length))} ${instruction}`;
}

/** Bounded per-market searches; source references remain leads, never verified market facts. */
export async function runMarketValidationSpecialist(
  rawInput: MarketValidationInput,
  options: Pick<ResearchIntelligenceInput, 'apiKey' | 'fetchImpl' | 'signal'> = {},
): Promise<MarketValidationReport> {
  const input = validateMarketValidationInput(rawInput);
  const convertedPriceObservations = (input.priceObservations ?? []).map((item) =>
    convertMarketPriceToUsd(
      { amount: item.amount, currency: item.currency, label: item.label, sourceUrl: item.sourceUrl },
      { usdPerUnit: item.usdPerUnit, rateDate: item.rateDate, sourceUrl: item.fxSourceUrl },
      input.fxAsOfDate!,
    ),
  );
  // Search each requested geography independently. The caller controls the
  // market list (maximum five); each provider request remains capped at five
  // results, so the hard upper bound is 25 unique source leads per report.
  const queries = input.compareMarkets!.map((market) => buildMarketValidationQuery(input, market));
  const researchRuns: ResearchIntelligenceReport[] = [];
  for (const query of queries) {
    if (options.signal?.aborted) throw options.signal.reason ?? new Error('Market validation was cancelled.');
    researchRuns.push(await runResearchIntelligence({ query, ...options }));
  }
  const seenSourceUrls = new Set<string>();
  const sources = researchRuns.flatMap((run) => run.sources).filter((source) => {
    if (seenSourceUrls.has(source.url)) return false;
    seenSourceUrls.add(source.url);
    return true;
  }).slice(0, 25);
  const sourceCount = sources.length;
  const query = queries.join('\n');
  const research: ResearchIntelligenceReport = {
    ...researchRuns[0], query, sources, sourceCount,
    status: sourceCount ? 'sources_found' : 'no_sources',
  };
  const sections = CATEGORIES.map((category): MarketValidationSection => {
    const matches = research.sources.filter((source) => categorize(source).includes(category));
    return {
      category,
      coverage: matches.length === 0 ? 'no_source_leads' : matches.length === 1 ? 'limited_source_leads' : 'source_leads_found',
      sourceUrls: matches.map((source) => source.url),
      observations: matches.map((source) => source.content.slice(0, 900)),
    };
  });
  const assumptions = input.assumptions ?? {};
  const assumptionValues: Partial<Record<MarketValidationCategory, string | number>> = {
    ...(assumptions.customerDemand ? { customer_demand: assumptions.customerDemand } : {}),
    ...(assumptions.competitorLandscape ? { competitors: assumptions.competitorLandscape } : {}),
    ...(assumptions.targetPriceUsd !== undefined ? { pricing: assumptions.targetPriceUsd } : {}),
    ...(assumptions.regulatoryPosition ? { regulatory: assumptions.regulatoryPosition } : {}),
  };
  const evidenceQuality = assessMarketEvidenceQuality(research.sources, sections);
  const assumptionComparison = Object.entries(assumptionValues).map(([area, ownerAssumption]) => {
    const section = sections.find((item) => item.category === area)!;
    return {
      area: area as MarketValidationCategory,
      ownerAssumption: ownerAssumption!,
      comparison: section.sourceUrls.length ? 'research_leads_available' as const : 'no_comparable_source_leads' as const,
      sourceUrls: section.sourceUrls,
      evidenceScore: evidenceQuality.categories.find((item) => item.category === area)?.score ?? 0,
      evidenceConfidence: evidenceQuality.categories.find((item) => item.category === area)?.confidence ?? 'low',
      conflictCount: evidenceQuality.categories.find((item) => item.category === area)?.conflictCount ?? 0,
      evidenceExcerpts: research.sources
        .filter((source) => section.sourceUrls.includes(source.url))
        .slice(0, 5)
        .map((source) => ({ title: source.title, sourceUrl: source.url, excerpt: source.content.slice(0, 700) })),
      reviewStatus: section.sourceUrls.length ? 'owner_review_required' as const : 'untested_no_source_leads' as const,
      note: section.sourceUrls.length
        ? 'Side-by-side evidence for the owner assumption is provided above. Review the quoted source context, publication date, market fit and contrary evidence before deciding whether the assumption is supported or contradicted; automated keyword classification does not make that decision.'
        : 'No matching source lead was retrieved; the owner assumption remains untested, not disproved.',
    };
  });
  const marketComparisons = input.compareMarkets!.map((market) => {
    const matching = research.sources.filter((source) => explicitlyMentionsMarket(source, market));
    return {
      market,
      coverage: matching.length === 0 ? 'no_source_leads' as const : matching.length === 1 ? 'limited_source_leads' as const : 'source_leads_found' as const,
      sourceUrls: matching.map((source) => source.url),
      note: matching.length
        ? 'Market name appears in retrieved source text; geographic relevance still requires manual source review.'
        : 'No source text explicitly named this market; this is not proof of no demand or competition.',
    };
  });
  return {
    status: research.sourceCount ? 'completed' : 'no_sources',
    currency: 'USD',
    geography: normalized.targetMarket ?? 'Worldwide',
    marketComparisons,
    convertedPriceObservations,
    evidenceQuality,
    query: research.query,
    sections,
    assumptionComparison,
    sources: research.sources,
    sourceCount: research.sourceCount,
    evidenceStatus: 'live_search_leads_not_independently_verified',
    limitations: [
      'Each requested market receives a separate bounded search (up to five results); at most 25 unique source leads are retained. This is broader coverage, not an exhaustive global survey.',
      'Live search results are source leads, not independently verified facts or a substitute for primary customer interviews.',
      'Keyword-based category assignment is a triage aid and may miss relevant sources or classify broad pages imperfectly.',
      'Market-specific source matching uses market-name mentions only; it is not proof of geographic relevance or exhaustive coverage.',
      'No market size, demand level, competitor count, market share, legal conclusion or price benchmark is inferred from search-result counts.',
      'USD is the reporting and owner-assumption comparison currency; source prices in other currencies must be converted using a dated exchange rate before numeric comparison.',
      'Regulatory requirements are jurisdiction- and sector-specific. Confirm current obligations with the relevant regulator or qualified local counsel before launch.',
    ],
  };
}
