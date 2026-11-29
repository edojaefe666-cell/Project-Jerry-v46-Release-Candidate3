import test from 'node:test';
import assert from 'node:assert/strict';
import {createResearchRefreshAuthorization,consumeResearchRefreshAuthorization,revokeResearchRefreshAuthorization} from './researchRefreshAuthorizationStore.ts';
const input={ownerUid:'owner-a',jobId:'11111111-1111-4111-8111-111111111111',reviewId:'review-a',topic:'Market demand',maxCostMicros:250000,maxOperations:2,allowedProviderIds:['tavily','model-x'],expiresAt:new Date(Date.now()+3600000).toISOString()};
function fake(responses:unknown[][]){const calls:Array<{sql:string;values:unknown[]}>=[];return {calls,query:async(sql:string,values:unknown[])=>{calls.push({sql,values});return {rows:responses.shift()??[]};}};}
test('creates one authorization bound to owner and exact queued job scope',async()=>{const db=fake([[{id:'auth-id',created_at:new Date().toISOString()}]]);const r=await createResearchRefreshAuthorization(input,db);assert.equal(r.id,'auth-id');assert.equal(db.calls[0].values[1],'owner-a');assert.equal(db.calls[0].values[2],input.jobId);assert.match(db.calls[0].sql,/ON CONFLICT\(owner_uid,job_id\) DO NOTHING/);});
test('rejects duplicate or invalid provider/cost scopes',async()=>{await assert.rejects(()=>createResearchRefreshAuthorization({...input,maxCostMicros:-1},fake([])),/scope/);await assert.rejects(()=>createResearchRefreshAuthorization({...input,allowedProviderIds:['tavily','tavily']},fake([])),/scope/);await assert.rejects(()=>createResearchRefreshAuthorization(input,fake([])),/already exists/);});
test('consumes authorization once for exact owner, job, review and normalized topic',async()=>{const db=fake([[{id:'auth-id',owner_uid:'owner-a',job_id:input.jobId,review_id:'review-a',max_cost_micros:'250000',max_operations:2,allowed_provider_ids:['model-x','tavily'],expires_at:input.expiresAt,consumed_at:new Date().toISOString()}]]);const r=await consumeResearchRefreshAuthorization({ownerUid:'owner-a',jobId:input.jobId,reviewId:'review-a',topic:'  MARKET   DEMAND '},db);assert.equal(r?.maxCostMicros,250000);assert.deepEqual(r?.allowedProviderIds,['model-x','tavily']);assert.match(db.calls[0].sql,/status='active' AND expires_at>now\(\)/);assert.equal(db.calls[0].values[0],'owner-a');});
test('mismatched or expired authorization returns null and cannot be reused',async()=>{const db=fake([]);assert.equal(await consumeResearchRefreshAuthorization({ownerUid:'owner-b',jobId:input.jobId,reviewId:'review-a',topic:input.topic},db),null);assert.match(db.calls[0].sql,/owner_uid=\$1 AND job_id=\$2 AND review_id=\$3/);});
test('revocation is owner scoped and only affects active grant',async()=>{const db=fake([[{id:'auth-id'}]]);assert.equal(await revokeResearchRefreshAuthorization({ownerUid:'owner-a',jobId:input.jobId},db),true);assert.match(db.calls[0].sql,/owner_uid=\$1 AND job_id=\$2 AND status='active'/);});

test('provider reservation enforces allowlist, operation count and cumulative cost atomically',async()=>{
 const {reserveAuthorizedResearchRefreshOperation}=await import('./researchRefreshAuthorizationStore.ts');
 const db=fake([[{reserved_cost_micros:'100000',reserved_operations:1}]]);
 const r=await reserveAuthorizedResearchRefreshOperation({authorizationId:'33333333-3333-4333-8333-333333333333',ownerUid:'owner-a',jobId:input.jobId,providerId:'tavily',estimatedCostMicros:100000},db);
 assert.deepEqual(r,{reservedCostMicros:100000,reservedOperations:1});
 assert.match(db.calls[0].sql,/allowed_provider_ids \? \$4/);
 assert.match(db.calls[0].sql,/reserved_cost_micros <= max_cost_micros-\$5/);
 assert.match(db.calls[0].sql,/reserved_operations<max_operations/);
});
test('provider reservation rejects an unapproved provider or invalid cost before database access',async()=>{
 const {reserveAuthorizedResearchRefreshOperation}=await import('./researchRefreshAuthorizationStore.ts');
 const db=fake([]);
 await assert.rejects(()=>reserveAuthorizedResearchRefreshOperation({authorizationId:'bad',ownerUid:'owner-a',jobId:input.jobId,providerId:'tavily',estimatedCostMicros:0},db),/invalid/);
 assert.equal(db.calls.length,0);
});
