export type SearchIntent = 'informational' | 'commercial' | 'transactional' | 'navigational' | 'mixed';
export interface KeywordResearchInput {
  seedKeywords: string[];
  audience?: string;
  market?: string;
  competitorEvidence?: Array<{ competitor: string; observedTopics: string[] }>;
}
export interface KeywordCluster {
  id: string;
  label: string;
  intent: SearchIntent;
  keywords: string[];
  priority: 'high' | 'medium' | 'low';
  rationale: string;
  evidenceStatus: 'seed-derived' | 'owner-supplied-competitor-context';
}
export interface SeoContentBrief {
  primaryKeyword: string;
  supportingKeywords: string[];
  intent: SearchIntent;
  suggestedTitle: string;
  suggestedMetaDescription: string;
  outline: string[];
  audience: string;
  market: string;
  validationChecklist: string[];
  limitations: string[];
}
export interface KeywordResearchResult {
  clusters: KeywordCluster[];
  briefs: SeoContentBrief[];
  evidence: { seedCount: number; competitorCount: number; competitorTopicCount: number };
  limitations: string[];
}
const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
const tokens = (value: string) => normalize(value).split(' ').filter(Boolean);
function intentFor(keyword: string): SearchIntent {
  const q = normalize(keyword);
  if (/\b(login|sign in|official website)\b/.test(q)) return 'navigational';
  if (/\b(buy|purchase|order|price|pricing|quote|hire|book|download|subscribe)\b/.test(q)) return 'transactional';
  if (/\b(best|top|review|reviews|vs|versus|compare|comparison|alternative|alternatives)\b/.test(q)) return 'commercial';
  if (/\b(how|what|why|when|where|guide|tutorial|examples|meaning|learn)\b/.test(q)) return 'informational';
  return 'mixed';
}
function priorityFor(intent: SearchIntent, keyword: string): 'high' | 'medium' | 'low' {
  if (intent === 'transactional' || intent === 'commercial') return 'high';
  if (intent === 'informational') return 'medium';
  if (tokens(keyword).length >= 4) return 'medium';
  return 'low';
}
function titleCase(value: string) {
  return value.replace(/\b\p{L}/gu, letter => letter.toUpperCase());
}
/** Creates planning hypotheses from supplied terms only; it does not estimate search volume or ranking probability. */
export function researchSeoKeywords(input: KeywordResearchInput): KeywordResearchResult {
  const unique = [...new Map(input.seedKeywords.map(value => [normalize(value), value.trim()])).values()];
  const groups = new Map<string, string[]>();
  for (const keyword of unique) {
    const words = tokens(keyword);
    const intent = intentFor(keyword);
    const root = words.filter(word => !['best','top','how','what','for','with','near','buy','price','pricing','review','reviews','guide','vs','versus'].includes(word)).slice(0, 3).join(' ') || words.slice(0, 2).join(' ');
    const key = root + '::' + intent;
    groups.set(key, [...(groups.get(key) ?? []), keyword]);
  }
  const clusters: KeywordCluster[] = [...groups.entries()].map(([key, keywords], index) => {
    const intent = intentFor(keywords[0]);
    const label = key.split('::')[0] || keywords[0];
    const priority: KeywordCluster['priority'] = keywords.some(item => priorityFor(intentFor(item), item) === 'high') ? 'high' : keywords.some(item => priorityFor(intentFor(item), item) === 'medium') ? 'medium' : 'low';
    const evidenceStatus: KeywordCluster['evidenceStatus'] = 'seed-derived';
    return {
      id: 'cluster-' + (index + 1),
      label,
      intent,
      keywords,
      priority,
      rationale: intent === 'mixed'
        ? 'Intent is not explicit in the supplied phrase; validate against live search results and audience language.'
        : 'Phrase modifiers suggest ' + intent + ' intent; confirm with live search-result patterns before prioritizing.',
      evidenceStatus,
    };
  }).sort((a,b) => ({high:0,medium:1,low:2}[a.priority] - {high:0,medium:1,low:2}[b.priority]));
  const briefs = clusters.map(cluster => {
    const primaryKeyword = [...cluster.keywords].sort((a,b) => tokens(b).length - tokens(a).length)[0];
    const intent = cluster.intent;
    const audience = input.audience?.trim() || 'Audience not specified';
    const market = input.market?.trim() || 'Market not specified';
    const questionLead = intent === 'informational' ? 'How to understand ' : intent === 'commercial' ? 'Best options for ' : intent === 'transactional' ? 'Explore ' : 'A practical guide to ';
    const suggestedTitle = titleCase(questionLead + primaryKeyword).slice(0, 65);
    const suggestedMetaDescription = ('A clear, practical resource for ' + primaryKeyword + '. Compare relevant details, understand key considerations, and choose the next step with confidence.').slice(0, 160);
    return {
      primaryKeyword,
      supportingKeywords: cluster.keywords.filter(item => item !== primaryKeyword),
      intent,
      suggestedTitle,
      suggestedMetaDescription,
      outline: intent === 'transactional'
        ? ['Who this solution is for','Key features and deliverables','Pricing or purchase information (verify before publication)','Proof, policies and frequently asked questions','Clear next step']
        : intent === 'commercial'
          ? ['Evaluation criteria','Options and comparison methodology','Strengths, trade-offs and fit','Evidence, reviews and limitations','Recommendation by use case']
          : ['Direct answer and quick summary','Context and key concepts','Step-by-step explanation','Examples and common mistakes','Frequently asked questions and sources'],
      audience,
      market,
      validationChecklist: [
        'Verify this phrase and close variants in a live keyword source; no search-volume data was supplied.',
        'Inspect current search-result pages to confirm intent and competing page formats.',
        'Check whether the site already has a page targeting this topic to avoid cannibalization.',
        'Substantiate factual claims with reliable sources and first-hand expertise.',
        'Review local language, currency, regulations and buyer expectations for the selected market.',
      ],
      limitations: ['No search volume, keyword difficulty, CPC, trend or ranking data was retrieved.', 'Competitor observations are user-supplied context only and are not independently verified.'],
    };
  });
  return {
    clusters,
    briefs,
    evidence: {
      seedCount: unique.length,
      competitorCount: input.competitorEvidence?.length ?? 0,
      competitorTopicCount: (input.competitorEvidence ?? []).reduce((sum, item) => sum + item.observedTopics.length, 0),
    },
    limitations: [
      'This is a planning hypothesis generated from supplied phrases, not live keyword research.',
      'No Google/Bing query, site crawl, competitor visit, search-volume estimate or ranking prediction was performed.',
      'Validate demand, competition, search intent and commercial fit with current first-party or approved research sources.',
    ],
  };
}
