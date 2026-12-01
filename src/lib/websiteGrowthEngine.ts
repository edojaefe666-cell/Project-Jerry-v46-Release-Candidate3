/** Jerry Website, SEO and Growth Engine.
 * Produces build plans, evidence-based quality assessments and marketing drafts.
 * It does not publish sites, spend money, or guarantee search rankings.
 */
export type WebsiteKind = 'business'|'ecommerce'|'landing_page'|'blog'|'portfolio'|'web_application'|'marketplace'|'membership'|'documentation'|'custom';
export type WebsitePhase = 'discovery'|'requirements'|'architecture'|'ux_design'|'implementation'|'content'|'seo'|'security'|'testing'|'release'|'operations';
export type MarketingChannel = 'organic_search'|'content'|'email'|'social'|'paid_search'|'paid_social'|'affiliate'|'partnerships'|'marketplaces';
export interface WebsitePlan {
  id:string; name:string; kind:WebsiteKind; purpose:string; audience:string;
  phases:Array<{id:WebsitePhase; objective:string; evidenceRequired:string[]}>;
  qualityStandards:string[]; seoChecklist:string[];
  ownerPermissionRequiredForBuild:true; buildAuthorized:boolean;
  productionPublishRequiresApproval:true; productionPublishAuthorized:boolean;
  rankingGuarantee:false;
}
export interface WebsiteQualityEvidence {
  responsive:boolean; accessible:boolean; secureTransport:boolean; authAndDataBoundaries:boolean;
  performanceTested:boolean; crossBrowserTested:boolean; backupAndRecovery:boolean;
  privacyAndLegalReviewed:boolean; formsAndCheckoutTested:boolean; analyticsConsentReviewed:boolean;
}
export interface WebsiteQualityReport { score:number; passed:string[]; gaps:string[]; releaseReady:boolean; }
export type WebsiteApprovalAction = 'website_build' | 'website_publish' | 'marketing_launch';
export interface WebsiteOwnerApprovalRequest { approvalId:string; action:WebsiteApprovalAction; scope:string; }
export type WebsiteOwnerApprovalVerifier = (request:WebsiteOwnerApprovalRequest)=>boolean;
function requireVerifiedOwnerApproval(approvalId:string, action:WebsiteApprovalAction, scope:unknown, verify:WebsiteOwnerApprovalVerifier):void {
 if(typeof approvalId!=='string'||!approvalId.trim()||approvalId.length>200) throw new Error('A valid owner approval identifier is required.');
 if(typeof verify!=='function'||verify({approvalId,action,scope:JSON.stringify(scope)})!==true) throw new Error('A separately authenticated owner approval matching this exact scope is required.');
}
export interface MarketingPlan {
  id:string; product:string; audience:string; valueProposition:string;
  channels:MarketingChannel[]; campaignAssets:string[]; measurement:string[];
  budgetMinorUnits:number; paidCampaignRequiresApproval:true; launchAuthorized:boolean;
  claimsRequireEvidence:true;
}
const id=(prefix:string)=>`${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`;
const phases:Array<{id:WebsitePhase;objective:string;evidenceRequired:string[]}>= [
 {id:'discovery',objective:'Research users, market, competitors, search intent and the problem the website must solve.',evidenceRequired:['Audience and competitor research','Measurable success criteria']},
 {id:'requirements',objective:'Define complete user journeys, content, functionality, integrations and acceptance criteria.',evidenceRequired:['Reviewed requirements','Acceptance criteria']},
 {id:'architecture',objective:'Choose an appropriate stack, data model, hosting design and integration boundaries.',evidenceRequired:['Architecture decision record','Threat model and data-flow map']},
 {id:'ux_design',objective:'Create responsive layouts, navigation, interaction states and accessible design.',evidenceRequired:['Responsive design specification','Accessibility review']},
 {id:'implementation',objective:'Build the frontend, backend, database, CMS or commerce workflows and integrations.',evidenceRequired:['Versioned source code','Reproducible build']},
 {id:'content',objective:'Create useful, original, accurate content aligned to audience needs and search intent.',evidenceRequired:['Content inventory','Fact and rights review']},
 {id:'seo',objective:'Implement technical SEO, structured data, internal linking and search-friendly content.',evidenceRequired:['Technical SEO audit','Sitemap and indexing checks']},
 {id:'security',objective:'Review authentication, authorization, secrets, dependencies, privacy and abuse cases.',evidenceRequired:['Security test report','Privacy and legal review']},
 {id:'testing',objective:'Verify functionality, accessibility, performance, mobile behaviour and supported browsers.',evidenceRequired:['Automated and manual test results','Performance and accessibility results']},
 {id:'release',objective:'Prepare deployment, domain, DNS, rollback and monitoring steps; publish only after owner approval.',evidenceRequired:['Release checklist','Explicit owner publishing approval']},
 {id:'operations',objective:'Monitor uptime, errors, Core Web Vitals, search visibility, conversions and maintenance needs.',evidenceRequired:['Monitoring baseline','Maintenance and incident runbook']}
];
const seoChecklist=[
 'Search-intent and keyword research based on real audience needs',
 'Unique titles, meta descriptions and descriptive page headings',
 'Crawlable navigation, canonical URLs and clean information architecture',
 'Valid XML sitemap and correctly configured robots directives',
 'Mobile-first responsive layout and Core Web Vitals measurement',
 'Accessible semantic HTML, descriptive links and image alternatives',
 'Relevant internal links and useful, original page content',
 'Appropriate structured data validated against supported schema',
 'HTTPS, safe redirects, duplicate URL and broken-link checks',
 'Search Console or equivalent ownership verification and indexing monitoring'
];
const qualityStandards=[
 'Responsive mobile-first layouts','Accessible semantic UI and keyboard navigation',
 'Secure authentication, authorization and data handling','Fast loading and measured Core Web Vitals',
 'Cross-browser and device testing','Reliable forms, checkout and error handling',
 'Privacy, consent and applicable legal review','Backups, observability and recovery procedures',
 'Maintainable, documented and version-controlled code','Verified release and rollback evidence'
];
export function createWebsitePlan(input:{name:string;kind:WebsiteKind;purpose:string;audience:string}):WebsitePlan {
 const name=input.name.trim(),purpose=input.purpose.trim(),audience=input.audience.trim();
 if(name.length<2||name.length>120||purpose.length<12||purpose.length>2000||audience.length<5||audience.length>1000) throw new Error('Provide a valid website name, purpose and target audience.');
 if(!['business','ecommerce','landing_page','blog','portfolio','web_application','marketplace','membership','documentation','custom'].includes(input.kind)) throw new Error('Unsupported website type.');
 return {id:id('site'),name,kind:input.kind,purpose,audience,phases:phases.map(p=>({...p,evidenceRequired:[...p.evidenceRequired]})),qualityStandards:[...qualityStandards],seoChecklist:[...seoChecklist],ownerPermissionRequiredForBuild:true,buildAuthorized:false,productionPublishRequiresApproval:true,productionPublishAuthorized:false,rankingGuarantee:false};
}
export function authorizeWebsiteBuild(plan:WebsitePlan,approvalId:string,verifyApproval:WebsiteOwnerApprovalVerifier):WebsitePlan {
 requireVerifiedOwnerApproval(approvalId,'website_build',{planId:plan.id,name:plan.name,kind:plan.kind,purpose:plan.purpose,audience:plan.audience},verifyApproval);
 return {...plan,buildAuthorized:true};
}
export function authorizeWebsitePublishing(plan:WebsitePlan,approvalId:string,quality:WebsiteQualityReport,verifyApproval:WebsiteOwnerApprovalVerifier):WebsitePlan {
 if(!plan.buildAuthorized) throw new Error('Website build permission is required first.');
 if(!quality||quality.releaseReady!==true||quality.score!==100||!Array.isArray(quality.passed)||quality.passed.length!==10||!Array.isArray(quality.gaps)||quality.gaps.length!==0) throw new Error('Website must pass evidence-backed release-readiness checks before publishing.');
 requireVerifiedOwnerApproval(approvalId,'website_publish',{planId:plan.id,qualityScore:quality.score,passed:[...quality.passed].sort(),gaps:[...quality.gaps].sort()},verifyApproval);
 return {...plan,productionPublishAuthorized:true};
}
export function evaluateWebsiteQuality(e:WebsiteQualityEvidence):WebsiteQualityReport {
 const checks:Array<[keyof WebsiteQualityEvidence,string]>=[
 ['responsive','Responsive mobile and desktop layouts'],['accessible','Accessibility and keyboard navigation'],
 ['secureTransport','HTTPS and secure transport'],['authAndDataBoundaries','Authentication, authorization and data boundaries'],
 ['performanceTested','Measured performance and Core Web Vitals'],['crossBrowserTested','Cross-browser and device testing'],
 ['backupAndRecovery','Backups and recovery tested'],['privacyAndLegalReviewed','Privacy and legal review'],
 ['formsAndCheckoutTested','Forms and checkout workflows tested'],['analyticsConsentReviewed','Analytics and consent controls reviewed']
 ];
 const passed=checks.filter(([key])=>e[key]).map(([,label])=>label);
 const gaps=checks.filter(([key])=>!e[key]).map(([,label])=>label);
 return {score:Math.round(passed.length/checks.length*100),passed,gaps,releaseReady:gaps.length===0};
}
export function createMarketingPlan(input:{product:string;audience:string;valueProposition:string;channels?:MarketingChannel[]}):MarketingPlan {
 const product=input.product.trim(),audience=input.audience.trim(),valueProposition=input.valueProposition.trim();
 if(product.length<2||product.length>200||audience.length<5||audience.length>1000||valueProposition.length<12||valueProposition.length>2000) throw new Error('Product, target audience and value proposition must be complete and within safe length limits.');
 const allowed:MarketingChannel[]=['organic_search','content','email','social','paid_search','paid_social','affiliate','partnerships','marketplaces'];
 const requestedChannels=input.channels??(['organic_search','content','email','social'] as MarketingChannel[]);
 if(!Array.isArray(requestedChannels)||requestedChannels.length>allowed.length) throw new Error('Select a bounded list of supported marketing channels.');
 const channels:MarketingChannel[]=[...new Set<MarketingChannel>(requestedChannels)];
 if(!channels.length||channels.some(c=>!allowed.includes(c))) throw new Error('Select at least one supported marketing channel.');
 return {id:id('marketing'),product,audience,valueProposition,channels,campaignAssets:['Audience and competitor brief','Evidence-backed product positioning','Landing-page copy and calls to action','Channel-specific content calendar','Campaign creative and product descriptions','Conversion and attribution plan'],measurement:['Qualified visits','Lead or product-page conversion rate','Customer acquisition cost where spend is approved','Revenue and gross margin from verified records','Refunds, complaints and retention'],budgetMinorUnits:0,paidCampaignRequiresApproval:true,launchAuthorized:false,claimsRequireEvidence:true};
}
export function authorizeMarketingLaunch(plan:MarketingPlan,approvalId:string,verifyApproval:WebsiteOwnerApprovalVerifier,paidBudgetMinorUnits=0):MarketingPlan {
 if(!Number.isSafeInteger(paidBudgetMinorUnits)||paidBudgetMinorUnits<0) throw new Error('Marketing budget must be a non-negative integer in the selected currency minor units.');
 if(paidBudgetMinorUnits>0&&!plan.channels.some(c=>c==='paid_search'||c==='paid_social')) throw new Error('A paid budget requires an explicitly selected paid advertising channel.');
 requireVerifiedOwnerApproval(approvalId,'marketing_launch',{planId:plan.id,product:plan.product,audience:plan.audience,valueProposition:plan.valueProposition,channels:[...plan.channels].sort(),budgetMinorUnits:paidBudgetMinorUnits},verifyApproval);
 return {...plan,budgetMinorUnits:paidBudgetMinorUnits,launchAuthorized:true};
}
