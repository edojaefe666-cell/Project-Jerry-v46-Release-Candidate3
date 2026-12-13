import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EngineeringControlPlane } from './engineeringControlPlane.ts';
import { DIGITAL_DOMINANCE_CAPABILITY, enqueueDigitalDominancePortfolio } from './digitalDominanceBrain.ts';
import type { GrowthProperty } from './digitalDominancePortfolio.ts';

const property=(id:string,url:string):GrowthProperty=>({
 propertyId:id,
 brief:{websiteUrl:url,brand:id,industry:'Professional services',audience:'Small business owners seeking practical support',targetMarkets:['Nigeria','United Kingdom'],languages:['en']},
 authorization:{status:'owner_verified',approvalId:'owner-reference-'+id,approvedScope:'digital-growth:manage-property'},
 enabledSocialPlatforms:['instagram','youtube']
});
function setup(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jerry-growth-brain-'));
 const cp=new EngineeringControlPlane(path.join(dir,'db.sqlite'),path.join(dir,'workspaces'));
 const project=cp.createProject({name:'Digital Growth Test',kind:'new',description:'Test Jerry Brain growth orchestration.'});
 return {dir,cp,project};
}

test('exposes the Digital Dominance capability to Jerry Brain with safe defaults',()=>{
 assert.equal(DIGITAL_DOMINANCE_CAPABILITY.id,'digital_dominance');
 assert.deepEqual(DIGITAL_DOMINANCE_CAPABILITY.agentRoles,['seo_specialist','digital_marketer']);
 assert.equal(DIGITAL_DOMINANCE_CAPABILITY.externalWritesEnabled,false);
 assert.equal(DIGITAL_DOMINANCE_CAPABILITY.paidBudgetMinorUnits,0);
});

test('queues two specialist planning tasks per authorized property',()=>{
 const {dir,cp,project}=setup();
 const result=enqueueDigitalDominancePortfolio(cp,project.id,[property('brand-one','https://one.example'),property('brand-two','https://two.example')]);
 assert.equal(result.plans.length,2);
 assert.equal(result.workItems.length,4);
 assert.deepEqual(new Set(result.workItems.map(x=>x.workItem.agentRole)),new Set(['seo_specialist','digital_marketer']));
 assert.ok(result.workItems.every(x=>x.workItem.status==='queued'&&!x.workItem.approvalRequired));
 assert.equal(cp.listWorkItems(project.id).length,4);
 fs.rmSync(dir,{recursive:true,force:true});
});

test('rejects a portfolio before queueing if any property is not authorized',()=>{
 const {dir,cp,project}=setup();
 const invalid=property('brand-two','https://two.example');
 invalid.authorization.approvedScope='read-only';
 assert.throws(()=>enqueueDigitalDominancePortfolio(cp,project.id,[property('brand-one','https://one.example'),invalid]),/Authorization must explicitly/);
 assert.equal(cp.listWorkItems(project.id).length,0);
 fs.rmSync(dir,{recursive:true,force:true});
});

test('does not enqueue work without a project ID or control plane',()=>{
 const {dir,cp,project}=setup();
 assert.throws(()=>enqueueDigitalDominancePortfolio(cp,' ',[property('brand-one','https://one.example')]),/control plane and project ID/);
 assert.throws(()=>enqueueDigitalDominancePortfolio(null as never,project.id,[property('brand-one','https://one.example')]),/control plane and project ID/);
 fs.rmSync(dir,{recursive:true,force:true});
});
