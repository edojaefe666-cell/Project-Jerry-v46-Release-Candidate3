import assert from 'node:assert/strict';
import test from 'node:test';
import { runNextGscSeoProspectRefresh } from './gscSeoProspectRefreshWorker.ts';

function setup(overrides:Record<string,unknown>={}) {
  const before={id:'prospect-1',sourceType:'public_web',sourceReference:'https://example.com/pricing',
    sourceObservedAt:'2026-12-20T12:00:00.000Z',evidenceSummary:'Earlier pricing evidence.',
    confidenceScore:70,stage:'researched',contactPermissionStatus:'unknown',suppressed:false};
  const updated={...before,sourceObservedAt:'2026-12-21T12:00:00.000Z',
    evidenceSummary:'Verified HTTP 200 public-page retrieval; 64 bytes; SHA-256 '+ 'a'.repeat(64)+
      '. Extracted page text: Pricing Pricing and plans for growing teams.'};
  const item={jobId:'job-1',ownerUid:'owner-1',prospectId:'prospect-1',approvalId:'approval_123456',
    canonicalUrl:'https://example.com/pricing',requestHash:'b'.repeat(64),attemptCount:1,maxAttempts:3,leaseOwner:'worker-1'};
  let persisted={...before};
  const calls:{complete:unknown[];fail:unknown[];block:unknown[]}={complete:[],fail:[],block:[]};
  const queue={
    async claimNext(){return item;},
    async complete(...args:unknown[]){calls.complete.push(args);},
    async fail(...args:unknown[]){calls.fail.push(args);return 'retry_wait';},
    async block(...args:unknown[]){calls.block.push(args);return true;}
  };
  let reads=0;
  const repository={
    async get(){reads++;return persisted;},
    async refreshResearchEvidence(_id:string,evidence:any){persisted={...before,...evidence};return persisted;}
  };
  const dependencies={
    queue,repository,authenticatedOwnerUid:'owner-1',configuredOwnerUid:'owner-1',workerId:'worker-1',
    approvalStore:{async consumeApprovedRequest(){return true;}},
    emergencyStop:{async acquire(){return {engaged:false,signal:new AbortController().signal};}},
    resolver:{async resolveAll(){return ['8.8.8.8'];}},
    transport:{async request(){const body='<h1>Pricing</h1><p>Pricing and plans for growing teams.</p>';return {
      statusCode:200,headers:{'content-type':'text/html','content-length':String(body.length)},
      body:new Uint8Array([...body].map(c=>c.charCodeAt(0)))
    };}},
    now:()=>Date.parse('2026-12-21T12:00:00.000Z'),
    ...overrides
  };
  return {dependencies,calls};
}

test('worker claims one job, retrieves, independently reads back and completes verified evidence',async()=>{
  const h=setup();
  const result=await runNextGscSeoProspectRefresh(h.dependencies as never);
  assert.equal(result.status,'completed',JSON.stringify(result));
  assert.equal(h.calls.complete.length,1);
  assert.equal(h.calls.fail.length,0);
  assert.equal(h.calls.block.length,0);
});

test('worker blocks immediately when authenticated owner does not match configured owner',async()=>{
  const h=setup({authenticatedOwnerUid:'attacker'});
  await assert.rejects(()=>runNextGscSeoProspectRefresh(h.dependencies as never),/authenticated configured owner/);
  assert.equal(h.calls.complete.length,0);
});

test('worker blocks rather than retrying when prospect has been suppressed or advanced',async()=>{
  const h=setup();
  h.dependencies.repository={async get(){return {...{
    id:'prospect-1',sourceType:'public_web',sourceReference:'https://example.com/pricing',
    sourceObservedAt:'2026-12-20T12:00:00.000Z',evidenceSummary:'Earlier pricing evidence.',
    confidenceScore:70,stage:'researched',contactPermissionStatus:'unknown',suppressed:false
  },suppressed:true};}};
  const result=await runNextGscSeoProspectRefresh(h.dependencies as never);
  assert.equal(result.status,'blocked');
  assert.equal(h.calls.block.length,1);
  assert.equal(h.calls.fail.length,0);
});

test('worker records retryable retrieval failures with bounded retry policy',async()=>{
  const h=setup();
  h.dependencies.transport={async request(){throw new Error('temporary socket failure');}};
  const result=await runNextGscSeoProspectRefresh(h.dependencies as never);
  assert.equal(result.status,'retry_wait');
  assert.equal(h.calls.fail.length,1);
  assert.equal(h.calls.complete.length,0);
});

test('worker blocks on evidence read-back mismatch instead of retrying a possibly corrupted write',async()=>{
  const h=setup();
  let reads=0;
  h.dependencies.repository={
    async get(){
      reads++;
      if(reads<=2) return {
        id:'prospect-1',sourceType:'public_web',sourceReference:'https://example.com/pricing',
        sourceObservedAt:'2026-12-20T12:00:00.000Z',evidenceSummary:'Earlier pricing evidence.',
        confidenceScore:70,stage:'researched',contactPermissionStatus:'unknown',suppressed:false
      };
      return {
        id:'prospect-1',sourceType:'public_web',sourceReference:'https://example.com/pricing',
        sourceObservedAt:'2026-12-21T12:00:00.000Z',
        evidenceSummary:'Evidence hash is missing from persisted record.',
        confidenceScore:70,stage:'researched',contactPermissionStatus:'unknown',suppressed:false
      };
    },
    async refreshResearchEvidence(){return {
      id:'prospect-1',sourceType:'public_web',sourceReference:'https://example.com/pricing',
      sourceObservedAt:'2026-12-21T12:00:00.000Z',
      evidenceSummary:'Evidence hash is missing from persisted record.',
      confidenceScore:70,stage:'researched',contactPermissionStatus:'unknown',suppressed:false
    };}
  };
  const result=await runNextGscSeoProspectRefresh(h.dependencies as never);
  assert.equal(result.status,'blocked');
  assert.equal(h.calls.block.length,1);
  assert.equal(h.calls.fail.length,0);
});
