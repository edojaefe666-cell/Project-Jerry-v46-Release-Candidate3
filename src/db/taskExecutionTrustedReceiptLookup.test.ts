import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupAndRecordTrustedProviderReceipt } from './taskExecutionTrustedReceiptLookup.ts';
import { TaskExecutionReceiptLookupProviderRegistry } from './taskExecutionReceiptLookupProviderRegistry.ts';
import type { Pool } from 'pg';

const executionId='123e4567-e89b-42d3-a456-426614174000';
const ownerUid='owner-1';
const action='outgoing_payment';
const idempotencyKey='idem-123';
const receipt={
  schemaVersion:1 as const,providerName:'trusted-provider',keyId:'key-1',
  receiptId:'receipt-1',executionId,idempotencyKey,action,
  outcome:'not_found' as const,externalReference:null,
  issuedAt:'2026-11-29T12:00:00.000Z',expiresAt:'2026-11-29T12:05:00.000Z',
};
function database(status='reconciliation_required') {
  const calls:Array<{sql:string;values:unknown[]}>=[];
  const pool={query:async(sql:string,values:unknown[])=>{
    calls.push({sql,values});
    return {rowCount:1,rows:[{executionId,idempotencyKey,action,status,externalReference:null}]};
  }};
  return {pool:pool as unknown as Pool,calls};
}
const signal=()=>new AbortController().signal;

test('receipt lookup does not call any adapter when registry is empty',async()=>{
  const db=database();let resolved=0;
  const result=await lookupAndRecordTrustedProviderReceipt({
    ownerUid,executionId,signal:signal(),database:db.pool,withLease:async work=>work(),
    providerRegistry:new TaskExecutionReceiptLookupProviderRegistry(),
    resolveProvider:async()=>{resolved++;return 'trusted-provider';},
  });
  assert.deepEqual(result,{status:'provider_not_configured'});
  assert.equal(resolved,1);
  assert.equal(db.calls.length,1);
});

test('emergency stop lease failure blocks all provider lookup attempts',async()=>{
  const db=database();let adapterCalls=0;
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  registry.register({name:'trusted-provider',actions:[action],provider:{
    lookupReceipt:async()=>{adapterCalls++;return null;},
  }});
  await assert.rejects(lookupAndRecordTrustedProviderReceipt({
    ownerUid,executionId,signal:signal(),database:db.pool,providerRegistry:registry,
    resolveProvider:async()=> 'trusted-provider',
    withLease:async()=>{throw new Error('Jerry shared emergency stop is engaged.');},
  }),/emergency stop is engaged/);
  assert.equal(adapterCalls,0);
  assert.equal(db.calls.length,0);
});

test('receipt lookup is restricted to quarantined executions',async()=>{
  const db=database('succeeded');
  await assert.rejects(lookupAndRecordTrustedProviderReceipt({
    ownerUid,executionId,signal:signal(),database:db.pool,withLease:async work=>work(),
    providerRegistry:new TaskExecutionReceiptLookupProviderRegistry(),
    resolveProvider:async()=> 'trusted-provider',
  }),/only for quarantined executions/);
});

test('read-only adapter receives the existing execution identity and missing receipt stays evidence-free',async()=>{
  const db=database();let request:unknown;let recorded=0;
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  registry.register({name:'trusted-provider',actions:[action],provider:{
    lookupReceipt:async(value)=>{request=value;return null;},
  }});
  const result=await lookupAndRecordTrustedProviderReceipt({
    ownerUid,executionId,signal:signal(),database:db.pool,withLease:async work=>work(),providerRegistry:registry,
    resolveProvider:async()=> 'trusted-provider',
    record:async()=>{recorded++;throw new Error('must not record');},
  });
  assert.deepEqual(result,{status:'receipt_not_found',providerName:'trusted-provider'});
  const captured=request as {executionId:string;idempotencyKey:string;action:string;signal:AbortSignal};
  assert.equal(captured.executionId,executionId);
  assert.equal(captured.idempotencyKey,idempotencyKey);
  assert.equal(captured.action,action);
  assert.equal(captured.signal instanceof AbortSignal,true);
  assert.equal(recorded,0);
});

test('adapter receipt identity mismatch is rejected before trusted receipt storage',async()=>{
  const db=database();let recorded=0;
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  registry.register({name:'trusted-provider',actions:[action],provider:{
    lookupReceipt:async()=>({receipt:{...receipt,executionId:'123e4567-e89b-42d3-a456-426614174001'},signatureHex:'a'.repeat(128)}),
  }});
  await assert.rejects(lookupAndRecordTrustedProviderReceipt({
    ownerUid,executionId,signal:signal(),database:db.pool,withLease:async work=>work(),providerRegistry:registry,
    resolveProvider:async()=> 'trusted-provider',
    record:async()=>{recorded++;throw new Error('must not record');},
  }),/does not match the trusted provider and execution/);
  assert.equal(recorded,0);
});

test('matching signed receipt flows through immutable verifier/store without task execution',async()=>{
  const db=database();let captured:unknown;let calls=0;
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  registry.register({name:'trusted-provider',actions:[action],provider:{
    lookupReceipt:async request=>{calls++;return {receipt,signatureHex:'b'.repeat(128)};},
  }});
  const record={record:{trustedReceiptId:'receipt-row',executionId}};
  const result=await lookupAndRecordTrustedProviderReceipt({
    ownerUid,executionId,signal:signal(),database:db.pool,withLease:async work=>work(),providerRegistry:registry,
    resolveProvider:async()=> 'trusted-provider',
    loadKeys:async()=>({} as never),
    record:(async (input:{expectedProviderName:string;receipt:typeof receipt})=>{captured=input;return record as never;}) as never,
  });
  assert.equal(result.status,'verified_and_recorded');
  assert.equal(calls,1);
  assert.equal((captured as {expectedProviderName:string}).expectedProviderName,'trusted-provider');
  assert.equal((captured as {receipt:typeof receipt}).receipt.executionId,executionId);
  assert.equal(db.calls.length,1);
});


test('an adapter that ignores AbortSignal cannot hold lookup open after cancellation',async()=>{
  const db=database();let adapterCalls=0;
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  registry.register({name:'trusted-provider',actions:[action],provider:{
    lookupReceipt:async()=>{adapterCalls++;return await new Promise<null>(()=>{});},
  }});
  const controller=new AbortController();
  const pending=lookupAndRecordTrustedProviderReceipt({
    ownerUid,executionId,signal:controller.signal,database:db.pool,
    withLease:async work=>work(),providerRegistry:registry,
    resolveProvider:async()=> 'trusted-provider',
  });
  await new Promise(resolve=>setImmediate(resolve));
  controller.abort();
  await assert.rejects(pending,/cancelled or timed out/);
  assert.equal(adapterCalls,1);
});

test('cancellation while loading trusted keys prevents receipt persistence',async()=>{
  const db=database();let releaseKeys:(()=>void)|undefined;let recorded=0;
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  registry.register({name:'trusted-provider',actions:[action],provider:{
    lookupReceipt:async()=>({receipt,signatureHex:'c'.repeat(128)}),
  }});
  const controller=new AbortController();
  const pending=lookupAndRecordTrustedProviderReceipt({
    ownerUid,executionId,signal:controller.signal,database:db.pool,
    withLease:async work=>work(),providerRegistry:registry,
    resolveProvider:async()=> 'trusted-provider',
    loadKeys:()=>new Promise(resolve=>{releaseKeys=()=>resolve({} as never);}),
    record:async()=>{recorded++;throw new Error('receipt must not be persisted after cancellation');},
  });
  while(!releaseKeys) await new Promise(resolve=>setImmediate(resolve));
  controller.abort();
  await assert.rejects(pending,/cancelled or timed out/);
  releaseKeys();
  assert.equal(recorded,0);
});

test('an already-aborted lookup never calls the provider adapter',async()=>{
  const db=database();let adapterCalls=0;
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  registry.register({name:'trusted-provider',actions:[action],provider:{
    lookupReceipt:async()=>{adapterCalls++;return null;},
  }});
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(lookupAndRecordTrustedProviderReceipt({
    ownerUid,executionId,signal:controller.signal,database:db.pool,
    withLease:async work=>work(),providerRegistry:registry,
    resolveProvider:async()=> 'trusted-provider',
  }),/cancelled before the provider request started/);
  assert.equal(adapterCalls,0);
});
