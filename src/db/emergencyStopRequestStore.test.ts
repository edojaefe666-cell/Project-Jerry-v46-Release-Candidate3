import test from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { applyEmergencyStopRequest } from './emergencyStopRequestStore.ts';

function fakeDatabase() {
  const calls: string[] = [];
  const receipts = new Map<string, string>();
  let state = {
    stopped: true, epoch: '1', reason: 'initial stop', updated_by: 'system',
    updated_at: new Date().toISOString(),
  };
  const client = {
    query: async (query: string, values: unknown[] = []) => {
      calls.push(query.trim().split(/\s+/).slice(0, 4).join(' '));
      if (query.includes('SELECT payload_sha256')) {
        const key = `${values[0]}:${values[1]}`;
        return { rows: receipts.has(key) ? [{ payload_sha256: receipts.get(key) }] : [] };
      }
      if (query.includes('SELECT stopped') && query.includes('FOR UPDATE')) {
        return { rows: [{ ...state }] };
      }
      if (query.includes('SELECT stopped')) return { rows: [{ ...state }] };
      if (query.includes('UPDATE jerry_execution_control')) {
        state = {
          stopped: Boolean(values[0]), epoch: String(Number(state.epoch) + 1),
          reason: String(values[1]), updated_by: String(values[2]), updated_at: new Date().toISOString(),
        };
        return { rows: [{ ...state }] };
      }
      if (query.includes('INSERT INTO jerry_emergency_stop_requests')) {
        receipts.set(`${values[0]}:${values[1]}`, String(values[3]));
      }
      return { rows: [] };
    },
    release: () => { calls.push('RELEASE'); },
  };
  return { client, calls, state: () => state, receipts };
}

test('same owner request ID and payload is applied once across retries', async () => {
  const db = fakeDatabase();
  const connect = async () => db.client as unknown as PoolClient;
  const input = { requestId: 'native-stop-0001', action: 'stop' as const, actorUid: 'owner-a', reason: 'Owner emergency stop' };
  const first = await applyEmergencyStopRequest(input, connect);
  const second = await applyEmergencyStopRequest(input, connect);
  assert.equal(first.replayed, false);
  assert.equal(second.replayed, true);
  assert.equal(first.control.epoch, 2);
  assert.equal(second.control.epoch, 2);
  assert.equal(db.receipts.size, 1);
});

test('request ID reuse with a different action or reason is rejected', async () => {
  const db = fakeDatabase();
  const connect = async () => db.client as unknown as PoolClient;
  await applyEmergencyStopRequest({
    requestId: 'native-stop-0002', action: 'stop', actorUid: 'owner-a', reason: 'Owner emergency stop',
  }, connect);
  await assert.rejects(applyEmergencyStopRequest({
    requestId: 'native-stop-0002', action: 'resume', actorUid: 'owner-a', reason: 'Owner approved resume',
  }, connect), /different payload/);
  assert.equal(db.state().stopped, true);
  assert.equal(db.state().epoch, '2');
});

test('fresh RESUME performs local pre-commit action before shared latch update', async () => {
  const db = fakeDatabase();
  const order: string[] = [];
  const originalQuery = db.client.query;
  const client = {
    ...db.client,
    query: async (query: string, values?: unknown[]) => {
      if (query.includes('UPDATE jerry_execution_control')) order.push('shared-update');
      return originalQuery(query, values);
    },
  };
  const result = await applyEmergencyStopRequest({
    requestId: 'native-resume-0001', action: 'resume', actorUid: 'owner-a',
    reason: 'Owner approved resume', beforeResumeCommit: () => order.push('local-resume'),
  }, async () => client as unknown as PoolClient);
  assert.equal(result.control.stopped, false);
  assert.deepEqual(order, ['local-resume', 'shared-update']);
});

test('a replay does not rerun the local RESUME pre-commit callback', async () => {
  const db = fakeDatabase();
  const connect = async () => db.client as unknown as PoolClient;
  const input = {
    requestId: 'native-resume-0002', action: 'resume' as const, actorUid: 'owner-a',
    reason: 'Owner approved resume',
  };
  await applyEmergencyStopRequest(input, connect);
  let callbacks = 0;
  const replay = await applyEmergencyStopRequest({
    ...input, beforeResumeCommit: () => { callbacks += 1; },
  }, connect);
  assert.equal(replay.replayed, true);
  assert.equal(callbacks, 0);
});
