import test from 'node:test';
import assert from 'node:assert/strict';
import { validateOpportunityMonitorConfiguration, opportunityMonitorRetryDelaySeconds } from './opportunityMonitorPolicy.ts';

test('valid owner-enabled daily monitoring configuration is accepted',()=>{
 const r=validateOpportunityMonitorConfiguration({enabled:true,interests:['US grants','free airdrops','US grants'],availableCapitalUsd:0,intervalSeconds:86400});
 assert.equal(r.ok,true);
 if(r.ok){assert.deepEqual(r.value.interests,['US grants','free airdrops']);assert.equal(r.value.enabled,true);}
});
test('monitoring rejects unsafe intervals, malformed interests and invalid budgets',()=>{
 for(const value of [
  {enabled:true,interests:[],availableCapitalUsd:0,intervalSeconds:86400},
  {enabled:true,interests:['x'],availableCapitalUsd:-1,intervalSeconds:86400},
  {enabled:true,interests:['x'],availableCapitalUsd:0,intervalSeconds:3600},
  {enabled:true,interests:['x'],availableCapitalUsd:0,intervalSeconds:2592001},
  {enabled:'yes',interests:['x'],availableCapitalUsd:0,intervalSeconds:86400},
  {enabled:true,interests:['x'.repeat(101)],availableCapitalUsd:0,intervalSeconds:86400}
 ]) assert.equal(validateOpportunityMonitorConfiguration(value).ok,false);
});
test('monitor retry uses bounded exponential backoff',()=>{
 assert.equal(opportunityMonitorRetryDelaySeconds(1),300);
 assert.equal(opportunityMonitorRetryDelaySeconds(2),600);
 assert.equal(opportunityMonitorRetryDelaySeconds(8),38400);
 assert.equal(opportunityMonitorRetryDelaySeconds(9),76800);
 assert.equal(opportunityMonitorRetryDelaySeconds(10),86400);
 assert.equal(opportunityMonitorRetryDelaySeconds(20),86400);
 assert.throws(()=>opportunityMonitorRetryDelaySeconds(0));
});
