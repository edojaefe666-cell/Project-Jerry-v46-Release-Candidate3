import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { updateSharedExecutionControl } from './executionControl.ts';
import { withWalletCommandTransaction } from './walletCommandTransaction.ts';

test('wallet command transaction is STOP-fenced and atomic in disposable PostgreSQL', {
  skip: process.env.JERRY_WALLET_COMMAND_TEST_DATABASE !== '1'
    ? 'Set JERRY_WALLET_COMMAND_TEST_DATABASE=1 for a disposable loopback PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.equal(process.env.DATABASE_URL, undefined,
    'DATABASE_URL must be unset to prevent remote database redirection.');
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.SQL_HOST ?? ''),
    'Wallet transaction integration must use loopback PostgreSQL.');
  assert.ok(process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Wallet transaction integration requires a disposable test/tenant database.');

  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `wallet-command-${suffix}`;
  const otherUid = `wallet-command-other-${suffix}`;
  const original = await pool.query('SELECT stopped FROM jerry_execution_control WHERE id=1');
  assert.equal(typeof original.rows[0]?.stopped, 'boolean', 'Shared STOP control row must exist.');
  const originalStopped = original.rows[0].stopped as boolean;

  try {
    await updateSharedExecutionControl({
      stopped: false,
      actorUid: ownerUid,
      reason: 'Disposable wallet transaction integration fixture enabled',
    });

    let callbackConnection: unknown;
    const committed = await withWalletCommandTransaction({
      uid: ownerUid,
      email: `${suffix}@example.invalid`,
    }, async ({ client, userId, stopEpoch }) => {
      callbackConnection = client;
      assert.ok(userId > 0);
      assert.ok(stopEpoch > 0);
      await client.query(
        'INSERT INTO idempotency_keys(user_id,key,command,response_json) VALUES($1,$2,$3,$4::jsonb)',
        [userId, `commit-${suffix}`, 'wallet-test', JSON.stringify({ ok: true })],
      );
      return userId;
    });
    assert.ok(committed > 0);
    const persisted = await pool.query(
      'SELECT count(*)::int AS count FROM idempotency_keys i JOIN users u ON u.id=i.user_id WHERE u.uid=$1 AND i.key=$2',
      [ownerUid, `commit-${suffix}`],
    );
    assert.equal(persisted.rows[0].count, 1);

    await assert.rejects(
      withWalletCommandTransaction({
        uid: ownerUid,
        email: `${suffix}@example.invalid`,
      }, async ({ client, userId }) => {
        await client.query(
          'INSERT INTO idempotency_keys(user_id,key,command,response_json) VALUES($1,$2,$3,$4::jsonb)',
          [userId, `rollback-${suffix}`, 'wallet-test', JSON.stringify({ ok: false })],
        );
        throw new Error('intentional rollback verification');
      }),
      /intentional rollback verification/,
    );
    const rolledBack = await pool.query(
      'SELECT count(*)::int AS count FROM idempotency_keys i JOIN users u ON u.id=i.user_id WHERE u.uid=$1 AND i.key=$2',
      [ownerUid, `rollback-${suffix}`],
    );
    assert.equal(rolledBack.rows[0].count, 0);

    const otherUserId = await withWalletCommandTransaction({
      uid: otherUid,
      email: `other-${suffix}@example.invalid`,
    }, async ({ userId }) => userId);
    assert.notEqual(otherUserId, committed, 'Different owner UIDs must resolve to distinct tenant IDs.');

    await updateSharedExecutionControl({
      stopped: true,
      actorUid: ownerUid,
      reason: 'Disposable wallet transaction STOP rejection verification',
    });
    await assert.rejects(
      withWalletCommandTransaction({
        uid: `wallet-stopped-${suffix}`,
        email: `stopped-${suffix}@example.invalid`,
      }, async () => { throw new Error('callback must not run while stopped'); }),
      /emergency stop is engaged/,
    );
  } finally {
    await updateSharedExecutionControl({
      stopped: originalStopped,
      actorUid: ownerUid,
      reason: 'Restore original STOP state after disposable wallet transaction test',
    });
    await pool.query('DELETE FROM idempotency_keys WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[ownerUid, otherUid]]);
    await pool.query('DELETE FROM users WHERE uid = ANY($1::text[])', [[ownerUid, otherUid, `wallet-stopped-${suffix}`]]);
  }
});
