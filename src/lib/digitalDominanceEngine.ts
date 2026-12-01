/**
 * Jerry Digital Visibility & Growth Engine.
 * Plans measurable search and social growth without ranking promises or
 * unauthorized publication, customer contact, tracking, or advertising spend.
 */
export type SearchEngine = 'google'|'bing'|'duckduckgo'|'yahoo'|'brave';
export type SocialPlatform = 'facebook'|'instagram'|'tiktok'|'youtube'|'linkedin'|'x'|'pinterest';
export interface GrowthBrief {
  websiteUrl:string; brand:string; industry:string; audience:string;
  targetMarkets:string[]; languages:string[]; competitors?:string[];
}
export interface SearchVisibilityPlan {
  engines:SearchEngine[];
  foundations:string[];
  engineWorkflows:Record<SearchEngine,string[]>;
  localSearchEligible:boolean;
  internationalRequirements:string[];
  rankingGuarantee:false;
}
export interface SocialPostVariant {
  platform:SocialPlatform; format:string; hook:string; body:string;
  callToAction:string; hashtags:string[];
}
export interface SocialContentPack {
  campaign:string; sourceIdea:string; variants:SocialPostVariant[];
  duplicateFree:boolean; requiresOwnerApprovalForPublishing:true;
}
export interface GrowthMeasurement {
  impressions:number; clicks:number; sessions:number; conversions:number;
  qualifiedLeads:number; verifiedRevenue:number; currency:string;
}
export interface GrowthReport {
  clickThroughRate:number; conversionRate:number; leadRate:number;
  revenuePerSession:number; notes:string[];
}
export interface PublishingApproval {
  approved:boolean; scope:string; approvalId:string;
}
const SEARCH_ENGINES:SearchEngine[]=['google','bing','duckduckgo','yahoo','brave'];
const SOCIAL_PLATFORMS:SocialPlatform[]=['facebook','instagram','tiktok','youtube','linkedin','x','pinterest'];
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
function validateBrief(b:GrowthBrief):void {
  let u:URL;
  try{u=new URL(b.websiteUrl)}catch{throw new Error('A valid absolute website URL is required.');}
  if(u.protocol!=='https:')throw new Error('The public website must use HTTPS before a growth launch.');
  if(text(b.brand).length<2||text(b.brand).length>120||text(b.industry).length<2||
     text(b.audience).length<8||!Array.isArray(b.targetMarkets)||!b.targetMarkets.length||
     b.targetMarkets.length>30||!Array.isArray(b.languages)||!b.languages.length||b.languages.length>20)
    throw new Error('Provide a complete brand, industry, audience, target-market and language brief.');
}
export function createSearchVisibilityPlan(b:GrowthBrief):SearchVisibilityPlan {
  validateBrief(b);
  const engineWorkflows:Record<SearchEngine,string[]> = {
    google:['Verify site ownership in Google Search Console','Submit and monitor XML sitemap','Inspect representative URLs and indexing exclusions','Monitor queries, impressions, clicks, CTR and Core Web Vitals'],
    bing:['Verify site in Bing Webmaster Tools','Submit sitemap and use supported URL inspection/submission tools','Monitor crawl issues, queries and backlinks'],
    duckduckgo:['Make pages crawlable and technically accessible','Monitor upstream discovery sources; do not promise a separate universal submission route'],
    yahoo:['Maintain Bing-compatible crawlability and indexing foundations','Check Yahoo search visibility without assuming an independent index submission system'],
    brave:['Maintain crawlable pages, clear canonicals and useful original content','Monitor available Brave search visibility and referral analytics']
  };
  return {
    engines:[...SEARCH_ENGINES],
    foundations:['Search-intent research and keyword-to-page mapping','Unique helpful page titles, descriptions and headings','XML sitemap, robots.txt and index/noindex governance','Canonical URLs, redirects, crawl budget and broken-link checks','Mobile-first performance and Core Web Vitals','Semantic accessible HTML, image alt text and video metadata','Original expert content, internal links and topical coverage','Valid relevant Schema.org structured data','HTTPS, secure hosting and privacy-respecting analytics','Quality backlink acquisition through genuine value and outreach'],
    engineWorkflows,
    localSearchEligible:false,
    internationalRequirements:['Country and language keyword research','Human-reviewed localized content, not machine-spun doorway pages','Correct hreflang annotations and reciprocal language URLs','Consistent country-specific currency, shipping, contact and legal details','Separate market performance reporting'],
    rankingGuarantee:false
  };
}
function normalize(s:string):string{return s.toLocaleLowerCase().normalize('NFKC').replace(/https?:\\/\\/\\S+/g,' ').replace(/[^\\p{L}\\p{N}]+/gu,' ').trim().replace(/\\s+/g,' ');}
export function createSocialContentPack(input:{campaign:string;sourceIdea:string;variants:SocialPostVariant[]}):SocialContentPack {
  const campaign=text(input.campaign),sourceIdea=text(input.sourceIdea),variants=input.variants;
  if(campaign.length<3||sourceIdea.length<20||!Array.isArray(variants)||variants.length<2||variants.length>SOCIAL_PLATFORMS.length)
    throw new Error('A campaign needs a clear idea and at least two platform-specific variants.');
  const seen=new Set<string>(),platforms=new Set<SocialPlatform>();
  for(const v of variants){
    if(!SOCIAL_PLATFORMS.includes(v.platform)||platforms.has(v.platform))throw new Error('Use each supported social platform at most once.');
    platforms.add(v.platform);
    if(text(v.hook).length<8||text(v.body).length<20||text(v.callToAction).length<3||!Array.isArray(v.hashtags)||v.hashtags.length>15)
      throw new Error('Each platform variant needs a meaningful hook, body, call to action and bounded hashtags.');
    const fingerprint=normalize(v.hook+' '+v.body+' '+v.callToAction);
    if(!fingerprint||seen.has(fingerprint))throw new Error('Duplicate content detected: rewrite the platform variant for its audience and format.');
    seen.add(fingerprint);
  }
  return {campaign,sourceIdea,variants:variants.map(v=>({...v,hashtags:[...v.hashtags]})),duplicateFree:true,requiresOwnerApprovalForPublishing:true};
}
export function validatePublishingApproval(approval:PublishingApproval,expectedScope:string):void {
  if(!approval||approval.approved!==true||!text(approval.approvalId)||text(approval.scope)!==expectedScope)
    throw new Error('A separately authenticated owner approval for this exact publishing scope is required.');
}
export function calculateGrowthReport(m:GrowthMeasurement):GrowthReport {
  const fields=[m.impressions,m.clicks,m.sessions,m.conversions,m.qualifiedLeads,m.verifiedRevenue];
  if(fields.some(v=>!Number.isFinite(v)||v<0)||m.clicks>m.impressions||m.conversions>m.sessions||
     m.qualifiedLeads>m.conversions||! /^[A-Z]{3}$/.test(m.currency))
    throw new Error('Growth metrics must be non-negative, internally consistent and use an ISO currency code.');
  const rate=(n:number,d:number)=>d?Number((n/d*100).toFixed(2)):0;
  return {clickThroughRate:rate(m.clicks,m.impressions),conversionRate:rate(m.conversions,m.sessions),
    leadRate:rate(m.qualifiedLeads,m.sessions),revenuePerSession:m.sessions?Number((m.verifiedRevenue/m.sessions).toFixed(2)):0,
    notes:['Compare equivalent date ranges and markets.','Revenue must come from verified business records.',
      'Do not treat impressions, followers or estimated rankings as revenue.','Investigate changes before attributing causality.']};
}
export function createWeeklyContentWorkflow():Array<{day:number;objective:string;formats:string[]}> {
  return [
    {day:1,objective:'Answer a high-intent customer question',formats:['search article','short video']},
    {day:2,objective:'Demonstrate the product or service in use',formats:['vertical video','story']},
    {day:3,objective:'Publish proof, expertise or a useful case study',formats:['case study','carousel']},
    {day:4,objective:'Address an objection with evidence',formats:['FAQ','short video']},
    {day:5,objective:'Build community through genuine interaction',formats:['poll','community post']},
    {day:6,objective:'Repurpose the strongest insight in a native format',formats:['platform-native remix','newsletter excerpt']},
    {day:7,objective:'Review analytics and plan the next experiment',formats:['performance review','next-week brief']}
  ];
}
export const DIGITAL_GROWTH_SAFETY = {
  noRankingGuarantees:true, noFakeReviewsOrEngagement:true, noPurchasedLinks:true,
  noCloakingOrDoorwayPages:true, noUnapprovedPublishing:true, noUnapprovedCustomerContact:true,
  paidBudgetDefaultMinorUnits:0, ownerApprovalRequiredForPaidCampaigns:true,
  analyticsMustRespectConsentAndApplicablePrivacyLaw:true
} as const;
