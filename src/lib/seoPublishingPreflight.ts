import type { SeoContentDraft } from './seoContentProduction.ts';
export type SeoPublishingPlatform='wordpress'|'shopify'|'webflow';
export interface SeoPublishingAdapterDescriptor {
 platform:SeoPublishingPlatform;
 displayName:string;
 authModel:'oauth_or_application_password'|'oauth';
 capabilities:readonly string[];
 writeEnabled:false;
 connectionStatus:'not_connected';
}
export const SEO_PUBLISHING_ADAPTERS:readonly SeoPublishingAdapterDescriptor[]=[
 {platform:'wordpress',displayName:'WordPress',authModel:'oauth_or_application_password',capabilities:['read_site_identity','read_content_permissions','preview_content','create_draft','publish_after_owner_authorization'],writeEnabled:false,connectionStatus:'not_connected'},
 {platform:'shopify',displayName:'Shopify',authModel:'oauth',capabilities:['read_shop_identity','read_blog_permissions','preview_article','create_draft_article','publish_after_owner_authorization'],writeEnabled:false,connectionStatus:'not_connected'},
 {platform:'webflow',displayName:'Webflow CMS',authModel:'oauth',capabilities:['read_site_identity','read_collection_permissions','preview_cms_item','create_draft_item','publish_after_owner_authorization'],writeEnabled:false,connectionStatus:'not_connected'},
];
export interface SeoPublishingPreflight {
 platform:SeoPublishingPlatform;
 draftId:string;
 blockers:string[];
 checks:{ownerApproved:boolean;publicationAuthorized:boolean;qualityReviewable:boolean;allClaimsOwnerAttested:boolean;platformAdapterAvailable:boolean;platformConnected:boolean;writeCapabilityEnabled:boolean};
 allowedToDispatch:false;
 previewOnly:true;
}
export function assessSeoPublishingPreflight(draftId:string,draft:SeoContentDraft,platform:SeoPublishingPlatform):SeoPublishingPreflight {
 const adapter=SEO_PUBLISHING_ADAPTERS.find(x=>x.platform===platform);
 const blockers:string[]=[];
 const ownerApproved=draft.status==='approved_for_publishing'||draft.status==='publication_authorized';
 const publicationAuthorized=draft.status==='publication_authorized';
 const qualityReviewable=draft.qualityAssessment.readiness==='reviewable';
 const allClaimsOwnerAttested=draft.evidenceLedger.every(x=>x.verification==='owner_attested');
 const platformAdapterAvailable=!!adapter;
 const platformConnected=false;
 const writeCapabilityEnabled=false;
 if(!ownerApproved)blockers.push('Owner editorial approval is missing.');
 if(!publicationAuthorized)blockers.push('Separate publication authorization is missing.');
 if(!qualityReviewable)blockers.push('Editorial quality checks are not reviewable.');
 if(!allClaimsOwnerAttested)blockers.push('One or more claims have not been attested by the owner.');
 if(!platformAdapterAvailable)blockers.push('No adapter is registered for this platform.');
 if(!platformConnected)blockers.push('Platform connection has not been established or verified.');
 if(!writeCapabilityEnabled)blockers.push('External write capability is disabled in this engineering stage.');
 return {platform,draftId,blockers,checks:{ownerApproved,publicationAuthorized,qualityReviewable,allClaimsOwnerAttested,platformAdapterAvailable,platformConnected,writeCapabilityEnabled},allowedToDispatch:false,previewOnly:true};
}
