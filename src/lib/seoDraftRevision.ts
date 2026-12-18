import type { SeoContentDraft } from './seoContentProduction.ts';
import { assessSeoContentQuality } from './seoContentQuality.ts';
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,min:number,max:number):v is string=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
/** Only editable article copy is accepted; policy, evidence and publication flags remain server-controlled. */
export function validateSeoDraftRevision(current:SeoContentDraft,value:unknown):
 {ok:true;draft:SeoContentDraft}|{ok:false;error:string} {
 if(!isRecord(value)||Object.keys(value).some(k=>k!=='article')) return {ok:false,error:'Revision accepts only article content fields.'};
 const article=value.article;
 if(!isRecord(article)||Object.keys(article).some(k=>!['title','h1','slug','metaTitle','metaDescription','markdown'].includes(k))||
 !text(article.title,2,180)||!text(article.h1,2,180)||!text(article.slug,1,100)||!text(article.metaTitle,1,100)||
 !text(article.metaDescription,1,300)||!text(article.markdown,1,50000)) return {ok:false,error:'Article revision fields are invalid or exceed their limits.'};
 const draft:SeoContentDraft={...current,status:'draft',article:{
  title:article.title.trim(),h1:article.h1.trim(),slug:article.slug.trim(),
  metaTitle:article.metaTitle.trim(),metaDescription:article.metaDescription.trim(),markdown:article.markdown,
 }};
 return {ok:true,draft:{...draft,qualityAssessment:assessSeoContentQuality(draft)}};
}
