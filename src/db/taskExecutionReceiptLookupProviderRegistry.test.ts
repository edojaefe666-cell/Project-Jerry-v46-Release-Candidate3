import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskExecutionReceiptLookupProviderRegistry } from './taskExecutionReceiptLookupProviderRegistry.ts';

test('receipt lookup registry is empty and resolves no provider by default',()=>{
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  assert.deepEqual(registry.listNames(),[]);
  assert.deepEqual(registry.listUnambiguousActions(),[]);
  assert.equal(registry.resolveAction('payment'),null);
});

test('registers a read-only provider and resolves only its declared actions',()=>{
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  const provider={lookupReceipt:async()=>null};
  registry.register({name:'sandbox-readonly',actions:['payment_status'],provider});
  assert.equal(registry.resolve('sandbox-readonly','payment_status'),provider);
  assert.equal(registry.resolve('sandbox-readonly','transfer'),null);
  assert.equal(registry.resolveAction('payment_status')?.provider,provider);
  assert.deepEqual(registry.listUnambiguousActions(),['payment_status']);
});

test('rejects duplicate provider names and malformed registrations',()=>{
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  const provider={lookupReceipt:async()=>null};
  registry.register({name:'provider-a',actions:['status'],provider});
  assert.throws(()=>registry.register({name:'provider-a',actions:['status'],provider}),/already registered/);
  assert.throws(()=>registry.register({name:'provider-b',actions:[],provider}),/invalid/);
  assert.throws(()=>registry.register({name:'provider-c',actions:['status','status'],provider}),/invalid/);
  assert.throws(()=>registry.register({name:'provider-d',actions:['status'],provider:{} as never}),/invalid/);
});

test('ambiguous action providers cannot be selected',()=>{
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  registry.register({name:'provider-a',actions:['status'],provider:{lookupReceipt:async()=>null}});
  registry.register({name:'provider-b',actions:['status'],provider:{lookupReceipt:async()=>null}});
  assert.equal(registry.resolveAction('status'),null);
  assert.deepEqual(registry.listUnambiguousActions(),[]);
});

test('read-only lookup adapter cannot be registered as an execution provider by this contract',()=>{
  const registry=new TaskExecutionReceiptLookupProviderRegistry();
  assert.throws(()=>registry.register({name:'missing-lookup',actions:['status'],provider:{execute:async()=>({externalReference:'x'})} as never}),/invalid/);
});
