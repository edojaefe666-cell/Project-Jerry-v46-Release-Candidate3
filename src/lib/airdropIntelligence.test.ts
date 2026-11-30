import test from 'node:test';
import assert from 'node:assert/strict';
import {assessAirdrop,authorizeAirdropTask,createParticipationApproval,rankAirdrops} from './airdropIntelligence.ts';
const base={id:'alpha',name:'Alpha Network',chain:'Ethereum',status:'active' as const,officialSources:['https://alpha.example/airdrop'],officialDomainVerified:true,contractVerified:true,eligibleCountries:['Nigeria'],rewardDescription:'Points allocation subject to terms',tasks:[{id:'read',title:'Read docs',kind:'research' as const,required:true,estimatedMinutes:10,estimatedCost:0,currency:'USD'},{id:'tx',title:'Bridge tokens',kind:'onchain_transaction' as const,required:true,estimatedMinutes:5,estimatedCost:2,currency:'USD'}],suspiciousSignals:[],sourceConfidence:95,estimatedParticipants:5000,rewardValueEstimate:0};
test('assesses legitimacy, Nigeria eligibility and competition transparently',()=>{const a=assessAirdrop(base,'Nigeria');assert.equal(a.eligibleInRegion,true);assert.equal(a.competitionLevel,'low');assert.equal(a.risk,'low');assert.equal(a.estimatedTaskCost,2);});
test('flags country exclusion and suspicious signals',()=>{const a=assessAirdrop({...base,excludedCountries:['Nigeria'],suspiciousSignals:['requests seed phrase']},'Nigeria');assert.equal(a.eligibleInRegion,false);assert.equal(a.risk,'caution');assert.ok(a.warnings.some(w=>w.includes('excluded')));});
test('requires explicit owner approval for each program',()=>{assert.throws(()=>createParticipationApproval({ownerApproved:false,programId:'alpha',allowedTaskIds:['read'],maxOffchainCost:0,currency:'USD',expiresAt:'2099-01-01T00:00:00Z',walletActionsApproved:false}),/Explicit owner permission/);});
test('allows only approved, free, non-wallet tasks',()=>{const approval=createParticipationApproval({ownerApproved:true,programId:'alpha',allowedTaskIds:['read','tx'],maxOffchainCost:0,currency:'USD',expiresAt:'2099-01-01T00:00:00Z',walletActionsApproved:false});assert.equal(authorizeAirdropTask(base,'read',approval).id,'read');assert.throws(()=>authorizeAirdropTask(base,'tx',approval),/blocked/);});
test('rejects tasks outside approval, expired approval and excessive cost',()=>{const a=createParticipationApproval({ownerApproved:true,programId:'alpha',allowedTaskIds:['read'],maxOffchainCost:0,currency:'USD',expiresAt:'2099-01-01T00:00:00Z',walletActionsApproved:false});assert.throws(()=>authorizeAirdropTask(base,'tx',a),/outside/);assert.throws(()=>authorizeAirdropTask(base,'read',{...a,expiresAt:'2000-01-01T00:00:00Z'}),/expired/);});
test('enforces the aggregate approved off-chain cost cap across all allowed tasks',()=>{
 const program={...base,tasks:[
  {id:'read',title:'Read docs',kind:'research' as const,required:true,estimatedMinutes:5,estimatedCost:0.6,currency:'USD'},
  {id:'community',title:'Community task',kind:'community' as const,required:true,estimatedMinutes:5,estimatedCost:0.6,currency:'USD'}
 ]};
 const approval=createParticipationApproval({ownerApproved:true,programId:'alpha',allowedTaskIds:['read','community'],maxOffchainCost:1,currency:'USD',expiresAt:'2099-01-01T00:00:00Z',walletActionsApproved:false});
 assert.throws(()=>authorizeAirdropTask(program,'read',approval),/Total approved task cost/);
});
test('rejects malformed expiry and mismatched task currencies at authorization time',()=>{
 const approval=createParticipationApproval({ownerApproved:true,programId:'alpha',allowedTaskIds:['read'],maxOffchainCost:1,currency:'USD',expiresAt:'2099-01-01T00:00:00Z',walletActionsApproved:false});
 assert.throws(()=>authorizeAirdropTask(base,'read',{...approval,expiresAt:'not-a-date'}),/invalid expiry/);
 const euroProgram={...base,tasks:[{...base.tasks[0],currency:'EUR'}]};
 assert.throws(()=>authorizeAirdropTask(euroProgram,'read',approval),/approval currency/);
});
test('ranks eligible and higher-confidence programs first',()=>{const lower={...base,id:'beta',name:'Beta',eligibleCountries:['France'],sourceConfidence:90};const out=rankAirdrops([lower,base],'Nigeria');assert.equal(out[0].programId,'alpha');});
