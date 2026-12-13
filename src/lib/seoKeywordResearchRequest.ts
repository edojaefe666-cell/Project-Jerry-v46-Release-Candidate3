import type { KeywordResearchInput } from './seoKeywordResearch.ts';
type Result = { ok: true; input: KeywordResearchInput } | { ok: false; error: string };
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function validateSeoKeywordResearch(value: unknown): Result {
  if (!record(value)) return { ok: false, error: 'Keyword research input must be an object.' };
  if (Object.keys(value).some(key => !['seedKeywords','audience','market','competitorEvidence'].includes(key))) return { ok: false, error: 'Unsupported keyword research fields.' };
  if (!Array.isArray(value.seedKeywords) || value.seedKeywords.length < 1 || value.seedKeywords.length > 30 ||
      value.seedKeywords.some(item => typeof item !== 'string' || item.trim().length < 2 || item.length > 160)) {
    return { ok: false, error: 'Provide 1 to 30 keyword phrases, each 2 to 160 characters.' };
  }
  for (const key of ['audience','market']) {
    const item = value[key];
    if (item !== undefined && (typeof item !== 'string' || item.length > 160)) return { ok: false, error: key + ' must be at most 160 characters.' };
  }
  if (value.competitorEvidence !== undefined) {
    if (!Array.isArray(value.competitorEvidence) || value.competitorEvidence.length > 10 ||
      value.competitorEvidence.some(item => !record(item) ||
        Object.keys(item).some(key => !['competitor','observedTopics'].includes(key)) ||
        typeof item.competitor !== 'string' || item.competitor.trim().length < 1 || item.competitor.length > 120 ||
        !Array.isArray(item.observedTopics) || item.observedTopics.length > 20 ||
        item.observedTopics.some(topic => typeof topic !== 'string' || topic.trim().length < 2 || topic.length > 160))) {
      return { ok: false, error: 'Competitor evidence must contain at most 10 bounded competitor records with up to 20 observed topics each.' };
    }
  }
  return { ok: true, input: value as unknown as KeywordResearchInput };
}
