import assert from 'node:assert/strict';
import test from 'node:test';
import { runGscSeoProspectRefreshWorkerLoop } from './gscSeoProspectRefreshWorker.ts';

test('worker loop remains disabled unless the explicit runtime gate is enabled',async()=>{
  await assert.rejects(()=>runGscSeoProspectRefreshWorkerLoop({} as never,{isEnabled:()=>false}),/worker is disabled/);
});

test('enabled one-shot worker polls the durable queue once and exits when idle',async()=>{
  let claims=0;
  const dependencies={
    queue:{async claimNext(){claims++;return null;}},
    repository:{},
    authenticatedOwnerUid:'owner-1',
    configuredOwnerUid:'owner-1',
    workerId:'worker-1',
    approvalStore:{},
    emergencyStop:{},
    resolver:{},
    transport:{}
  };
  await runGscSeoProspectRefreshWorkerLoop(dependencies as never,{isEnabled:()=>true,once:true});
  assert.equal(claims,1);
});
