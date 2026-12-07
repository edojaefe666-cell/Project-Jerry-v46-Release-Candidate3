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
    requestId: 'native-stop-0002', action: 'resume', actorUid: 'owner-a', reason: 'Owner approved resume', expectedEpoch: 1,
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
    reason: 'Owner approved resume', expectedEpoch: 1, beforeResumeCommit: () => order.push('local-resume'),
  }, async () => client as unknown as PoolClient);
  assert.equal(result.control.stopped, false);
  assert.deepEqual(order, ['local-resume', 'shared-update']);
});

test('a replay does not rerun the local RESUME pre-commit callback', async () => {
  const db = fakeDatabase();
  const connect = async () => db.client as unknown as PoolClient;
  const input = {
    requestId: 'native-resume-0002', action: 'resume' as const, actorUid: 'owner-a',
    reason: 'Owner approved resume', expectedEpoch: 1,
  };
  await applyEmergencyStopRequest(input, connect);
  let callbacks = 0;
  const replay = await applyEmergencyStopRequest({
    ...input, beforeResumeCommit: () => { callbacks += 1; },
  }, connect);
  assert.equal(replay.replayed, true);
  assert.equal(callbacks, 0);
});


test('PostgreSQL concurrent retries of one owner request produce one transition and one durable receipt', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Emergency-stop idempotency integration requires a disposable PostgreSQL database.');
  const { createPool } = await import('./index.ts');
  const { applyEmergencyStopRequest } = await import('./emergencyStopRequestStore.ts');
  const { readSharedExecutionControl } = await import('./executionControl.ts');
  const pool = createPool();
  const actorUid = 'emergency-stop-idempotency-integration';
  const requestId = 'integration-stop-' + Date.now().toString(36);
  let prior: { stopped: boolean; reason: string; updated_by: string } | undefined;
  try {
    const snapshot = await pool.query('SELECT stopped, reason, updated_by FROM jerry_execution_control WHERE id=1');
    assert.equal(snapshot.rowCount, 1);
    prior = snapshot.rows[0];
    await pool.query("UPDATE jerry_execution_control SET stopped=false, epoch=epoch+1, reason='idempotency integration fixture enabled', updated_by=$1, updated_at=now() WHERE id=1", [actorUid]);
    const before = await readSharedExecutionControl();
    const [first, retry] = await Promise.all([
      applyEmergencyStopRequest({ requestId, action: 'stop', actorUid, reason: 'integration owner emergency stop' }, () => pool.connect()),
      applyEmergencyStopRequest({ requestId, action: 'stop', actorUid, reason: 'integration owner emergency stop' }, () => pool.connect()),
    ]);
    const after = await readSharedExecutionControl();
    assert.equal(after.stopped, true);
    assert.equal(after.epoch, before.epoch + 1);
    assert.deepEqual([first.replayed, retry.replayed].sort(), [false, true]);
    assert.equal(first.control.epoch, retry.control.epoch);
    const receipt = await pool.query('SELECT count(*)::int AS count FROM jerry_emergency_stop_requests WHERE owner_uid=$1 AND request_id=$2', [actorUid, requestId]);
    assert.equal(Number(receipt.rows[0].count), 1);
  } finally {
    if (prior) {
      await pool.query("UPDATE jerry_execution_control SET stopped=$1, epoch=epoch+1, reason=$2, updated_by=$3, updated_at=now() WHERE id=1 AND updated_by=$4 AND reason IN ('integration owner emergency stop','idempotency integration fixture enabled')", [prior.stopped, prior.reason, prior.updated_by, actorUid]);
    }
    await pool.end();
  }
});

test('each distinct STOP advances the epoch even when already stopped', async () => {
  const db = fakeDatabase();
  const connect = async () => db.client as unknown as PoolClient;
  const first = await applyEmergencyStopRequest({
    requestId: 'native-stop-epoch-01', action: 'stop', actorUid: 'owner-a', reason: 'Owner emergency stop',
  }, connect);
  const second = await applyEmergencyStopRequest({
    requestId: 'native-stop-epoch-02', action: 'stop', actorUid: 'owner-a', reason: 'Owner emergency stop',
  }, connect);
  assert.equal(first.control.stopped, true);
  assert.equal(second.control.stopped, true);
  assert.equal(second.control.epoch, first.control.epoch + 1);
});

test('RESUME is rejected when shared execution is already running', async () => {
  const db = fakeDatabase();
  const connect = async () => db.client as unknown as PoolClient;
  await applyEmergencyStopRequest({
    requestId: 'native-stop-running-1', action: 'resume', actorUid: 'owner-a', reason: 'Owner approved resume', expectedEpoch: 1,
  }, connect);
  let callbacks = 0;
  await assert.rejects(applyEmergencyStopRequest({
    requestId: 'native-resume-running-1', action: 'resume', actorUid: 'owner-a',
    reason: 'Owner approved duplicate resume', expectedEpoch: 2, beforeResumeCommit: () => { callbacks += 1; },
  }, connect), /already running/);
  assert.equal(callbacks, 0);
});


test('PostgreSQL concurrent distinct STOP and stale RESUME cannot finish running', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Emergency-stop race integration requires a disposable PostgreSQL database.');
  const { createPool } = await import('./index.ts');
  const { applyEmergencyStopRequest } = await import('./emergencyStopRequestStore.ts');
  const { readSharedExecutionControl } = await import('./executionControl.ts');
  const pool = createPool();
  const actorUid = 'emergency-stop-race-integration';
  const suffix = Date.now().toString(36);
  let prior: { stopped: boolean; reason: string; updated_by: string } | undefined;
  try {
    const snapshot = await pool.query('SELECT stopped, reason, updated_by FROM jerry_execution_control WHERE id=1');
    assert.equal(snapshot.rowCount, 1);
    prior = snapshot.rows[0];
    await pool.query("UPDATE jerry_execution_control SET stopped=true, epoch=epoch+1, reason='race integration fixture stopped', updated_by=$1, updated_at=now() WHERE id=1", [actorUid]);
    const confirmedStop = await readSharedExecutionControl();
    const outcomes = await Promise.allSettled([
      applyEmergencyStopRequest({
        requestId: `race-stop-${suffix}`, action: 'stop', actorUid, reason: 'concurrent fresh owner STOP',
      }, () => pool.connect()),
      applyEmergencyStopRequest({
        requestId: `race-resume-${suffix}`, action: 'resume', actorUid, reason: 'concurrent stale owner RESUME', expectedEpoch: confirmedStop.epoch,
      }, () => pool.connect()),
    ]);
    const after = await readSharedExecutionControl();
    assert.equal(after.stopped, true, 'A simultaneous STOP must win or make the competing RESUME stale.');
    assert.equal(outcomes.some((outcome) => outcome.status === 'fulfilled'), true);
    const resumeOutcome = outcomes[1];
    if (resumeOutcome.status === 'rejected') {
      assert.match(String(resumeOutcome.reason), /already running/);
    }
  } finally {
    if (prior) {
      await pool.query("UPDATE jerry_execution_control SET stopped=$1, epoch=epoch+1, reason=$2, updated_by=$3, updated_at=now() WHERE id=1 AND updated_by=$4 AND reason IN ('race integration fixture stopped','concurrent fresh owner STOP')", [prior.stopped, prior.reason, prior.updated_by, actorUid]);
    }
    await pool.end();
  }
});

test('a newer STOP invalidates a waiting RESUME even while the latch remains stopped', async () => {
  const db = fakeDatabase();
  const connect = async () => db.client as unknown as PoolClient;
  const firstStop = await applyEmergencyStopRequest({
    requestId: 'native-stop-stale-epoch-01', action: 'stop', actorUid: 'owner-a',
    reason: 'Owner emergency stop',
  }, connect);
  const newerStop = await applyEmergencyStopRequest({
    requestId: 'native-stop-stale-epoch-02', action: 'stop', actorUid: 'owner-a',
    reason: 'Owner emergency stop reaffirmed',
  }, connect);
  let callbacks = 0;
  await assert.rejects(applyEmergencyStopRequest({
    requestId: 'native-resume-stale-epoch-01', action: 'resume', actorUid: 'owner-a',
    reason: 'Owner approved resume', expectedEpoch: firstStop.control.epoch,
    beforeResumeCommit: () => { callbacks += 1; },
  }, connect), /STOP epoch is stale/);
  assert.equal(newerStop.control.stopped, true);
  assert.equal(db.state().stopped, true);
  assert.equal(callbacks, 0);
});
