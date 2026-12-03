import test from 'node:test';
import assert from 'node:assert/strict';
import { produceSeoContentDraft, type ProductionInput } from './seoContentProduction.ts';
import { assessSeoContentQuality } from './seoContentQuality.ts';
const input: ProductionInput = {
 topic:{id:'qa-1',title:'A detailed guide to small business website design',primaryKeyword:'small business website design',intent:'commercial',platform:'website'},
 brief:{supportingKeywords:[],outline:['Planning a useful website','Choosing the right structure'],audience:'Small businesses',market:'Nigeria',suggestedMetaDescription:'A practical and detailed guide to small business website design.'},
 context:'',platforms:[],internalPages:[],
};
test('generated outline is correctly marked as needing substantive work',()=>{
 const draft=produceSeoContentDraft(input);
 const qa=assessSeoContentQuality(draft);
 assert.equal(qa.readiness,'needs_work');
 assert.equal(qa.checks.placeholdersRemoved,false);
 assert.equal(qa.checks.minimumBodyLengthMet,false);
 assert.ok(qa.findings.length>0);
});
test('quality assessment never labels an outline as publication-ready',()=>{
 const draft=produceSeoContentDraft(input);
 assert.notEqual(assessSeoContentQuality(draft).readiness,'reviewable');
});
\ntest('a populated evidence ledger remains unverified until owner review',()=>{\n const draft=produceSeoContentDraft({...input,sources:[{claim:'Service availability',sourceTitle:'Official page',sourceUrl:'https://example.com',publishedAt:'2026-11-20',verification:'owner_supplied_unverified'}]});\n assert.equal(draft.qualityAssessment.checks.evidenceLedgerPresent,true);\n assert.equal(draft.qualityAssessment.readiness,'needs_work');\n assert.ok(draft.qualityAssessment.findings.some(x=>x.includes('independently confirm')));\n});\n