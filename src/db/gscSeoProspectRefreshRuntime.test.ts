import assert from 'node:assert/strict';
import test from 'node:test';
import { createGscSeoProspectRefreshWorkerDependencies } from './gscSeoProspectRefreshRuntime.ts';

function fakePool() {
  const client={async query(){return {rows:[]};},release(){}};
  return {async query(){return {rows:[]};},async connect(){return client;}};
}

test('runtime factory wires the configured owner to durable stores and pinned transport',()=>{
  const dependencies=createGscSeoProspectRefreshWorkerDependencies({
    authenticatedOwnerUid:'owner-1',configuredOwnerUid:'owner-1',
    emailHmacSecret:'s'.repeat(40),workerId:'worker-1',pool:fakePool() as never
  });
  assert.equal(dependencies.authenticatedOwnerUid,'owner-1');
  assert.equal(dependencies.configuredOwnerUid,'owner-1');
  assert.equal(dependencies.workerId,'worker-1');
  assert.ok(dependencies.queue);
  assert.ok(dependencies.repository);
  assert.ok(dependencies.approvalStore);
  assert.ok(dependencies.emergencyStop);
  assert.ok(dependencies.resolver);
  assert.ok(dependencies.transport);
});

test('runtime factory refuses owner identity mismatch and missing HMAC secret',()=>{
  const pool=fakePool();
  assert.throws(()=>createGscSeoProspectRefreshWorkerDependencies({
    authenticatedOwnerUid:'attacker',configuredOwnerUid:'owner-1',
    emailHmacSecret:'s'.repeat(40),pool:pool as never
  }),/configured project owner/);
  assert.throws(()=>createGscSeoProspectRefreshWorkerDependencies({
    authenticatedOwnerUid:'owner-1',configuredOwnerUid:'owner-1',
    emailHmacSecret:'short',pool:pool as never
  }),/at least 32 bytes/);
});
