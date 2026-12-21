import assert from 'node:assert/strict';
import test from 'node:test';
import { createGscSeoEmergencyStopController } from './gscSeoEmergencyStopController.ts';

test('controller denies immediately when shared STOP is already active',async()=>{
  const controller=createGscSeoEmergencyStopController({
    readControl:async()=>({stopped:true,epoch:4}),pollIntervalMs:50
  });
  const lease=await controller.acquire('owner-1');
  assert.equal(lease.engaged,true);
  assert.equal(lease.signal.aborted,true);
  await lease.release?.();
});

test('controller aborts active request after STOP epoch changes and releases its poller',async()=>{
  let state={stopped:false,epoch:4};
  const controller=createGscSeoEmergencyStopController({
    readControl:async()=>state,pollIntervalMs:50
  });
  const lease=await controller.acquire('owner-1');
  assert.equal(lease.engaged,false);
  assert.equal(lease.signal.aborted,false);
  state={stopped:true,epoch:5};
  await new Promise(resolve=>setTimeout(resolve,90));
  assert.equal(lease.signal.aborted,true);
  await lease.release?.();
});

test('controller fails closed when shared STOP state cannot be read',async()=>{
  const controller=createGscSeoEmergencyStopController({
    readControl:async()=>{throw new Error('database unavailable');}
  });
  await assert.rejects(()=>controller.acquire('owner-1'),/database unavailable/);
});

test('controller rejects invalid owner and unsafe polling intervals',async()=>{
  assert.throws(()=>createGscSeoEmergencyStopController({pollIntervalMs:10}));
  const controller=createGscSeoEmergencyStopController({readControl:async()=>({stopped:false,epoch:1})});
  await assert.rejects(()=>controller.acquire(' '),/authenticated owner/);
});
