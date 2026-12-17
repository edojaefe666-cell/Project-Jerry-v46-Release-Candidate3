import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { updateSharedExecutionControl } from './executionControl.ts';
import { withWalletCommandTransaction } from './walletCommandTransaction.ts';
import { getIdempotentWorkspaceCommandReplay, runIdempotentWorkspaceCommand, runIdempotentWorkspaceCommandInTransaction } from './users.ts';
import type { JerryState, WalletTransaction } from '../lib/types.ts';

test('idempotent workspace command core is atomic, owner-scoped and replay-safe in disposable PostgreSQL', {
  skip: process.env.JERRY_IDEMPOTENT_COMMAND_TEST_DATABASE !== '1'
    ? 'Set JERRY_IDEMPOTENT_COMMAND_TEST_DATABASE=1 for disposable loopback PostgreSQL.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.equal(process.env.DATABASE_URL, undefined,
    'DATABASE_URL must be unset to prevent remote database redirection.');
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.SQL_HOST ?? ''),
    'Idempotent command integration must use loopback PostgreSQL.');
  assert.ok(process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Idempotent command integration requires a disposable test/tenant database.');

  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `idempotent-owner-${suffix}`;
  const otherUid = `idempotent-other-${suffix}`;
  const email = `${suffix}@example.invalid`;
  const original = await pool.query('SELECT stopped FROM jerry_execution_control WHERE id=1');
  assert.equal(typeof original.rows[0]?.stopped, 'boolean', 'Shared STOP control row must exist.');
  const originalStopped = original.rows[0].stopped as boolean;
  const owner = { uid: ownerUid, email };
  const other = { uid: otherUid, email: `other-${email}` };

  const seed = async (identity: typeof owner) => withWalletCommandTransaction(identity, async ({ client, userId }) => {
    await client.query(
      'INSERT INTO workspaces(user_id,state_json,updated_at) VALUES($1,$2::jsonb,now()) ON CONFLICT(user_id) DO UPDATE SET state_json=EXCLUDED.state_json,updated_at=now()',
      [userId, JSON.stringify({ transactions: [], fixture: 'initial' })],
    );
    return userId;
  });

  try {
    await updateSharedExecutionControl({
      stopped: false,
      actorUid: ownerUid,
      reason: 'Disposable idempotent command integration fixture enabled',
    });
    const ownerId = await seed(owner);
    const otherId = await seed(other);
    assert.notEqual(ownerId, otherId);

    const transaction: WalletTransaction = {
      id: `tx-${suffix}`,
      timestamp: new Date().toISOString(),
      type: 'incoming',
      asset: 'BTC',
      network: 'Bitcoin Mainnet',
      amount: 0.001,
      fee: 0,
      counterparty: 'integration-fixture',
      status: 'confirmed',
      note: 'Disposable verified wallet event fixture',
      txHash: `hash-${suffix}`,
      isVerifiedOnChain: true,
      confirmationDepth: 6,
      verifiedBlockHeight: 900000,
      verifiedBlockHash: `block-${suffix}`,
    };

    let updaterCalls = 0;
    const first = await withWalletCommandTransaction(owner, (context) =>
      runIdempotentWorkspaceCommandInTransaction(context, `income-${suffix}`, 'wallet-income', (current) => {
        updaterCalls++;
        const state = { ...current, fixture: 'committed', transactions: [...(current.transactions ?? []), transaction] };
        return { state, response: { operationId: randomUUID(), transactionId: transaction.id } };
      }));
    assert.equal(first.replayed, false);
    assert.equal(updaterCalls, 1);

    const readOnlyReplay = await getIdempotentWorkspaceCommandReplay<typeof first.response>(
      ownerUid, `income-${suffix}`, 'wallet-income',
    );
    assert.deepEqual(readOnlyReplay, { replayed: true, response: first.response });
    assert.equal(await getIdempotentWorkspaceCommandReplay(otherUid, `income-${suffix}`, 'wallet-income'), null);
    await assert.rejects(
      getIdempotentWorkspaceCommandReplay(ownerUid, `income-${suffix}`, 'different-command'),
      /already bound to another command/,
    );

    const replay = await withWalletCommandTransaction(owner, (context) =>
      runIdempotentWorkspaceCommandInTransaction(context, `income-${suffix}`, 'wallet-income', () => {
        updaterCalls++;
        throw new Error('Updater must not run for an exact replay.');
      }));
    assert.equal(replay.replayed, true);
    assert.deepEqual(replay.response, first.response);
    assert.equal(updaterCalls, 1);

    await assert.rejects(
      withWalletCommandTransaction(owner, (context) =>
        runIdempotentWorkspaceCommandInTransaction(context, `income-${suffix}`, 'different-command', () => {
          throw new Error('Command mismatch must be detected before updater.');
        })),
      /already bound to another command/,
    );

    const persisted = await pool.query(
      `SELECT
         (SELECT count(*)::int FROM idempotency_keys WHERE user_id=$1 AND key=$2) AS idempotency_count,
         (SELECT count(*)::int FROM ledger_transactions WHERE user_id=$1 AND tx_ref=$3) AS ledger_count,
         (SELECT count(*)::int FROM wallet_journal_outbox WHERE user_id=$1 AND tx_ref=$3) AS outbox_count,
         (SELECT state_json->>'fixture' FROM workspaces WHERE user_id=$1) AS workspace_fixture`,
      [ownerId, `income-${suffix}`, transaction.id],
    );
    assert.deepEqual(persisted.rows[0], {
      idempotency_count: 1,
      ledger_count: 1,
      outbox_count: 1,
      workspace_fixture: 'committed',
    });

    // The outer transaction can still roll back every core write after the
    // shared core returns: workspace, ledger, outbox and idempotency stay atomic.
    const rollbackTransaction: WalletTransaction = {
      ...transaction,
      id: `rollback-tx-${suffix}`,
      txHash: `rollback-hash-${suffix}`,
      verifiedBlockHash: `rollback-block-${suffix}`,
    };
    await assert.rejects(
      withWalletCommandTransaction(owner, async (context) => {
        await runIdempotentWorkspaceCommandInTransaction(
          context,
          `rollback-${suffix}`,
          'wallet-income-rollback',
          (current) => ({
            state: { ...current, fixture: 'must-rollback', transactions: [rollbackTransaction] },
            response: { operationId: randomUUID() },
          }),
        );
        throw new Error('intentional outer rollback after core writes');
      }),
      /intentional outer rollback after core writes/,
    );
    const afterRollback = await pool.query(
      `SELECT
         (SELECT count(*)::int FROM idempotency_keys WHERE user_id=$1 AND key=$2) AS idempotency_count,
         (SELECT state_json->>'fixture' FROM workspaces WHERE user_id=$1) AS workspace_fixture,
         (SELECT count(*)::int FROM ledger_transactions WHERE user_id=$1 AND tx_ref=$3) AS ledger_count,
         (SELECT count(*)::int FROM wallet_journal_outbox WHERE user_id=$1 AND tx_ref=$3) AS outbox_count`,
      [ownerId, `rollback-${suffix}`, rollbackTransaction.id],
    );
    assert.deepEqual(afterRollback.rows[0], {
      idempotency_count: 0,
      workspace_fixture: 'committed',
      ledger_count: 0,
      outbox_count: 0,
    });

    // A matching key on a different owner is independent, not a cross-tenant replay.
    const otherResult = await withWalletCommandTransaction(other, (context) =>
      runIdempotentWorkspaceCommandInTransaction(context, `income-${suffix}`, 'wallet-income', (current) => ({
        state: { ...current, fixture: 'other-owner' },
        response: { operationId: 'other-owner-operation' },
      })));
    assert.equal(otherResult.replayed, false);

    // Same-owner concurrent retries serialize under the existing owner lock.
    let concurrentUpdaterCalls = 0;
    const concurrent = await Promise.all([1, 2].map(() =>
      withWalletCommandTransaction(owner, (context) =>
        runIdempotentWorkspaceCommandInTransaction(context, `concurrent-${suffix}`, 'wallet-income', (current) => {
          concurrentUpdaterCalls++;
          return { state: { ...current, fixture: 'concurrent' }, response: { operationId: 'one-operation' } };
        }))));
    assert.equal(concurrentUpdaterCalls, 1);
    assert.equal(concurrent.filter((item) => item.replayed).length, 1);

    // The legacy signature remains functional and delegates to the same core.
    const legacy = await runIdempotentWorkspaceCommand(ownerUid, email, `legacy-${suffix}`, 'legacy-command', (current) => ({
      state: { ...current, fixture: 'legacy-wrapper' },
      response: { ok: true },
    }));
    assert.equal(legacy.replayed, false);
  } finally {
    await updateSharedExecutionControl({
      stopped: originalStopped,
      actorUid: ownerUid,
      reason: 'Restore original STOP state after disposable idempotent command test',
    });
    await pool.query('DELETE FROM wallet_journal_outbox WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[ownerUid, otherUid]]);
    await pool.query('DELETE FROM ledger_transactions WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[ownerUid, otherUid]]);
    await pool.query('DELETE FROM idempotency_keys WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[ownerUid, otherUid]]);
    await pool.query('DELETE FROM workspaces WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[ownerUid, otherUid]]);
    await pool.query('DELETE FROM users WHERE uid = ANY($1::text[])', [[ownerUid, otherUid]]);
  }
});
