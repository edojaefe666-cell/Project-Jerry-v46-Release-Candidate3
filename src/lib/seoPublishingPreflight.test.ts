import test from 'node:test';
import assert from 'node:assert/strict';
import { assessSeoPublishingPreflight, SEO_PUBLISHING_ADAPTERS } from './seoPublishingPreflight.ts';
import type { SeoContentDraft } from './seoContentProduction.ts';
const draft={status:'publication_authorized',qualityAssessment:{readiness:'reviewable'},evidenceLedger:[{verification:'owner_attested'}]} as unknown as SeoContentDraft;
test('publishing adapter catalog is read-only and disconnected by default',()=>{
 assert.deepEqual(SEO_PUBLISHING_ADAPTERS.map(x=>x.platform),['wordpress','shopify','webflow']);
 assert.ok(SEO_PUBLISHING_ADAPTERS.every(x=>x.writeEnabled===false&&x.connectionStatus==='not_connected'));
});
test('preflight never dispatches, even when owner authorization and evidence gates pass',()=>{
 const result=assessSeoPublishingPreflight('draft-1',draft,'wordpress');
 assert.equal(result.checks.publicationAuthorized,true);
 assert.equal(result.checks.allClaimsOwnerAttested,true);
 assert.equal(result.allowedToDispatch,false);
 assert.equal(result.previewOnly,true);
 assert.ok(result.blockers.some(x=>x.includes('connection')));
 assert.ok(result.blockers.some(x=>x.includes('write capability')));
});
test('missing approval or claim attestations block readiness',()=>{
 const result=assessSeoPublishingPreflight('draft-2',{...draft,status:'draft',evidenceLedger:[{verification:'owner_supplied_unverified'}]} as unknown as SeoContentDraft,'webflow');
 assert.equal(result.checks.ownerApproved,false);
 assert.equal(result.checks.allClaimsOwnerAttested,false);
 assert.ok(result.blockers.length>=6);
});
