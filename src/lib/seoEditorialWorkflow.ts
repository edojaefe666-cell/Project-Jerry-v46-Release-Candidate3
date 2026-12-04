import type { SeoContentDraft } from './seoContentProduction.ts';
export type SeoEditorialAction = 'review_requested' | 'approved_for_publishing' | 'publication_authorized';
export type SeoEditorialStatus = SeoContentDraft['status'];
export function resolveSeoEditorialTransition(status:SeoEditorialStatus,readiness:'needs_work'|'reviewable',action:SeoEditorialAction,confirmation:string):
 {ok:true;status:SeoEditorialStatus}|{ok:false;error:string} {
 if(action==='review_requested'){
  if(status!=='draft'||readiness!=='reviewable')return {ok:false,error:'Only a draft that passes editorial checks can be submitted for owner review.'};
  if(confirmation!=='REQUEST_SEO_OWNER_REVIEW')return {ok:false,error:'Explicit review request confirmation is required.'};
  return {ok:true,status:'awaiting_owner_review'};
 }
 if(action==='approved_for_publishing'){
  if(status!=='awaiting_owner_review')return {ok:false,error:'Only a draft awaiting owner review can be approved.'};
  if(confirmation!=='APPROVE_SEO_CONTENT')return {ok:false,error:'Explicit owner approval confirmation is required.'};
  return {ok:true,status:'approved_for_publishing'};
 }
 if(status!=='approved_for_publishing')return {ok:false,error:'Only an approved draft can receive publication authorization.'};
 if(confirmation!=='AUTHORIZE_SEO_PUBLICATION')return {ok:false,error:'Explicit publication authorization confirmation is required.'};
 return {ok:true,status:'publication_authorized'};
}
