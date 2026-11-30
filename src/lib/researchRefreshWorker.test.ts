import test from 'node:test';
import assert from 'node:assert/strict';
import { runOneOwnerResearchRefreshJob, type ResearchRefreshWorkerDependencies } from './researchRefreshWorker.ts';
import type { ClaimedResearchRefreshJob } from '../db/researchRefreshQueueStore.ts';
import type { MemoryEntry } from './types.ts';
import { buildLiveResearchReview } from './researchReviewPipeline.ts';

const job: ClaimedResearchRefreshJob = {
  id:'11111111-1111-4111-8111-111111111111',ownerUid:'owner-a',reviewId:'review-a',
  topic:'Market demand',idempotencyKey:'research-refresh-'+'a'.repeat(64),status:'leased',
  attemptCount:1,maxAttempts:4,availableAt:'2026-11-29T00:00:00.000Z',
  leaseToken:'22222222-2222-4222-8222-222222222222',leaseUntil:'2026-11-29T00:01:00.000Z',
  lastError:null,createdAt:'2026-11-29T00:00:00.000Z',updatedAt:'2026-11-29T00:00:00.000Z',
} as ClaimedResearchRefreshJob;
const priorSources = [
 {title:'A',url:'https://a.example/x',publishedDate:'2026-11-20',content:'Demand evidence alpha'},
 {title:'B',url:'https://b.example/x',publishedDate:'2026-11-21',content:'Demand evidence beta'},
];
const previous = buildLiveResearchReview({
 id:'review-a',topic:'Market demand',createdAt:'2026-11-28T00:00:00.000Z',sources:priorSources,
 candidates:[{claim:'Demand is rising.',evidence:priorSources.map(source=>({
  sourceUrl:source.url,quote:source.content,supportsClaim:true,contradictsClaim:false,relevance:0.9,
 }))}],
}).memoryEntry as MemoryEntry;
function harness(overrides: Partial<ResearchRefreshWorkerDependencies> = {}) {
 const calls:string[]=[];
 const deps:ResearchRefreshWorkerDependencies={
  workerEnabled:true,isEmergencyStopped:()=>false,
  consumeAuthorization:async({ownerUid,jobId,reviewId,topic})=>{calls.push('authorize:'+ownerUid+':'+jobId);return {id:'33333333-3333-4333-8333-333333333333',ownerUid,jobId,reviewId,topic,maxCostMicros:250000,maxOperations:3,allowedProviderIds:['tavily','model-x'],expiresAt:new Date(Date.now()+60000).toISOString(),consumedAt:new Date().toISOString()};},
  resolveOwnerEmail:async()=> 'owner@example.invalid',
  loadPreviousReviewForOwner:async(uid,id)=>{calls.push('load:'+uid+':'+id);return previous;},
  createReviewDependencies:()=>({
   beforeResearchProviderRequest:async()=>{calls.push('authorize-search');},
   reserveAuthorizedModelOperation:async()=>{calls.push('authorize-model');},
   assertProviderSpend:()=>{calls.push('spend');},
   reserveProviderOperation:async()=>{calls.push('reserve');},
   retrieveSources:async()=>{calls.push('retrieve');return [{title:'A',url:'https://a.example/x',publishedDate:'2026-11-20',content:'Demand evidence alpha'},{title:'B',url:'https://b.example/x',publishedDate:'2026-11-21',content:'Demand evidence beta'}];},
   generateClaimAnnotations:async()=>{calls.push('generate');return {provider:'test',model:'test',text:JSON.stringify({claims:[{claim:'Demand is rising.',evidence:[{sourceUrl:'https://a.example/x',quote:'Demand evidence alpha',supportsClaim:true,contradictsClaim:false,relevance:0.9},{sourceUrl:'https://b.example/x',quote:'Demand evidence beta',supportsClaim:true,contradictsClaim:false,relevance:0.9}]}]})};},
   isEmergencyStopped:()=>false,persistForOwner:async(_u,_e,entry)=>{calls.push('persist:'+entry.tags.includes('research-refresh'));return entry;},
  }),
  queue:{
   claim:async()=>job,complete:async()=>{calls.push('complete');return true;},
   fail:async(i)=>{calls.push('fail:'+i.retryable);return 'failed';},
   get:async()=>job,renew:async()=>true,
  },
  leaseMs:60000,heartbeatMs:5000,...overrides,
 };
 return {deps,calls};
}
test('disabled worker never claims or invokes dependencies',async()=>{const h=harness({workerEnabled:false});assert.deepEqual(await runOneOwnerResearchRefreshJob('owner-a',h.deps),{status:'disabled'});assert.deepEqual(h.calls,[]);});
test('emergency stop before claim prevents any queue or provider work',async()=>{const h=harness({isEmergencyStopped:()=>true});assert.deepEqual(await runOneOwnerResearchRefreshJob('owner-a',h.deps),{status:'stopped'});assert.deepEqual(h.calls,[]);});
test('owner authorization is required before loading review or calling provider',async()=>{const h=harness({consumeAuthorization:async()=>{throw new Error('Owner authorization denied.');}});const r=await runOneOwnerResearchRefreshJob('owner-a',h.deps);assert.equal(r.status,'failed');assert.equal(h.calls.some(x=>x==='load:owner-a:review-a'),false);assert.equal(h.calls.some(x=>x==='fail:false'),true);});
test('job runs through the normal owner research pipeline and completes with lease fence',async()=>{const h=harness();const r=await runOneOwnerResearchRefreshJob('owner-a',h.deps);assert.equal(r.status,'succeeded');assert.ok(h.calls.indexOf('authorize:owner-a:'+job.id)<h.calls.indexOf('load:owner-a:review-a'));assert.ok(h.calls.includes('reserve'));assert.ok(h.calls.includes('complete'));assert.ok(h.calls.includes('persist:true'));});
test('owner mismatch or missing prior review fails before provider calls',async()=>{const h=harness({loadPreviousReviewForOwner:async()=>null});const r=await runOneOwnerResearchRefreshJob('owner-a',h.deps);assert.equal(r.status,'failed');assert.equal(h.calls.includes('retrieve'),false);});
test('a claim returned for another owner is rejected before authorization',async()=>{const h=harness({queue:{claim:async()=>({...job,ownerUid:'owner-b'}),complete:async()=>true,fail:async()=> 'failed',get:async()=>job,renew:async()=>true}});const r=await runOneOwnerResearchRefreshJob('owner-a',h.deps);assert.equal(r.status,'lease_lost');assert.equal(h.calls.some(x=>x.startsWith('authorize:')),false);});
test('provider budget assertion failure never retrieves or generates sources',async()=>{const h=harness({createReviewDependencies:()=>({beforeResearchProviderRequest:async()=>{},reserveAuthorizedModelOperation:async()=>{},assertProviderSpend:()=>{throw new Error('Budget authorization denied.');},reserveProviderOperation:async()=>{},retrieveSources:async()=>{throw new Error('must not retrieve');},generateClaimAnnotations:async()=>{throw new Error('must not generate');},isEmergencyStopped:()=>false,persistForOwner:async(_u,_e,e)=>e})});const r=await runOneOwnerResearchRefreshJob('owner-a',h.deps);assert.equal(r.status,'failed');assert.equal(h.calls.includes('retrieve'),false);});
test('lease loss prevents successful completion',async()=>{const h=harness({queue:{claim:async()=>job,complete:async()=>false,fail:async()=> 'lease_lost',get:async()=>job,renew:async()=>true}});const r=await runOneOwnerResearchRefreshJob('owner-a',h.deps);assert.equal(r.status,'lease_lost');});

test('owner cancellation during retrieval aborts the pipeline before generation or persistence',async()=>{
 const h=harness({
  leaseMs:5000,heartbeatMs:1000,
  queue:{claim:async()=>job,complete:async()=>{h.calls.push('complete');return true;},fail:async()=> 'failed',get:async()=>({status:'cancelled',leaseToken:null}),renew:async()=>true},
  createReviewDependencies:(uid,email)=>({
   beforeResearchProviderRequest:async()=>{h.calls.push('authorize-search');},
   reserveAuthorizedModelOperation:async()=>{h.calls.push('authorize-model');},
   assertProviderSpend:()=>{h.calls.push('spend');},reserveProviderOperation:async()=>{h.calls.push('reserve');},
   retrieveSources:async(_topic,signal)=>new Promise(resolve=>{signal?.addEventListener('abort',()=>resolve(priorSources),{once:true});}),
   generateClaimAnnotations:async()=>{h.calls.push('generate');return {provider:'test',model:'test',text:'{}'};},
   isEmergencyStopped:()=>false,persistForOwner:async(_u,_e,entry)=>{h.calls.push('persist');return entry;},
  }),
 });
 const result=await runOneOwnerResearchRefreshJob('owner-a',h.deps);
 assert.equal(result.status,'cancelled');
 assert.equal(h.calls.includes('generate'),false);
 assert.equal(h.calls.includes('persist'),false);
});
test('authorization bound to another topic is terminally rejected before provider calls',async()=>{
 const h=harness({consumeAuthorization:async({ownerUid,jobId,reviewId,topic})=>({id:'33333333-3333-4333-8333-333333333333',ownerUid,jobId,reviewId,topic:'Different topic',maxCostMicros:250000,maxOperations:3,allowedProviderIds:['tavily','model-x'],expiresAt:new Date(Date.now()+60000).toISOString(),consumedAt:new Date().toISOString()})});
 const result=await runOneOwnerResearchRefreshJob('owner-a',h.deps);
 assert.equal(result.status,'failed');
 assert.equal(h.calls.includes('retrieve'),false);
 assert.equal(h.calls.includes('generate'),false);
 assert.ok(h.calls.includes('fail:false'));
});

test('expired or over-limit consumed authorization is rejected before provider work',async()=>{
 const h=harness({consumeAuthorization:async({ownerUid,jobId,reviewId,topic})=>({id:'33333333-3333-4333-8333-333333333333',ownerUid,jobId,reviewId,topic,maxCostMicros:250000,maxOperations:3,allowedProviderIds:['tavily','model-x'],expiresAt:'2020-01-01T00:00:00.000Z',consumedAt:new Date().toISOString()})});
 const result=await runOneOwnerResearchRefreshJob('owner-a',h.deps);
 assert.equal(result.status,'failed');
 assert.equal(h.calls.includes('retrieve'),false);
});

test('worker refuses adapters missing either exact provider reservation hook',async()=>{
 const h=harness({createReviewDependencies:()=>({
  assertProviderSpend:()=>{},reserveProviderOperation:async()=>{},retrieveSources:async()=>priorSources,
  generateClaimAnnotations:async()=>({text:'{}',provider:'test',model:'test'}),
  isEmergencyStopped:()=>false,persistForOwner:async(_u,_e,e)=>e,
 })});
 const result=await runOneOwnerResearchRefreshJob('owner-a',h.deps);
 assert.equal(result.status,'failed');
 assert.equal(h.calls.includes('retrieve'),false);
 assert.equal(h.calls.includes('generate'),false);
});
