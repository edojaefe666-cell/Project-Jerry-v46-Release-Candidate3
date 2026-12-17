import test from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { readSharedExecutionControl, updateSharedExecutionControl } from './executionControl.ts';

test('shared execution control fails closed when the singleton row is missing', async () => {
  await assert.rejects(
    readSharedExecutionControl({ query: async () => ({ rows: [] }) } as never),
    /row is missing or invalid/,
  );
});

test('shared execution control rejects an invalid epoch', async () => {
  await assert.rejects(
    readSharedExecutionControl({
      query: async () => ({ rows: [{ stopped: false, epoch: '0', reason: 'x', updated_by: 'owner', updated_at: new Date().toISOString() }] }),
    } as never),
    /epoch is invalid/,
  );
});

test('execution lease holds a shared row lock until release', async () => {
  const calls: string[] = [];
  const client = {
    query: async (query: string) => {
      calls.push(query);
      if (query.includes('jerry_acquire_execution_lease')) {
        return { rows: [{ stopped: false, epoch: '4', reason: 'ready', updated_by: 'owner', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release: () => { calls.push('RELEASE'); },
  };
  const { acquireSharedExecutionLease } = await import('./executionControl.ts');
  const lease = await acquireSharedExecutionLease(async () => client as unknown as PoolClient);
  assert.equal(lease.epoch, 4);
  assert.ok(calls.includes('BEGIN'));
  assert.ok(calls.some((query) => query.includes('jerry_acquire_execution_lease')));
  assert.equal(calls.includes('COMMIT'), false);
  await lease.release();
  await lease.release();
  assert.equal(calls.filter((query) => query === 'COMMIT').length, 1);
  assert.equal(calls.filter((query) => query === 'RELEASE').length, 1);
});

test('execution lease refuses stopped state and rolls back', async () => {
  const calls: string[] = [];
  const client = {
    query: async (query: string) => {
      calls.push(query);
      if (query.includes('jerry_acquire_execution_lease')) {
        return { rows: [{ stopped: true, epoch: '5', reason: 'owner stop', updated_by: 'owner', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release: () => { calls.push('RELEASE'); },
  };
  const { acquireSharedExecutionLease } = await import('./executionControl.ts');
  await assert.rejects(
    acquireSharedExecutionLease(async () => client as unknown as PoolClient),
    /emergency stop is engaged/,
  );
  assert.ok(calls.includes('ROLLBACK'));
  assert.equal(calls.at(-1), 'RELEASE');
});

test('owner resume increments the shared epoch and audits in one transaction', async () => {
  const calls: Array<{ query: string; values?: unknown[] }> = [];
  const client = {
    query: async (query: string, values?: unknown[]) => {
      calls.push({ query, values });
      if (query.includes('jerry_lock_execution_control')) {
        return { rows: [{ stopped: true, epoch: '7', reason: 'stop', updated_by: 'owner', updated_at: new Date().toISOString() }] };
      }
      if (query.includes('jerry_update_execution_control')) {
        return { rows: [{ stopped: false, epoch: '8', reason: 'owner resume after review', updated_by: 'owner-uid', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release: () => { calls.push({ query: 'RELEASE' }); },
  };
  const result = await updateSharedExecutionControl({
    stopped: false,
    actorUid: 'owner-uid',
    reason: 'owner resume after review',
  }, async () => client as unknown as PoolClient);

  assert.equal(result.stopped, false);
  assert.equal(result.epoch, 8);
  assert.ok(calls.some((call) => call.query.includes('jerry_lock_execution_control')));
  assert.equal(calls.some((call) => call.query.includes('INSERT INTO jerry_execution_control_audit')), false,
    'The database transition trigger, not application code, owns audit insertion.');
  assert.equal(calls.at(-2)?.query, 'COMMIT');
  assert.equal(calls.at(-1)?.query, 'RELEASE');
});

test('emergency STOP requests use the shared transition path and rely on the audit trigger', async () => {
  const calls: Array<{ query: string; values?: unknown[] }> = [];
  const client = {
    query: async (query: string, values?: unknown[]) => {
      calls.push({ query, values });
      if (query.includes('jerry_lock_execution_control')) {
        return { rows: [{ stopped: false, epoch: '10', reason: 'ready', updated_by: 'owner', updated_at: new Date().toISOString() }] };
      }
      if (query.includes('jerry_update_execution_control')) {
        return { rows: [{ stopped: true, epoch: '11', reason: 'emergency request stop', updated_by: 'owner-uid', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release: () => { calls.push({ query: 'RELEASE' }); },
  };
  const { applyEmergencyStopRequest } = await import('./emergencyStopRequestStore.ts');
  const result = await applyEmergencyStopRequest({
    requestId: 'stop-request-0001',
    action: 'stop',
    actorUid: 'owner-uid',
    reason: 'emergency request stop',
  }, async () => client as unknown as PoolClient);

  assert.equal(result.control.stopped, true);
  assert.equal(result.control.epoch, 11);
  assert.equal(result.replayed, false);
  assert.ok(calls.some((call) => call.query.includes('jerry_lock_execution_control')),
    'Emergency requests must use the shared locked transition implementation.');
  assert.ok(calls.some((call) => call.query.includes('INSERT INTO jerry_emergency_stop_requests')),
    'The request receipt must commit with the control transition.');
  assert.equal(calls.some((call) => call.query.includes('INSERT INTO jerry_execution_control_audit')), false,
    'The database audit trigger is the only STOP audit writer.');
  assert.equal(calls.at(-2)?.query, 'COMMIT');
  assert.equal(calls.at(-1)?.query, 'RELEASE');
});

test('emergency STOP request replay is idempotent and does not create another transition', async () => {
  const calls: string[] = [];
  const reason = 'replay-safe emergency stop';
  const fingerprint = createHash('sha256')
    .update(JSON.stringify({ action: 'stop', reason, expectedEpoch: null }))
    .digest('hex');
  const client = {
    query: async (query: string) => {
      calls.push(query);
      if (query.includes('SELECT payload_sha256')) return { rows: [{ payload_sha256: fingerprint }] };
      if (query.includes('SELECT stopped')) return { rows: [{ stopped: true, epoch: '12', reason, updated_by: 'owner-uid', updated_at: new Date().toISOString() }] };
      if (query.includes('jerry_acquire_execution_lease')) {
        return { rows: [{ stopped: true, epoch: '12', reason, updated_by: 'owner-uid', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release: () => { calls.push('RELEASE'); },
  };
  const { applyEmergencyStopRequest } = await import('./emergencyStopRequestStore.ts');
  const result = await applyEmergencyStopRequest({
    requestId: 'stop-request-0002',
    action: 'stop',
    actorUid: 'owner-uid',
    reason,
  }, async () => client as unknown as PoolClient);

  assert.equal(result.replayed, true);
  assert.equal(result.control.epoch, 12);
  assert.equal(calls.some((query) => query.includes('jerry_lock_execution_control')), false);
  assert.equal(calls.some((query) => query.includes('jerry_update_execution_control')), false);
  assert.equal(calls.some((query) => query.includes('INSERT INTO jerry_emergency_stop_requests')), false);
  assert.ok(calls.includes('COMMIT'));
});

test('emergency resume rejects a stale epoch before updating shared control', async () => {
  const calls: string[] = [];
  const client = {
    query: async (query: string) => {
      calls.push(query);
      if (query.includes('jerry_lock_execution_control')) {
        return { rows: [{ stopped: true, epoch: '14', reason: 'latest stop', updated_by: 'owner-uid', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release: () => { calls.push('RELEASE'); },
  };
  const { applyEmergencyStopRequest } = await import('./emergencyStopRequestStore.ts');
  await assert.rejects(
    applyEmergencyStopRequest({
      requestId: 'resume-request-0001',
      action: 'resume',
      actorUid: 'owner-uid',
      reason: 'resume after review',
      expectedEpoch: 13,
    }, async () => client as unknown as PoolClient),
    /confirmed STOP epoch is stale/,
  );
  assert.equal(calls.some((query) => query.includes('jerry_update_execution_control')), false);
  assert.ok(calls.includes('ROLLBACK'));
  assert.equal(calls.at(-1), 'RELEASE');
});

test('emergency resume validates the current STOP epoch and invokes confirmation before transition', async () => {
  const calls: string[] = [];
  const client = {
    query: async (query: string) => {
      calls.push(query);
      if (query.includes('jerry_lock_execution_control')) {
        return { rows: [{ stopped: true, epoch: '15', reason: 'owner stop', updated_by: 'owner-uid', updated_at: new Date().toISOString() }] };
      }
      if (query.includes('jerry_update_execution_control')) {
        return { rows: [{ stopped: false, epoch: '16', reason: 'resume after review', updated_by: 'owner-uid', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release: () => { calls.push('RELEASE'); },
  };
  const { applyEmergencyStopRequest } = await import('./emergencyStopRequestStore.ts');
  let confirmationCalled = false;
  const result = await applyEmergencyStopRequest({
    requestId: 'resume-request-0002',
    action: 'resume',
    actorUid: 'owner-uid',
    reason: 'resume after review',
    expectedEpoch: 15,
    beforeResumeCommit: () => { confirmationCalled = true; },
  }, async () => client as unknown as PoolClient);

  assert.equal(confirmationCalled, true);
  assert.equal(result.control.stopped, false);
  assert.equal(result.control.epoch, 16);
  assert.equal(result.replayed, false);
  assert.ok(calls.indexOf('SELECT * FROM jerry_update_execution_control') > calls.indexOf('SELECT * FROM jerry_lock_execution_control()'));
  assert.equal(calls.some((query) => query.includes('INSERT INTO jerry_execution_control_audit')), false);
  assert.ok(calls.includes('COMMIT'));
});

test('shared control write rolls back and releases the client on audit failure', async () => {
  const calls: string[] = [];
  const client = {
    query: async (query: string) => {
      calls.push(query);
      if (query.includes('jerry_lock_execution_control')) {
        return { rows: [{ stopped: true, epoch: '2', reason: 'stop', updated_by: 'owner', updated_at: new Date().toISOString() }] };
      }
      if (query.includes('jerry_update_execution_control')) throw new Error('audit trigger unavailable');
      return { rows: [] };
    },
    release: () => { calls.push('RELEASE'); },
  };
  await assert.rejects(
    updateSharedExecutionControl({ stopped: false, actorUid: 'owner-uid', reason: 'owner resume' },
      async () => client as unknown as PoolClient),
    /audit unavailable/,
  );
  assert.ok(calls.includes('ROLLBACK'));
  assert.equal(calls.at(-1), 'RELEASE');
});


test('withSharedExecutionLease releases the database lease when protected work rejects', async () => {
  const calls: string[] = [];
  const client = {
    query: async (query: string) => {
      calls.push(query);
      if (query.includes('jerry_acquire_execution_lease')) {
        return { rows: [{ stopped: false, epoch: '12', reason: 'ready', updated_by: 'owner', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release: () => { calls.push('RELEASE'); },
  };
  const { withSharedExecutionLease } = await import('./executionControl.ts');
  await assert.rejects(
    withSharedExecutionLease(async (lease) => {
      assert.equal(lease.epoch, 12);
      throw new Error('protected operation failed');
    }, async () => client as unknown as PoolClient),
    /protected operation failed/,
  );
  assert.equal(calls.filter((query) => query === 'COMMIT').length, 1);
  assert.equal(calls.filter((query) => query === 'RELEASE').length, 1);
});

test('withSharedExecutionLease does not run work when database admission fails', async () => {
  let workStarted = false;
  const { withSharedExecutionLease } = await import('./executionControl.ts');
  await assert.rejects(
    withSharedExecutionLease(async () => {
      workStarted = true;
      return 'must not execute';
    }, async () => { throw new Error('control database unavailable'); }),
    /control database unavailable/,
  );
  assert.equal(workStarted, false);
});



test('PostgreSQL concurrent identical stop requests produce one state transition', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Execution-control integration requires a disposable PostgreSQL database name containing test/tenant.');
  const { createPool } = await import('./index.ts');
  const pool = createPool();
  const { readSharedExecutionControl, updateSharedExecutionControl } = await import('./executionControl.ts');
  const actorUid = 'concurrent-stop-integration';
  const reason = 'concurrent identical owner stop integration';
  try {
    await pool.query(
      "UPDATE jerry_execution_control SET stopped=false, epoch=epoch+1, reason='concurrent stop fixture enabled', updated_by='test-fixture', updated_at=now() WHERE id=1",
    );
    const before = await readSharedExecutionControl();
    const auditBefore = await pool.query(
      'SELECT count(*)::int AS count FROM jerry_execution_control_audit WHERE epoch > $1',
      [before.epoch],
    );
    const results = await Promise.all([
      updateSharedExecutionControl({ stopped: true, actorUid, reason }),
      updateSharedExecutionControl({ stopped: true, actorUid, reason }),
    ]);
    const after = await readSharedExecutionControl();
    const auditAfter = await pool.query(
      'SELECT count(*)::int AS count FROM jerry_execution_control_audit WHERE epoch > $1',
      [before.epoch],
    );
    assert.equal(after.stopped, true);
    assert.equal(after.epoch, before.epoch + 1, 'Identical concurrent stop requests must share one committed epoch transition.');
    assert.deepEqual(results.map((item) => item.epoch), [after.epoch, after.epoch]);
    assert.equal(Number(auditAfter.rows[0].count) - Number(auditBefore.rows[0].count), 1,
      'Exactly one audit event must represent the concurrent stop transition.');
  } finally {
    await pool.query(
      "UPDATE jerry_execution_control SET stopped=false, epoch=epoch+1, reason='concurrent stop integration cleanup', updated_by='test-fixture', updated_at=now() WHERE id=1",
    );
    await pool.end();
  }
});


test('PostgreSQL stop waits for an admitted execution lease to release', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Execution-control integration requires a disposable PostgreSQL database name containing test/tenant.');
  const { createPool } = await import('./index.ts');
  const pool = createPool();
  const { acquireSharedExecutionLease, readSharedExecutionControl, updateSharedExecutionControl } = await import('./executionControl.ts');
  await pool.query("UPDATE jerry_execution_control SET stopped=false, epoch=epoch+1, reason='integration fixture enabled', updated_by='test-fixture', updated_at=now() WHERE id=1");
  const lease = await acquireSharedExecutionLease();
  let stopFinished = false;
  const stop = updateSharedExecutionControl({
    stopped: true,
    actorUid: 'integration-owner',
    reason: 'integration test stop waits for active lease',
  }).then((value) => { stopFinished = true; return value; });
  try {
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(stopFinished, false, 'Owner stop must not commit while a protected side effect lease is held.');
  } finally {
    await lease.release();
  }
  const stopped = await stop;
  assert.equal(stopped.stopped, true);
  assert.equal((await readSharedExecutionControl()).stopped, true);
  await pool.query("UPDATE jerry_execution_control SET stopped=false, epoch=epoch+1, reason='integration fixture cleanup', updated_by='test-fixture', updated_at=now() WHERE id=1");
});


test('PostgreSQL emergency stop denies leases from an independent application instance', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Execution-control integration requires a disposable PostgreSQL database name containing test/tenant.');
  const { createPool } = await import('./index.ts');
  const instanceBPool = createPool();
  const { acquireSharedExecutionLease, updateSharedExecutionControl } = await import('./executionControl.ts');
  try {
    await updateSharedExecutionControl({
      stopped: false,
      actorUid: 'integration-owner',
      reason: 'independent instance lease fixture enabled',
    });
    await updateSharedExecutionControl({
      stopped: true,
      actorUid: 'integration-owner',
      reason: 'independent instance lease fixture stopped',
    });

    await assert.rejects(
      acquireSharedExecutionLease(() => instanceBPool.connect()),
      /emergency stop is engaged/i,
      'A second application instance must observe the durable stop before admitting work.',
    );
  } finally {
    await updateSharedExecutionControl({
      stopped: false,
      actorUid: 'integration-owner',
      reason: 'independent instance lease fixture cleanup',
    });
    await instanceBPool.end();
  }
});

test('PostgreSQL stop committed after claim but before lease acquisition blocks the side effect', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Execution-control integration requires a disposable PostgreSQL database name containing test/tenant.');

  const { createPool } = await import('./index.ts');
  const { withSharedExecutionLease, updateSharedExecutionControl } = await import('./executionControl.ts');
  const instanceBPool = createPool();
  const fixturePool = createPool();
  const actorUid = 'outbox-claim-stop-race-integration';
  const reason = 'outbox claim stop race fixture';
  let prior: { stopped: boolean; reason: string | null; updated_by: string | null } | undefined;

  try {
    const snapshot = await fixturePool.query(
      'SELECT stopped, reason, updated_by FROM jerry_execution_control WHERE id = 1',
    );
    assert.equal(snapshot.rowCount, 1, 'shared execution-control singleton must exist');
    prior = snapshot.rows[0];

    await updateSharedExecutionControl({
      stopped: false,
      actorUid,
      reason: 'outbox claim stop race fixture enabled',
    });

    // Model the queue worker having claimed its durable row. Before it enters
    // the protected ledger section, the owner commits the emergency stop.
    await updateSharedExecutionControl({
      stopped: true,
      actorUid,
      reason,
    });

    let sideEffectStarted = false;
    await assert.rejects(
      withSharedExecutionLease(async () => {
        sideEffectStarted = true;
        return 'must not execute';
      }, async () => instanceBPool.connect()),
      /emergency stop is engaged/i,
    );
    assert.equal(sideEffectStarted, false,
      'A claimed queue item must not begin its protected side effect after stop commits.');
  } finally {
    try {
      // Restore only if this fixture still owns the shared control row.
      // Keep epoch monotonic and preserve a concurrent owner transition.
      if (prior) {
        await fixturePool.query(
          `UPDATE jerry_execution_control
              SET stopped = $1, epoch = epoch + 1, reason = $2,
                  updated_by = $3, updated_at = now()
            WHERE id = 1 AND updated_by = $4 AND reason = $5`,
          [prior.stopped, prior.reason, prior.updated_by, actorUid, reason],
        );
      }
    } finally {
      await Promise.all([instanceBPool.end(), fixturePool.end()]);
    }
  }
});


test('PostgreSQL stop then resume advances epoch and invalidates an earlier instance admission', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Execution-control integration requires a disposable PostgreSQL database name containing test/tenant.');
  const { createPool } = await import('./index.ts');
  const instanceAPool = createPool();
  const instanceBPool = createPool();
  const {
    acquireSharedExecutionLease,
    readSharedExecutionControl,
    updateSharedExecutionControl,
  } = await import('./executionControl.ts');
  const actorUid = 'cross-instance-epoch-integration';
  let fixtureOwnsRow = false;
  let prior: { stopped: boolean; reason: string | null; updated_by: string | null } | undefined;

  try {
    const snapshot = await instanceAPool.query(
      'SELECT stopped, reason, updated_by FROM jerry_execution_control WHERE id = 1',
    );
    assert.equal(snapshot.rowCount, 1, 'shared execution-control singleton must exist');
    prior = snapshot.rows[0];

    await updateSharedExecutionControl({
      stopped: false,
      actorUid,
      reason: 'cross-instance epoch fixture enabled',
    });
    fixtureOwnsRow = true;

    // Instance A admits work and records the epoch attached to that work.
    const admitted = await acquireSharedExecutionLease(() => instanceAPool.connect());
    const admissionEpoch = admitted.epoch;
    await admitted.release();

    await updateSharedExecutionControl({
      stopped: true,
      actorUid,
      reason: 'cross-instance epoch fixture owner stop',
    });
    await updateSharedExecutionControl({
      stopped: false,
      actorUid,
      reason: 'cross-instance epoch fixture owner resume',
    });

    // Instance B sees the durable post-recovery epoch. The old provider result
    // from A must fail the same epoch equality check used by response delivery.
    const current = await acquireSharedExecutionLease(() => instanceBPool.connect());
    try {
      assert.ok(current.epoch > admissionEpoch,
        'Stop/resume must advance the shared epoch beyond the original admission.');
      assert.notEqual(current.epoch, admissionEpoch,
        'An old execution must never become current again after owner recovery.');
      assert.equal((await readSharedExecutionControl()).stopped, false);
    } finally {
      await current.release();
    }
  } finally {
    try {
      if (fixtureOwnsRow && prior) {
        await instanceAPool.query(
          `UPDATE jerry_execution_control
              SET stopped = $1, epoch = epoch + 1, reason = $2,
                  updated_by = $3, updated_at = now()
            WHERE id = 1 AND updated_by = $4 AND reason IN ($5, $6)`,
          [prior.stopped, prior.reason, prior.updated_by, actorUid,
            'cross-instance epoch fixture owner stop', 'cross-instance epoch fixture owner resume'],
        );
      }
    } finally {
      await Promise.all([instanceAPool.end(), instanceBPool.end()]);
    }
  }
});


test('a restarted application instance inherits the durable owner emergency stop', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Execution-control integration requires a disposable PostgreSQL database name containing test/tenant.');

  const { createPool } = await import('./index.ts');
  const firstInstancePool = createPool();
  const { readSharedExecutionControl, updateSharedExecutionControl } = await import('./executionControl.ts');
  const actorUid = 'restart-stop-integration';
  let ownsFixture = false;
  let prior: { stopped: boolean; reason: string | null; updated_by: string | null } | undefined;
  let restartedInstancePool: ReturnType<typeof createPool> | undefined;

  try {
    const snapshot = await firstInstancePool.query(
      'SELECT stopped, reason, updated_by FROM jerry_execution_control WHERE id = 1',
    );
    assert.equal(snapshot.rowCount, 1, 'shared execution-control singleton must exist');
    prior = snapshot.rows[0];

    await updateSharedExecutionControl({
      stopped: true,
      actorUid,
      reason: 'restart integration owner emergency stop',
    });
    ownsFixture = true;
    assert.equal((await readSharedExecutionControl()).stopped, true);

    // Simulate process death: discard the original pool and create a fresh
    // application pool with no in-memory execution registry or prior state.
    await firstInstancePool.end();
    restartedInstancePool = createPool();

    const { acquireSharedExecutionLease } = await import('./executionControl.ts');
    await assert.rejects(
      acquireSharedExecutionLease(() => restartedInstancePool!.connect()),
      /emergency stop is engaged/i,
      'A newly started instance must read the durable stop before admitting work.',
    );
  } finally {
    try {
      if (ownsFixture && prior) {
        const cleanupPool = restartedInstancePool ?? firstInstancePool;
        await cleanupPool.query(
          `UPDATE jerry_execution_control
              SET stopped = $1, epoch = epoch + 1, reason = $2,
                  updated_by = $3, updated_at = now()
            WHERE id = 1 AND stopped = true AND updated_by = $4
              AND reason = $5`,
          [prior.stopped, prior.reason, prior.updated_by, actorUid, 'restart integration owner emergency stop'],
        );
      }
    } finally {
      await Promise.all([
        firstInstancePool.end().catch(() => undefined),
        restartedInstancePool?.end(),
      ].filter(Boolean));
    }
  }
});


test('shared-control database read failure rolls back admission and never starts protected work', async () => {
  const calls: string[] = [];
  const client = {
    query: async (query: string) => {
      calls.push(query);
      if (query.includes('jerry_acquire_execution_lease')) throw new Error('shared control database unavailable');
      return { rows: [] };
    },
    release: () => { calls.push('RELEASE'); },
  };
  let workStarted = false;
  const { withSharedExecutionLease } = await import('./executionControl.ts');

  await assert.rejects(
    withSharedExecutionLease(async () => {
      workStarted = true;
      return 'must not execute';
    }, async () => client as unknown as PoolClient),
    /shared control database unavailable/,
  );

  assert.equal(workStarted, false, 'Database outage must fail closed before external work starts.');
  assert.ok(calls.includes('BEGIN'));
  assert.ok(calls.includes('ROLLBACK'));
  assert.equal(calls.at(-1), 'RELEASE');
});


test('dispatch lease releases the shared row lock before the provider response settles', async () => {
  const calls: string[] = [];
  let resolveResponse!: (value: string) => void;
  const response = new Promise<string>((resolve) => { resolveResponse = resolve; });
  const client = {
    query: async (query: string) => {
      calls.push(query);
      if (query.includes('jerry_acquire_execution_lease')) {
        return { rows: [{ stopped: false, epoch: '21', reason: 'ready', updated_by: 'owner', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release: () => { calls.push('RELEASE'); },
  };
  const { dispatchWithSharedExecutionLease } = await import('./executionControl.ts');
  let dispatchStarted = false;
  const dispatched = await dispatchWithSharedExecutionLease(() => {
    dispatchStarted = true;
    calls.push('DISPATCH');
    return response;
  }, async () => client as unknown as PoolClient);
  assert.equal(dispatched.epoch, 21);
  assert.equal(dispatchStarted, true);
  assert.deepEqual(calls.slice(-3), ['DISPATCH', 'COMMIT', 'RELEASE']);
  let settled = false;
  void dispatched.completion.then(() => { settled = true; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(settled, false, 'provider response must still be pending after the database lock is released');
  resolveResponse('provider result');
  assert.equal(await dispatched.completion, 'provider result');
});


test('dispatch lease releases the shared row lock when request initiation throws', async () => {
  const calls: string[] = [];
  const client = {
    query: async (query: string) => {
      calls.push(query);
      if (query.includes('jerry_acquire_execution_lease')) {
        return { rows: [{ stopped: false, epoch: '20', reason: 'ready', updated_by: 'owner', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release: () => { calls.push('RELEASE'); },
  };
  const { dispatchWithSharedExecutionLease } = await import('./executionControl.ts');
  await assert.rejects(
    dispatchWithSharedExecutionLease(() => { throw new Error('dispatch failed'); }, async () => client as unknown as PoolClient),
    /dispatch failed/,
  );
  assert.equal(calls.filter((query) => query === 'COMMIT').length, 1);
  assert.equal(calls.filter((query) => query === 'RELEASE').length, 1);
});



test('shared execution lease keeps result persistence and response handoff before STOP can commit', async () => {
  const events: string[] = [];
  const client = {
    query: async (query: string) => {
      events.push(query);
      if (query.includes('jerry_acquire_execution_lease')) {
        return { rows: [{ stopped: false, epoch: '21', reason: 'ready', updated_by: 'owner', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release: () => { events.push('RELEASE'); },
  };
  const { withSharedExecutionLease } = await import('./executionControl.ts');
  await withSharedExecutionLease(async (lease) => {
    assert.equal(lease.epoch, 21);
    events.push('PERSIST_RESULT');
    events.push('HAND_OFF_RESPONSE');
  }, async () => client as unknown as PoolClient);
  assert.ok(events.indexOf('PERSIST_RESULT') < events.indexOf('COMMIT'));
  assert.ok(events.indexOf('HAND_OFF_RESPONSE') < events.indexOf('COMMIT'));
  assert.ok(events.indexOf('COMMIT') < events.indexOf('RELEASE'));
});



test('PostgreSQL emergency STOP transitions are audited atomically and audit rows are immutable', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Execution-control integration requires a disposable PostgreSQL database name containing test/tenant.');
  const { createPool } = await import('./index.ts');
  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const before = await client.query(
      'SELECT stopped, epoch, reason, updated_by FROM jerry_execution_control WHERE id = 1 FOR UPDATE',
    );
    assert.equal(before.rowCount, 1);
    const prior = before.rows[0];
    const nextStopped = !prior.stopped;
    const nextReason = 'database audit trigger integration transition';
    const nextActor = 'execution-control-audit-integration';
    const updated = await client.query(
      `UPDATE jerry_execution_control
          SET stopped = $1, epoch = epoch + 1, reason = $2,
              updated_by = $3, updated_at = now()
        WHERE id = 1
        RETURNING epoch, stopped`,
      [nextStopped, nextReason, nextActor],
    );
    const epoch = updated.rows[0].epoch;
    const audit = await client.query(
      'SELECT epoch, stopped, actor_uid, reason FROM jerry_execution_control_audit WHERE epoch = $1',
      [epoch],
    );
    assert.equal(audit.rowCount, 1, 'A direct SQL state transition must create exactly one audit row.');
    assert.equal(audit.rows[0].actor_uid, nextActor);
    assert.equal(audit.rows[0].reason, nextReason);
    assert.equal(audit.rows[0].stopped, nextStopped);

    await client.query('SAVEPOINT audit_update_rejected');
    await assert.rejects(
      client.query('UPDATE jerry_execution_control_audit SET reason = $1 WHERE epoch = $2', ['tampered', epoch]),
      /append-only/i,
    );
    await client.query('ROLLBACK TO SAVEPOINT audit_update_rejected');

    await client.query('SAVEPOINT audit_delete_rejected');
    await assert.rejects(
      client.query('DELETE FROM jerry_execution_control_audit WHERE epoch = $1', [epoch]),
      /append-only/i,
    );
    await client.query('ROLLBACK TO SAVEPOINT audit_delete_rejected');

    await client.query('SAVEPOINT audit_truncate_rejected');
    await assert.rejects(
      client.query('TRUNCATE jerry_execution_control_audit'),
      /append-only/i,
    );
    await client.query('ROLLBACK TO SAVEPOINT audit_truncate_rejected');

    await client.query('ROLLBACK');
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
});

test('transaction-scoped execution lease uses caller transaction without beginning or releasing it', async () => {
  const calls: string[] = [];
  const client = {
    query: async (query: string) => {
      calls.push(query);
      if (query.includes('jerry_acquire_execution_lease')) {
        return { rows: [{ stopped: false, epoch: '21', reason: 'ready', updated_by: 'owner', updated_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
  };
  const { acquireSharedExecutionLeaseInTransaction } = await import('./executionControl.ts');
  const lease = await acquireSharedExecutionLeaseInTransaction(client as unknown as PoolClient);
  assert.equal(lease.epoch, 21);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes('jerry_acquire_execution_lease'));
  assert.equal(calls.some((query) => /^(BEGIN|COMMIT|ROLLBACK)$/.test(query)), false,
    'The caller owns transaction boundaries; lease acquisition must not create a second transaction.');
});

test('transaction-scoped execution lease fails closed without releasing caller client', async () => {
  const calls: string[] = [];
  const client = {
    query: async (query: string) => {
      calls.push(query);
      return { rows: [] };
    },
  };
  const { acquireSharedExecutionLeaseInTransaction } = await import('./executionControl.ts');
  await assert.rejects(
    acquireSharedExecutionLeaseInTransaction(client as unknown as PoolClient),
    /row is missing or invalid/,
  );
  assert.equal(calls.length, 1);
  assert.equal(calls.some((query) => /^(COMMIT|ROLLBACK)$/.test(query)), false);
});
