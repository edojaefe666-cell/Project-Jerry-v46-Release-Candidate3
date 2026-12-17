import test from 'node:test';
import assert from 'node:assert/strict';
import { runDueResearchRefreshWorkerBatch } from './researchRefreshWorkerRuntime.ts';

test('disabled and emergency-stopped batch never enumerates owners',async()=>{
 let listed=0;
 const base={workerEnabled:false,isEmergencyStopped:()=>false,resolveOwnerEmail:async()=>'',createOwnerDependencies:()=>({} as never),listOwners:async()=>{listed++;return [];}};
 assert.equal((await runDueResearchRefreshWorkerBatch(base)).status,'disabled');
 assert.equal((await runDueResearchRefreshWorkerBatch({...base,workerEnabled:true,isEmergencyStopped:()=>true})).status,'stopped');
 assert.equal(listed,0);
});
test('processes due owners sequentially and resolves each owner identity',async()=>{
 const events:string[]=[];
 const result=await runDueResearchRefreshWorkerBatch({
  workerEnabled:true,isEmergencyStopped:()=>false,maxOwners:5,
  listOwners:async()=>['owner-a','owner-b','owner-a'],
  resolveOwnerEmail:async uid=>{events.push('identity:'+uid);return uid+'@example.test';},
  createOwnerDependencies:(uid,email)=>{events.push('dependencies:'+uid+':'+email);return {workerEnabled:true,isEmergencyStopped:()=>false} as never;},
  runOwner:async uid=>{events.push('run:'+uid);return {status:'empty'};},
 });
 assert.deepEqual(events,['identity:owner-a','dependencies:owner-a:owner-a@example.test','run:owner-a','identity:owner-b','dependencies:owner-b:owner-b@example.test','run:owner-b']);
 assert.equal(result.ownersChecked,2);
 assert.equal(result.status,'completed');
});
test('rechecks emergency stop between owner jobs',async()=>{
 let stopChecks=0;const events:string[]=[];
 const result=await runDueResearchRefreshWorkerBatch({
  workerEnabled:true,isEmergencyStopped:()=>++stopChecks>=2,
  listOwners:async()=>['owner-a','owner-b'],
  resolveOwnerEmail:async uid=>uid+'@example.test',
  createOwnerDependencies:()=>({} as never),
  runOwner:async uid=>{events.push(uid);return {status:'empty'};},
 });
 assert.equal(result.status,'stopped');
 assert.deepEqual(events,['owner-a']);
 assert.equal(result.ownersChecked,1);
});
test('invalid owner identity fails closed without constructing worker dependencies',async()=>{
 let constructed=false;
 const result=await runDueResearchRefreshWorkerBatch({
  workerEnabled:true,isEmergencyStopped:()=>false,listOwners:async()=>['owner-a'],
  resolveOwnerEmail:async()=>'',createOwnerDependencies:()=>{constructed=true;return {} as never;},
  runOwner:async()=>({status:'empty'}),
 });
 assert.equal(constructed,false);
 assert.equal(result.results[0].result.status,'failed');
});
