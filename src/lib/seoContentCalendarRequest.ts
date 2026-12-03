import type { ContentCalendarInput, ContentPlatform } from './seoContentCalendar.ts';
import type { SeoContentBrief } from './seoKeywordResearch.ts';
const platforms = new Set<ContentPlatform>(['website','linkedin','x','facebook','instagram']);
const intents = new Set(['informational','commercial','transactional','navigational','mixed']);
export function validateSeoContentCalendar(value: unknown): { ok: true; input: ContentCalendarInput } | { ok: false; error: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok:false,error:'Request must be an object.' };
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some(k => !['briefs','startDate','weeks','postsPerWeek','platforms'].includes(k))) return {ok:false,error:'Unsupported calendar field.'};
  if (!Array.isArray(v.briefs) || v.briefs.length < 1 || v.briefs.length > 30) return {ok:false,error:'Provide 1–30 keyword briefs.'};
  if (typeof v.startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.startDate) || !Number.isFinite(Date.parse(v.startDate+'T00:00:00Z')) || new Date(v.startDate+'T00:00:00Z').toISOString().slice(0,10) !== v.startDate) return {ok:false,error:'Start date must be YYYY-MM-DD.'};
  if (v.weeks !== 2 && v.weeks !== 4) return {ok:false,error:'Calendar duration must be 2 or 4 weeks.'};
  if (!Number.isInteger(v.postsPerWeek) || (v.postsPerWeek as number) < 1 || (v.postsPerWeek as number) > 7) return {ok:false,error:'Posts per week must be 1–7.'};
  if (!Array.isArray(v.platforms) || v.platforms.length < 1 || v.platforms.length > 5 || v.platforms.some(p => typeof p !== 'string' || !platforms.has(p as ContentPlatform)) || new Set(v.platforms).size !== v.platforms.length) return {ok:false,error:'Choose 1–5 unique supported platforms.'};
  const briefs: SeoContentBrief[] = [];
  for (const raw of v.briefs) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {ok:false,error:'Each brief must be an object.'};
    const b = raw as Record<string,unknown>;
    if (Object.keys(b).some(k => !['primaryKeyword','intent','suggestedTitle'].includes(k))) return {ok:false,error:'Unsupported brief field.'};
    if (typeof b.primaryKeyword !== 'string' || b.primaryKeyword.trim().length < 2 || b.primaryKeyword.length > 160 || typeof b.suggestedTitle !== 'string' || b.suggestedTitle.length < 2 || b.suggestedTitle.length > 180 || typeof b.intent !== 'string' || !intents.has(b.intent)) return {ok:false,error:'Brief keyword, title or intent is invalid.'};
    briefs.push({ primaryKeyword:b.primaryKeyword, suggestedTitle:b.suggestedTitle, intent:b.intent as SeoContentBrief['intent'], supportingKeywords:[], suggestedMetaDescription:'', outline:[], audience:'', market:'', validationChecklist:[], limitations:[] });
  }
  return {ok:true,input:{briefs,startDate:v.startDate,weeks:v.weeks,postsPerWeek:v.postsPerWeek as number,platforms:v.platforms as ContentPlatform[]}};
}
