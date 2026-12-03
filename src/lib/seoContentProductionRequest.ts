import type { ProductionInput, ProductionPlatform } from './seoContentProduction.ts';
import type { SearchIntent } from './seoKeywordResearch.ts';
import { validateSeoClaimEvidence } from './seoClaimEvidence.ts';
const intents = new Set<SearchIntent>(['informational','commercial','transactional','navigational','mixed']);
const platforms = new Set<ProductionPlatform>(['linkedin','x','facebook','instagram']);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const bounded = (v: unknown, min: number, max: number): v is string => typeof v === 'string' && v.trim().length >= min && v.length <= max;
function safeUrl(value: unknown): value is string {
  if (!bounded(value, 8, 500)) return false;
  try { const url = new URL(value); return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password; } catch { return false; }
}
export function validateSeoContentProduction(value: unknown): {ok:true;input:ProductionInput}|{ok:false;error:string} {
  if (!record(value) || Object.keys(value).some(k=>!['topic','brief','context','platforms','internalPages','sources'].includes(k))) return {ok:false,error:'Request must contain only supported production fields.'};
  if (!record(value.topic) || Object.keys(value.topic).some(k=>!['id','title','primaryKeyword','intent','platform'].includes(k)) ||
    !bounded(value.topic.id,1,80) || !bounded(value.topic.title,2,180) || !bounded(value.topic.primaryKeyword,2,160) ||
    typeof value.topic.intent!=='string' || !intents.has(value.topic.intent as SearchIntent) ||
    typeof value.topic.platform!=='string' || !['website','linkedin','x','facebook','instagram'].includes(value.topic.platform)) return {ok:false,error:'Topic is invalid.'};
  if (!record(value.brief) || Object.keys(value.brief).some(k=>!['supportingKeywords','outline','audience','market','suggestedMetaDescription'].includes(k)) ||
    !Array.isArray(value.brief.supportingKeywords) || value.brief.supportingKeywords.length>20 || value.brief.supportingKeywords.some(x=>!bounded(x,2,160)) ||
    !Array.isArray(value.brief.outline) || value.brief.outline.length<1 || value.brief.outline.length>8 || value.brief.outline.some(x=>!bounded(x,2,120)) ||
    !bounded(value.brief.audience,1,160) || !bounded(value.brief.market,1,160) || !bounded(value.brief.suggestedMetaDescription,1,200)) return {ok:false,error:'Content brief is invalid or exceeds its limits.'};
  if (!bounded(value.context,0,4000)) return {ok:false,error:'Context must be at most 4,000 characters.'};
  if (!Array.isArray(value.platforms) || value.platforms.length>4 || value.platforms.some(p=>typeof p!=='string'||!platforms.has(p as ProductionPlatform)) || new Set(value.platforms).size!==value.platforms.length) return {ok:false,error:'Choose up to four unique social platforms.'};
  if (!Array.isArray(value.internalPages) || value.internalPages.length>30 || value.internalPages.some(p=>!record(p)||Object.keys(p).some(k=>!['url','label','topic'].includes(k))||!safeUrl(p.url)||!bounded(p.label,1,100)||!bounded(p.topic,1,160))) return {ok:false,error:'Internal pages must be bounded owner-supplied HTTP(S) records without credentials.'};
  const evidence = validateSeoClaimEvidence(value.sources ?? []);
  if (!evidence.ok) return evidence;
  return {ok:true,input:{
    topic:value.topic as unknown as ProductionInput['topic'],
    brief:value.brief as unknown as ProductionInput['brief'],
    context:value.context,
    platforms:value.platforms as ProductionPlatform[],
    internalPages:value.internalPages as ProductionInput['internalPages'],
    sources:evidence.records,
  }};
}
