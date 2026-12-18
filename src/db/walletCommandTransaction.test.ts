import test from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { withWalletCommandTransaction } from './walletCommandTransaction.ts';

function fakeClient(options: { stopped?: boolean; failOwner?: boolean } = {}) {
  const calls: Array<{ query: string; values?: unknown[] }> = [];
  const client = {
    query: async (query: string, values?: unknown[]) => {
      calls.push({ query, values });
      if (query.includes('jerry_acquire_execution_lease')) {
        return { rows: [{ stopped: options.stopped ?? false, epoch: '23', reason: 'test', updated_by: 'owner', updated_at: new Date().toISOString() }] };
      }
      if (query.includes('INSERT INTO users')) {
        if (options.failOwner) throw new Error('owner insert failed');
        return { rows: [{ id: '42' }] };
      }
      return { rows: [] };
    },
    release: () => { calls.push({ query: 'RELEASE' }); },
  };
  return { client: client as unknown as PoolClient, calls };
}

const input = { uid: 'wallet-owner-test', email: 'wallet-owner@example.invalid' };

test('wallet command transaction keeps STOP lease, owner lock and callback on one client', async () => {
  const { client, calls } = fakeClient();
  let callbackClient: PoolClient | undefined;
  const result = await withWalletCommandTransaction(input, async (context) => {
    callbackClient = context.client;
    assert.equal(context.userId, 42);
    assert.equal(context.stopEpoch, 23);
    await context.client.query('SELECT wallet-test-write');
    return 'committed';
  }, { connect: async () => client });

  assert.equal(result, 'committed');
  assert.equal(callbackClient, client);
  const statements = calls.map((call) => call.query);
  assert.ok(statements.indexOf('BEGIN') < statements.findIndex((q) => q.includes('jerry_acquire_execution_lease')));
  assert.ok(statements.findIndex((q) => q.includes('jerry_acquire_execution_lease')) < statements.findIndex((q) => q.includes('pg_advisory_xact_lock')));
  assert.ok(statements.findIndex((q) => q.includes('pg_advisory_xact_lock')) < statements.findIndex((q) => q.includes('INSERT INTO users')));
  assert.ok(statements.indexOf('SELECT wallet-test-write') < statements.indexOf('COMMIT'));
  assert.equal(statements.at(-2), 'COMMIT');
  assert.equal(statements.at(-1), 'RELEASE');
});

test('wallet command transaction fails closed on STOP before owner resolution or callback', async () => {
  const { client, calls } = fakeClient({ stopped: true });
  let called = false;
  await assert.rejects(
    withWalletCommandTransaction(input, async () => { called = true; }, { connect: async () => client }),
    /emergency stop is engaged/,
  );
  const statements = calls.map((call) => call.query);
  assert.equal(called, false);
  assert.equal(statements.some((q) => q.includes('INSERT INTO users')), false);
  assert.ok(statements.includes('ROLLBACK'));
  assert.equal(statements.at(-1), 'RELEASE');
});

test('wallet command transaction rolls back callback failure and always releases', async () => {
  const { client, calls } = fakeClient();
  await assert.rejects(
    withWalletCommandTransaction(input, async () => { throw new Error('injected wallet failure'); }, { connect: async () => client }),
    /injected wallet failure/,
  );
  const statements = calls.map((call) => call.query);
  assert.ok(statements.includes('ROLLBACK'));
  assert.equal(statements.includes('COMMIT'), false);
  assert.equal(statements.at(-1), 'RELEASE');
});

test('wallet command transaction validates owner before connecting', async () => {
  let connected = false;
  await assert.rejects(
    withWalletCommandTransaction({ uid: ' ', email: 'x@example.invalid' }, async () => 'unused', {
      connect: async () => { connected = true; return fakeClient().client; },
    }),
    /owner UID/,
  );
  assert.equal(connected, false);
});
