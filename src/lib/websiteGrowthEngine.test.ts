import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeMarketingLaunch, authorizeWebsiteBuild, authorizeWebsitePublishing, createMarketingPlan, createWebsitePlan, evaluateWebsiteQuality } from './websiteGrowthEngine.ts';

test('plans a range of website types with a complete professional delivery lifecycle',()=>{
 for(const kind of ['business','ecommerce','landing_page','blog','portfolio','web_application','marketplace','membership','documentation','custom'] as const){
  const plan=createWebsitePlan({name:'Example site',kind,purpose:'Help customers discover and buy a useful service',audience:'Small businesses and independent professionals'});
  assert.equal(plan.phases.length,11); assert.equal(plan.buildAuthorized,false); assert.equal(plan.rankingGuarantee,false);
  assert.ok(plan.seoChecklist.length>=8); assert.ok(plan.qualityStandards.length>=8);
 }
});
test('website implementation requires explicit owner permission',()=>{
 const plan=createWebsitePlan({name:'Storefront',kind:'ecommerce',purpose:'Sell products to customers online',audience:'Customers seeking these products'});
 assert.throws(()=>authorizeWebsiteBuild(plan,'build-1',()=>false),/authenticated owner approval/);
 assert.throws(()=>authorizeWebsiteBuild(plan,'',()=>true),/approval identifier/);
 assert.equal(authorizeWebsiteBuild(plan,'build-1',request=>request.action==='website_build'&&request.approvalId==='build-1').buildAuthorized,true);
});
test('live publication requires build permission, release readiness and owner approval',()=>{
 const plan=createWebsitePlan({name:'Storefront',kind:'ecommerce',purpose:'Sell products to customers online',audience:'Customers seeking these products'});
 const complete=evaluateWebsiteQuality({responsive:true,accessible:true,secureTransport:true,authAndDataBoundaries:true,performanceTested:true,crossBrowserTested:true,backupAndRecovery:true,privacyAndLegalReviewed:true,formsAndCheckoutTested:true,analyticsConsentReviewed:true});
 const partial=evaluateWebsiteQuality({responsive:true,accessible:false,secureTransport:true,authAndDataBoundaries:true,performanceTested:true,crossBrowserTested:true,backupAndRecovery:true,privacyAndLegalReviewed:true,formsAndCheckoutTested:true,analyticsConsentReviewed:true});
 assert.throws(()=>authorizeWebsitePublishing(plan,'publish-1',complete,()=>true),/build permission/);
 const built=authorizeWebsiteBuild(plan,'build-1',()=>true);
 assert.throws(()=>authorizeWebsitePublishing(built,'publish-1',partial,()=>true),/release-readiness/);
 assert.throws(()=>authorizeWebsitePublishing(built,'publish-1',complete,()=>false),/authenticated owner approval/);
 assert.equal(authorizeWebsitePublishing(built,'publish-1',complete,request=>request.action==='website_publish').productionPublishAuthorized,true);
});
test('quality report exposes gaps and only marks a fully evidenced site release-ready',()=>{
 const partial=evaluateWebsiteQuality({responsive:true,accessible:true,secureTransport:true,authAndDataBoundaries:false,performanceTested:true,crossBrowserTested:false,backupAndRecovery:false,privacyAndLegalReviewed:true,formsAndCheckoutTested:true,analyticsConsentReviewed:false});
 assert.equal(partial.score,60); assert.equal(partial.releaseReady,false); assert.ok(partial.gaps.length>0);
 const complete=evaluateWebsiteQuality({responsive:true,accessible:true,secureTransport:true,authAndDataBoundaries:true,performanceTested:true,crossBrowserTested:true,backupAndRecovery:true,privacyAndLegalReviewed:true,formsAndCheckoutTested:true,analyticsConsentReviewed:true});
 assert.equal(complete.score,100); assert.equal(complete.releaseReady,true);
});
test('marketing engine prepares organic and paid promotion but never launches or spends by default',()=>{
 const plan=createMarketingPlan({product:'Jerry Templates',audience:'Small business owners',valueProposition:'Save time with reusable business automation templates',channels:['organic_search','content','paid_social']});
 assert.equal(plan.launchAuthorized,false); assert.equal(plan.budgetMinorUnits,0);
 assert.throws(()=>authorizeMarketingLaunch(plan,'campaign-1',()=>false,5000),/authenticated owner approval/);
 assert.equal(authorizeMarketingLaunch(plan,'campaign-1',request=>request.action==='marketing_launch',0).launchAuthorized,true);
 assert.equal(authorizeMarketingLaunch(plan,'campaign-1',request=>request.action==='marketing_launch',5000).budgetMinorUnits,5000);
});
test('paid budget cannot be attached to an organic-only campaign',()=>{
 const plan=createMarketingPlan({product:'Jerry Templates',audience:'Small business owners',valueProposition:'Save time with reusable business automation templates',channels:['organic_search','content']});
 assert.throws(()=>authorizeMarketingLaunch(plan,'campaign-1',()=>true,100),/paid advertising channel/);
});
test('marketing plan rejects unsupported claims inputs and incomplete briefs',()=>{
 assert.throws(()=>createMarketingPlan({product:'X',audience:'short',valueProposition:'tiny'}),/required/);
});


test('marketing briefs and channel lists enforce bounded inputs',()=>{
 assert.throws(()=>createMarketingPlan({product:'P'.repeat(201),audience:'Small business owners',valueProposition:'A meaningful value proposition for customers'}),/safe length limits/);
 assert.throws(()=>createMarketingPlan({product:'Jerry',audience:'Small business owners',valueProposition:'A meaningful value proposition for customers',channels:Array(10).fill('content') as any}),/bounded list/);
});
