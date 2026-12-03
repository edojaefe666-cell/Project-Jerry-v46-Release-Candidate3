import test from 'node:test';
import assert from 'node:assert/strict';
import { produceSeoContentDraft, type ProductionInput } from './seoContentProduction.ts';
import { validateSeoContentProduction } from './seoContentProductionRequest.ts';
const input: ProductionInput = {
  topic:{id:'content-1',title:'Website design for small businesses',primaryKeyword:'small business website design',intent:'commercial' as const,platform:'website' as const},
  brief:{supportingKeywords:['business website'],outline:['Evaluation criteria','Common mistakes'],audience:'Small businesses',market:'Nigeria',suggestedMetaDescription:'A practical guide for small business website design.'},
  context:'Owner-provided service description; verify all details.',
  platforms:['linkedin','x'],
  internalPages:[{url:'https://example.com/business-website',label:'Business website services',topic:'small business website'}],
};
test('production creates structured article and requested social variants',()=>{
 const result=produceSeoContentDraft(input);
 assert.equal(result.status,'draft'); assert.equal(result.article.h1,input.topic.title);
 assert.match(result.article.markdown,/Sources and verification/);
 assert.deepEqual(result.socialVariants.map(x=>x.platform),['linkedin','x']);
 assert.equal(result.internalLinks.length,1);
 assert.equal(result.policy.published,false); assert.equal(result.policy.approved,false);
});
test('draft contains verification instructions and does not claim research was performed',()=>{
 const result=produceSeoContentDraft({...input,context:''});
 assert.match(result.article.markdown,/first-hand expertise/);
 assert.match(result.limitations.join(' '),/no live research/);
 assert.ok(result.qualityChecks.some(x=>x.includes('primary sources')));
});
test('validator accepts bounded owner input and rejects unknown fields',()=>{
 assert.equal(validateSeoContentProduction(input).ok,true);
 assert.equal(validateSeoContentProduction({...input,autoPublish:true}).ok,false);
});
test('validator rejects credentialed and non-http internal links',()=>{
 assert.equal(validateSeoContentProduction({...input,internalPages:[{url:'https://user:pass@example.com/a',label:'A',topic:'small business'}]}).ok,false);
 assert.equal(validateSeoContentProduction({...input,internalPages:[{url:'javascript:alert(1)',label:'A',topic:'small business'}]}).ok,false);
});
test('validator bounds context, platforms and outline',()=>{
 assert.equal(validateSeoContentProduction({...input,context:'x'.repeat(4001)}).ok,false);
 assert.equal(validateSeoContentProduction({...input,platforms:['linkedin','x','facebook','instagram','x']}).ok,false);
 assert.equal(validateSeoContentProduction({...input,brief:{...input.brief,outline:[]}}).ok,false);
});

test('slug generation preserves Arabic and other Unicode letters',()=>{
 const result=produceSeoContentDraft({...input,topic:{...input.topic,title:'تصميم مواقع الأعمال الصغيرة'}});
 assert.match(result.article.slug,/^تصميم-مواقع-الأعمال-الصغيرة$/);
});

test('production attaches editorial readiness and never calls an outline complete',()=>{
 const result=produceSeoContentDraft(input);
 assert.equal(result.qualityAssessment.readiness,'needs_work');
 assert.ok(result.qualityAssessment.findings.length>0);
});
