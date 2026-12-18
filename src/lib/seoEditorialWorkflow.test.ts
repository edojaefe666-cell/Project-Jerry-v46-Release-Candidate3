import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSeoEditorialTransition } from './seoEditorialWorkflow.ts';
test('requires editorial readiness and exact owner confirmation before review',()=>{
 assert.equal(resolveSeoEditorialTransition('draft','needs_work','review_requested','REQUEST_SEO_OWNER_REVIEW').ok,false);
 assert.equal(resolveSeoEditorialTransition('draft','reviewable','review_requested','wrong').ok,false);
 assert.deepEqual(resolveSeoEditorialTransition('draft','reviewable','review_requested','REQUEST_SEO_OWNER_REVIEW'),{ok:true,status:'awaiting_owner_review'});
});
test('approval and publication authorization are sequential and distinct',()=>{
 assert.equal(resolveSeoEditorialTransition('draft','reviewable','approved_for_publishing','APPROVE_SEO_CONTENT').ok,false);
 assert.deepEqual(resolveSeoEditorialTransition('awaiting_owner_review','reviewable','approved_for_publishing','APPROVE_SEO_CONTENT'),{ok:true,status:'approved_for_publishing'});
 assert.deepEqual(resolveSeoEditorialTransition('approved_for_publishing','reviewable','publication_authorized','AUTHORIZE_SEO_PUBLICATION'),{ok:true,status:'publication_authorized'});
});
test('publication authorization never marks content published',()=>{
 const result=resolveSeoEditorialTransition('approved_for_publishing','reviewable','publication_authorized','AUTHORIZE_SEO_PUBLICATION');
 assert.equal(result.ok,true);
 if(result.ok)assert.equal(result.status,'publication_authorized');
});
