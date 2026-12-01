import test from 'node:test';
import assert from 'node:assert/strict';
import {createSearchVisibilityPlan,createSocialContentPack,validatePublishingApproval,calculateGrowthReport,createWeeklyContentWorkflow,DIGITAL_GROWTH_SAFETY} from './digitalDominanceEngine.ts';
const brief={websiteUrl:'https://example.com',brand:'Example',industry:'Education',audience:'Independent adult learners worldwide',targetMarkets:['Nigeria','United Kingdom'],languages:['en','fr']};
test('plans visibility across major engines without false ranking promises',()=>{
 const p=createSearchVisibilityPlan(brief);
 assert.deepEqual(p.engines,['google','bing','duckduckgo','yahoo','brave']);
 assert.equal(p.rankingGuarantee,false);assert.ok(p.engineWorkflows.google.length>=3);
 assert.ok(p.internationalRequirements.some(x=>x.includes('hreflang')));
});
test('rejects insecure websites and incomplete briefs',()=>{
 assert.throws(()=>createSearchVisibilityPlan({...brief,websiteUrl:'http://example.com'}),/HTTPS/);
 assert.throws(()=>createSearchVisibilityPlan({...brief,audience:'x'}),/complete/);
});
test('creates distinct native content for each social platform',()=>{
 const pack=createSocialContentPack({campaign:'Launch',sourceIdea:'Explain how a useful product saves customers time and effort.',
 variants:[
 {platform:'instagram',format:'carousel',hook:'A smarter way to save time',body:'Swipe through these practical steps and see how the workflow removes repetitive work.',callToAction:'Save this guide',hashtags:['#productivity']},
 {platform:'tiktok',format:'vertical video',hook:'Stop repeating this task',body:'Watch this quick demonstration of a faster workflow and the result it creates.',callToAction:'Try the workflow',hashtags:['#workflow']}
 ]});
 assert.equal(pack.duplicateFree,true);assert.equal(pack.requiresOwnerApprovalForPublishing,true);
});
test('rejects duplicate copy and duplicate platform entries',()=>{
 const v={platform:'facebook' as const,format:'post',hook:'A useful customer insight',body:'This is a sufficiently detailed example post for the target audience.',callToAction:'Learn more',hashtags:[]};
 assert.throws(()=>createSocialContentPack({campaign:'Launch',sourceIdea:'A meaningful campaign source idea for customers.',variants:[v,{...v,platform:'instagram'}]}),/Duplicate content/);
 assert.throws(()=>createSocialContentPack({campaign:'Launch',sourceIdea:'A meaningful campaign source idea for customers.',variants:[v,{...v}]}),/each supported/);
});
test('publishing requires approval bound to the exact scope',()=>{
 assert.throws(()=>validatePublishingApproval({approved:false,scope:'instagram',approvalId:''},'instagram'),/owner approval/);
 assert.throws(()=>validatePublishingApproval({approved:true,scope:'all channels',approvalId:'a1'},'instagram'),/owner approval/);
 assert.doesNotThrow(()=>validatePublishingApproval({approved:true,scope:'instagram',approvalId:'a1'},'instagram'));
});
test('reports valid conversion metrics and rejects impossible counts',()=>{
 const r=calculateGrowthReport({impressions:1000,clicks:100,sessions:80,conversions:8,qualifiedLeads:4,verifiedRevenue:120,currency:'USD'});
 assert.equal(r.clickThroughRate,10);assert.equal(r.conversionRate,10);assert.equal(r.leadRate,5);assert.equal(r.revenuePerSession,1.5);
 assert.throws(()=>calculateGrowthReport({impressions:1,clicks:2,sessions:1,conversions:0,qualifiedLeads:0,verifiedRevenue:0,currency:'USD'}),/consistent/);
});
test('creates a seven-day content and measurement workflow',()=>{
 assert.equal(createWeeklyContentWorkflow().length,7);
 assert.equal(DIGITAL_GROWTH_SAFETY.noRankingGuarantees,true);
 assert.equal(DIGITAL_GROWTH_SAFETY.paidBudgetDefaultMinorUnits,0);
});
