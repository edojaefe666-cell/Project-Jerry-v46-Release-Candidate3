import test from 'node:test';
import assert from 'node:assert/strict';
import { createMultiPropertyGrowthPlans, createPortfolioReport, MULTI_PROPERTY_GROWTH_GUARDRAILS, type GrowthProperty } from './digitalDominancePortfolio.ts';

const property=(id:string,url:string,currency='USD'):GrowthProperty=>({
 propertyId:id,
 brief:{websiteUrl:url,brand:id,industry:'Education',audience:'Independent learners and working professionals',targetMarkets:['Nigeria','United Kingdom'],languages:['en']},
 authorization:{status:'owner_verified',approvalId:'owner-approval-'+id,approvedScope:'digital-growth:manage-property'},
 enabledSocialPlatforms:['instagram','youtube']
});

test('creates isolated plans for multiple authorized websites',()=>{
 const plans=createMultiPropertyGrowthPlans([property('brand-one','https://one.example'),property('brand-two','https://two.example')]);
 assert.equal(plans.length,2);
 assert.notEqual(plans[0].propertyId,plans[1].propertyId);
 assert.equal(plans[0].publishingEnabled,false);
 assert.equal(plans[1].paidBudgetMinorUnits,0);
});

test('rejects missing or insufficient per-property authorization',()=>{
 const p=property('brand-one','https://one.example');
 assert.throws(()=>createMultiPropertyGrowthPlans([{...p,authorization:{status:'owner_verified',approvalId:'',approvedScope:'digital-growth:manage-property'}}]),/authorization/);
 assert.throws(()=>createMultiPropertyGrowthPlans([{...p,authorization:{...p.authorization,approvedScope:'read-only'}}]),/Authorization must explicitly/);
});

test('rejects duplicate IDs, duplicate origins and insecure sites',()=>{
 assert.throws(()=>createMultiPropertyGrowthPlans([property('same-id','https://one.example'),property('same-id','https://two.example')]),/Duplicate property ID/);
 assert.throws(()=>createMultiPropertyGrowthPlans([property('brand-one','https://one.example/path'),property('brand-two','https://one.example/other')]),/Duplicate canonical website origin/);
 assert.throws(()=>createMultiPropertyGrowthPlans([property('brand-one','http://one.example')]),/HTTPS/);\n const invalid=property('brand-three','https://three.example');\n invalid.enabledSocialPlatforms=['unknown' as never];\n assert.throws(()=>createMultiPropertyGrowthPlans([invalid]),/Social platform permissions/);
});

test('reports keep currencies separate and prohibit duplicate property rows',()=>{
 const report=createPortfolioReport([
  {propertyId:'brand-one',measurement:{impressions:100,clicks:10,sessions:8,conversions:2,qualifiedLeads:1,verifiedRevenue:25,currency:'USD'}},
  {propertyId:'brand-two',measurement:{impressions:200,clicks:20,sessions:15,conversions:3,qualifiedLeads:2,verifiedRevenue:3000,currency:'NGN'}}
 ]);
 assert.equal(report.propertyReports.length,2);
 assert.deepEqual(report.currencyTotals.map(x=>x.currency),['NGN','USD']);
 assert.equal(report.currencyTotals.reduce((n,x)=>n+x.verifiedRevenue,0),3025);
 assert.throws(()=>createPortfolioReport([
  {propertyId:'brand-one',measurement:{impressions:1,clicks:0,sessions:0,conversions:0,qualifiedLeads:0,verifiedRevenue:0,currency:'USD'}},
  {propertyId:'brand-one',measurement:{impressions:1,clicks:0,sessions:0,conversions:0,qualifiedLeads:0,verifiedRevenue:0,currency:'USD'}}
 ]),/only once/);
});

test('portfolio defaults keep publishing and spend disabled',()=>{
 assert.equal(MULTI_PROPERTY_GROWTH_GUARDRAILS.publishingDisabledByDefault,true);
 assert.equal(MULTI_PROPERTY_GROWTH_GUARDRAILS.paidBudgetMinorUnits,0);
 assert.equal(MULTI_PROPERTY_GROWTH_GUARDRAILS.noAutomaticCurrencyConversion,true);
});
