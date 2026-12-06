import test from 'node:test';
import assert from 'node:assert/strict';
import { canUseLegacyWalletJournalFallback, getWalletJournalEventKey, getWalletJournalIdentity, getWalletJournalRetryDelayMs, isEligibleWalletJournalEvent } from '../lib/walletJournalPolicy.ts';
import type { WalletTransaction } from '../lib/types.ts';
import { getNextWalletJournalCycle } from '../lib/walletTransactionGenerationPolicy.ts';

const transaction = (overrides: Partial<WalletTransaction> = {}): WalletTransaction => ({
  id: 'tx-1',
  timestamp: '2026-11-26T10:00:00.000Z',
  type: 'incoming',
  asset: 'BTC',
  network: 'Bitcoin Mainnet',
  amount: 0.25,
  fee: 0,
  counterparty: 'test-counterparty',
  status: 'confirmed',
  note: 'verified settlement',
  isVerifiedOnChain: true,
  ...overrides,
});


test('legacy reversal fallback is limited to snapshots without generation evidence', () => {
  assert.equal(canUseLegacyWalletJournalFallback(transaction()), true);
  assert.equal(canUseLegacyWalletJournalFallback(transaction({ journalCycle: 1 })), false);
  assert.equal(canUseLegacyWalletJournalFallback(transaction({ verifiedBlockHash: 'a'.repeat(64) })), false);
  assert.equal(canUseLegacyWalletJournalFallback(transaction({ verifiedBlockHeight: 900000 })), false);
  assert.equal(canUseLegacyWalletJournalFallback(transaction({ journalCycle: -1 })), false);
});

test('reorg event identity remains bound to its original cycle and block', () => {
  const oldReorg = transaction({ status: 'reorged', isVerifiedOnChain: false, journalCycle: 0, verifiedBlockHash: 'a'.repeat(64) });
  const laterConfirmation = transaction({ status: 'confirmed', journalCycle: 1, verifiedBlockHash: 'b'.repeat(64) });
  assert.notEqual(getWalletJournalEventKey(oldReorg), getWalletJournalEventKey(laterConfirmation));
  assert.equal(canUseLegacyWalletJournalFallback(oldReorg), false);
});

test('historical reorg identity cannot target a later confirmation generation', () => {
  const old = transaction({ status: 'reorged', isVerifiedOnChain: false, journalCycle: 0, verifiedBlockHash: 'a'.repeat(64) });
  const later = transaction({ status: 'confirmed', journalCycle: 1, verifiedBlockHash: 'b'.repeat(64) });
  assert.equal(getWalletJournalIdentity(old), 'cycle-0:block-' + 'a'.repeat(64));
  assert.equal(getWalletJournalIdentity(later), 'cycle-1:block-' + 'b'.repeat(64));
  assert.notEqual('wallet-tx:tx-1:confirmed:' + getWalletJournalIdentity(old), 'wallet-tx:tx-1:confirmed:' + getWalletJournalIdentity(later));
  assert.equal(canUseLegacyWalletJournalFallback(transaction({ status: 'reorged', isVerifiedOnChain: false, journalCycle: 1 })), false);
});

test('journal eligibility rejects non-Bitcoin and non-mainnet reorganisation events', () => {
  assert.equal(isEligibleWalletJournalEvent(transaction({ status: 'reorged', asset: 'ETH', isVerifiedOnChain: false })), false);
  assert.equal(isEligibleWalletJournalEvent(transaction({ status: 'reorged', network: 'Bitcoin Testnet', isVerifiedOnChain: false })), false);
  assert.equal(isEligibleWalletJournalEvent(transaction({ status: 'reorged', isVerifiedOnChain: false })), true);
});

test('eligible: confirmed Bitcoin mainnet transaction with independent on-chain verification', () => {
  assert.equal(isEligibleWalletJournalEvent(transaction()), true);
});

test('eligible: reorged Bitcoin mainnet transaction queues reversal handling', () => {
  assert.equal(isEligibleWalletJournalEvent(transaction({ status: 'reorged', isVerifiedOnChain: false })), true);
});

test('ineligible: pending or unverified confirmed Bitcoin transaction', () => {
  assert.equal(isEligibleWalletJournalEvent(transaction({ status: 'pending_approval' })), false);
  assert.equal(isEligibleWalletJournalEvent(transaction({ isVerifiedOnChain: false })), false);
});

test('ineligible: non-Bitcoin assets and non-mainnet networks', () => {
  assert.equal(isEligibleWalletJournalEvent(transaction({ asset: 'ETH' as unknown as 'BTC' })), false);
  assert.equal(isEligibleWalletJournalEvent(transaction({ network: 'Bitcoin Testnet' })), false);
});

test('journal event identity changes across block generations and reorg cycles', () => {
  const firstConfirmation = transaction({ verifiedBlockHash: 'a'.repeat(64), journalCycle: 0 });
  const firstReorg = transaction({ status: 'reorged', isVerifiedOnChain: false, verifiedBlockHash: 'a'.repeat(64), journalCycle: 0 });
  const secondConfirmation = transaction({ verifiedBlockHash: 'b'.repeat(64), journalCycle: 1 });
  const repeatedBlockAfterReorg = transaction({ verifiedBlockHash: 'a'.repeat(64), journalCycle: 1 });
  assert.notEqual(getWalletJournalEventKey(firstConfirmation), getWalletJournalEventKey(secondConfirmation));
  assert.notEqual(getWalletJournalEventKey(firstConfirmation), getWalletJournalEventKey(repeatedBlockAfterReorg));
  assert.notEqual(getWalletJournalEventKey(firstReorg), getWalletJournalEventKey(firstConfirmation));
  assert.notEqual(getWalletJournalEventKey(firstConfirmation), getWalletJournalEventKey(transaction({ verifiedBlockHash: 'a'.repeat(64), journalCycle: 1 })));
});


test('PostgreSQL outbox workers claim each event once and recover stale processing rows', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Outbox integration requires a disposable PostgreSQL database name containing test/tenant.');

  const { createPool } = await import('../db/index.ts');
  const { getOrCreateUser } = await import('../db/users.ts');
  const { drainWalletJournalOutbox } = await import('../db/walletJournalOutbox.ts');
  const { ensureWalletTransactionJournaled } = await import('../db/walletJournal.ts');
  const { backfillHistoricalWalletJournal } = await import('../db/financialReconciliation.ts');
  const { randomUUID } = await import('node:crypto');
  const pool = createPool();
  const suffix = randomUUID();
  const uid = `outbox-test-${suffix}`;
  let fixtureUserId: number | undefined;
  let priorControl: { stopped: boolean; reason: string | null; updated_by: string | null } | undefined;

  try {
    // Preserve the pre-test shared latch. Epoch remains monotonic when it is
    // restored, rather than rewinding to the captured value.
    const controlSnapshot = await pool.query(
      'SELECT stopped, reason, updated_by FROM jerry_execution_control WHERE id = 1',
    );
    assert.equal(controlSnapshot.rowCount, 1, 'shared execution control singleton must exist');
    priorControl = controlSnapshot.rows[0];
    // This disposable integration fixture explicitly enables workers.
    await pool.query("UPDATE jerry_execution_control SET stopped=false, epoch=epoch+1, reason='outbox integration fixture enabled', updated_by='test-fixture', updated_at=now() WHERE id=1");
  const user = await getOrCreateUser(uid, `outbox-${suffix}@example.invalid`);
  fixtureUserId = user.id;
  const makeTransaction = (id: string, block: string): WalletTransaction => ({
    id,
    timestamp: new Date().toISOString(),
    type: 'incoming',
    asset: 'BTC',
    network: 'Bitcoin Mainnet',
    amount: 0.001,
    fee: 0,
    counterparty: 'disposable-outbox-integration-test',
    status: 'confirmed',
    note: 'verified outbox integration fixture',
    isVerifiedOnChain: true,
    confirmationDepth: 6,
    verifiedBlockHeight: 900000,
    verifiedBlockHash: block.repeat(64),
    journalCycle: 0,
  });

  // A delayed historical backfill after a newer confirmation must preserve
  // the newer cycle. The ledger and workspace represent the current cycle,
  // while the journal retains both the old reversed and new posted entries.
  const generationTxId = `generation-recovery-${suffix}`;
  const oldGeneration: WalletTransaction = {
    id: generationTxId, timestamp: new Date().toISOString(), type: 'incoming',
    asset: 'BTC', network: 'Bitcoin Mainnet', amount: 0.001, fee: 0,
    counterparty: 'generation-recovery-fixture', status: 'confirmed',
    note: 'generation zero fixture', isVerifiedOnChain: true,
    confirmationDepth: 6, verifiedBlockHeight: 900000,
    verifiedBlockHash: '1'.repeat(64), journalCycle: 0,
  };
  const oldPosted = await ensureWalletTransactionJournaled(uid, oldGeneration);
  assert.equal(oldPosted.action, 'posted');
  const oldReorg = await ensureWalletTransactionJournaled(uid, {
    ...oldGeneration, status: 'reorged', isVerifiedOnChain: false,
  });
  assert.equal(oldReorg.action, 'reversed');
  const newGeneration: WalletTransaction = {
    ...oldGeneration, status: 'confirmed', note: 'generation one fixture',
    verifiedBlockHeight: 900001, verifiedBlockHash: '2'.repeat(64), journalCycle: 1,
  };
  const newPosted = await ensureWalletTransactionJournaled(uid, newGeneration);
  assert.equal(newPosted.action, 'posted');
  await pool.query(
    `INSERT INTO workspaces (user_id, state_json, updated_at)
     VALUES ($1, $2::jsonb, now())
     ON CONFLICT (user_id) DO UPDATE SET state_json = EXCLUDED.state_json, updated_at = now()`,
    [user.id, JSON.stringify({ transactions: [newGeneration], approvals: [] })],
  );
  await pool.query(
    `INSERT INTO ledger_transactions
      (user_id, tx_ref, timestamp, tx_type, asset, network, amount, fee,
       counterparty, status, note, is_verified_on_chain, confirmation_depth,
       verified_block_height, verified_block_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     ON CONFLICT (user_id, tx_ref) DO UPDATE SET
       timestamp=EXCLUDED.timestamp, tx_type=EXCLUDED.tx_type, asset=EXCLUDED.asset,
       network=EXCLUDED.network, amount=EXCLUDED.amount, fee=EXCLUDED.fee,
       counterparty=EXCLUDED.counterparty, status=EXCLUDED.status, note=EXCLUDED.note,
       is_verified_on_chain=EXCLUDED.is_verified_on_chain,
       confirmation_depth=EXCLUDED.confirmation_depth,
       verified_block_height=EXCLUDED.verified_block_height,
       verified_block_hash=EXCLUDED.verified_block_hash`,
    [user.id, generationTxId, newGeneration.timestamp, newGeneration.type, 'BTC',
      'Bitcoin Mainnet', newGeneration.amount, newGeneration.fee,
      newGeneration.counterparty, 'confirmed', newGeneration.note, true, 6,
      newGeneration.verifiedBlockHeight, newGeneration.verifiedBlockHash],
  );
  const delayedBackfill = await backfillHistoricalWalletJournal(uid);
  assert.equal(delayedBackfill.skipped, 0);
  const generationEntries = await pool.query(
    `SELECT id::text, idempotency_key, status, reversal_of::text
       FROM journal_entries
      WHERE user_id = $1 AND idempotency_key LIKE $2
      ORDER BY id`,
    [user.id, `wallet-tx:${generationTxId}:%`],
  );
  const newerKey = `wallet-tx:${generationTxId}:confirmed:cycle-1:block-${'2'.repeat(64)}`;
  const newerEntry = generationEntries.rows.find((row) => row.idempotency_key === newerKey);
  assert.ok(newerEntry, 'new generation journal entry must remain present');
  assert.equal(newerEntry.status, 'posted', 'delayed backfill must not reverse the newer generation');
  assert.ok(generationEntries.rows.some((row) => row.reversal_of === oldPosted.journalEntryId),
    'generation zero must retain its original reversal');

  // Race the live reorg journaler against historical backfill. Both paths
  // may discover the same original before either reversal wins; the original
  // entry lock must make the second caller replay the first reversal.
  const raceTxId = `reversal-race-${suffix}`;
  const raceConfirmed: WalletTransaction = {
    id: raceTxId, timestamp: new Date().toISOString(), type: 'incoming',
    asset: 'BTC', network: 'Bitcoin Mainnet', amount: 0.001, fee: 0,
    counterparty: 'reversal-race-fixture', status: 'confirmed',
    note: 'concurrent reversal fixture', isVerifiedOnChain: true,
    confirmationDepth: 6, verifiedBlockHeight: 900010,
    verifiedBlockHash: '3'.repeat(64), journalCycle: 0,
  };
  const raceOriginal = await ensureWalletTransactionJournaled(uid, raceConfirmed);
  assert.equal(raceOriginal.action, 'posted');
  const raceReorg: WalletTransaction = { ...raceConfirmed, status: 'reorged', isVerifiedOnChain: false };
  await pool.query(
    `INSERT INTO workspaces (user_id, state_json, updated_at)
     VALUES ($1, $2::jsonb, now())
     ON CONFLICT (user_id) DO UPDATE SET state_json = EXCLUDED.state_json, updated_at = now()`,
    [user.id, JSON.stringify({ transactions: [newGeneration, raceReorg], approvals: [] })],
  );
  await pool.query(
    `INSERT INTO ledger_transactions
      (user_id, tx_ref, timestamp, tx_type, asset, network, amount, fee,
       counterparty, status, note, is_verified_on_chain, confirmation_depth,
       verified_block_height, verified_block_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'reorged',$10,false,$11,$12,$13)`,
    [user.id, raceTxId, raceReorg.timestamp, raceReorg.type, 'BTC',
      'Bitcoin Mainnet', raceReorg.amount, raceReorg.fee,
      raceReorg.counterparty, raceReorg.note, raceReorg.confirmationDepth,
      raceReorg.verifiedBlockHeight, raceReorg.verifiedBlockHash],
  );
  const concurrentReversals = await Promise.all([
    ensureWalletTransactionJournaled(uid, raceReorg),
    backfillHistoricalWalletJournal(uid),
  ]);
  assert.equal(concurrentReversals[0].action, 'reversed');
  const raceReversalRows = await pool.query(
    `SELECT id::text, idempotency_key, reversal_of::text, status
       FROM journal_entries
      WHERE user_id = $1 AND reversal_of = $2 AND status = 'posted'`,
    [user.id, raceOriginal.journalEntryId],
  );
  assert.equal(raceReversalRows.rowCount, 1,
    'live reorg and historical backfill must create exactly one posted reversal for the original entry');

  const concurrentTx = makeTransaction(`concurrent-${suffix}`, 'a');
  const staleTx = makeTransaction(`stale-${suffix}`, 'b');
  const duplicateDeliveryTx = makeTransaction(`duplicate-delivery-${suffix}`, 'c');
  const crashReplayTx = makeTransaction(`crash-replay-${suffix}`, 'f');

  const { getWalletJournalEventKey } = await import('../lib/walletJournalPolicy.ts');
  const insertOutbox = async (tx: WalletTransaction, status: 'pending' | 'processing') => {
    await pool.query(
      `INSERT INTO wallet_journal_outbox
        (user_id, event_key, tx_ref, payload_json, status, available_at, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, now() - interval '10 minutes', 
         CASE WHEN $5 = 'processing' THEN now() - interval '10 minutes' ELSE now() END)
       ON CONFLICT (user_id, event_key) DO NOTHING`,
      [user.id, getWalletJournalEventKey(tx), tx.id, JSON.stringify(tx), status],
    );
  };

  // Simulate a worker crash after the journal transaction commits but before
  // the outbox row is marked processed. A later drain must replay idempotently.
  await insertOutbox(crashReplayTx, 'pending');
  const firstPosting = await ensureWalletTransactionJournaled(uid, crashReplayTx);
  assert.ok(firstPosting.journalEntryId, 'the simulated pre-crash journal operation must commit');
  assert.equal(firstPosting.action, 'posted');

  const replayDrain = await drainWalletJournalOutbox(uid, 1);
  assert.equal(replayDrain.processed, 1, 'the replay must finish the durable outbox marker');
  const replayOutbox = await pool.query(
    'SELECT status FROM wallet_journal_outbox WHERE user_id = $1 AND event_key = $2',
    [user.id, getWalletJournalEventKey(crashReplayTx)],
  );
  assert.equal(replayOutbox.rows[0].status, 'processed');
  const replayJournal = await pool.query(
    'SELECT count(*)::int AS count FROM journal_entries WHERE user_id = $1 AND id = $2 AND status = \'posted\'',
    [user.id, firstPosting.journalEntryId],
  );
  assert.equal(Number(replayJournal.rows[0].count), 1,
    'replaying after a crash must leave exactly one posted journal entry');

  await insertOutbox(concurrentTx, 'pending');
  await insertOutbox(staleTx, 'processing');
  // Simulate the same confirmed settlement being delivered twice through
  // distinct outbox event identities (e.g. replay from a repaired producer).
  await insertOutbox(duplicateDeliveryTx, 'pending');
  await pool.query(
    `INSERT INTO wallet_journal_outbox
      (user_id, event_key, tx_ref, payload_json, status, available_at)
     VALUES ($1, $2, $3, $4::jsonb, 'pending', now() - interval '10 minutes')
     ON CONFLICT (user_id, event_key) DO NOTHING`,
    [user.id, `duplicate-delivery-replay:${suffix}`, duplicateDeliveryTx.id, JSON.stringify(duplicateDeliveryTx)],
  );

  // SKIP LOCKED workers may legitimately return no work while another
  // worker owns the only eligible row in its claim window. Run bounded waves
  // until all four rows have been claimed instead of assuming one wave drains
  // more rows than its workers actually acquired.
  let totalProcessed = 0;
  for (let wave = 0; wave < 8 && totalProcessed < 4; wave++) {
    const concurrentDrains = await Promise.all(
      Array.from({ length: 8 }, () => drainWalletJournalOutbox(uid, 1)),
    );
    totalProcessed += concurrentDrains.reduce((sum, result) => sum + result.processed, 0);
  }
  assert.equal(totalProcessed, 4,
    'Concurrent workers must eventually process pending, stale, and duplicate-delivery events.');

  const eventKeys = [getWalletJournalEventKey(concurrentTx), getWalletJournalEventKey(staleTx), getWalletJournalEventKey(duplicateDeliveryTx), `duplicate-delivery-replay:${suffix}`];
  const outboxRows = await pool.query(
    'SELECT event_key, status, attempts FROM wallet_journal_outbox WHERE user_id = $1 AND event_key = ANY($2::text[])',
    [user.id, eventKeys],
  );
  assert.equal(outboxRows.rowCount, 4);
  assert.ok(outboxRows.rows.every((row) => row.status === 'processed'));
  assert.ok(outboxRows.rows.every((row) => row.attempts >= 1));

  const journalRows = await pool.query(
    'SELECT idempotency_key FROM journal_entries WHERE user_id = $1 AND idempotency_key = ANY($2::text[]) AND status = \'posted\'',
    [user.id, eventKeys],
  );
  assert.equal(journalRows.rowCount, 3, 'Duplicate delivery must produce only one posted journal entry for the same settlement.');

  // A reclaimed stale task receives a new fencing token. The original
  // worker may finish later, but it must not finalize the newer claim.
  const fencedTx = makeTransaction(`fenced-${suffix}`, 'e');
  await insertOutbox(fencedTx, 'processing');
  const fencedEventKey = getWalletJournalEventKey(fencedTx);
  const oldClaimToken = randomUUID();
  const newClaimToken = randomUUID();
  await pool.query(
    `UPDATE wallet_journal_outbox
        SET claim_token = $3, updated_at = now() - interval '10 minutes'
      WHERE user_id = $1 AND event_key = $2`,
    [user.id, fencedEventKey, oldClaimToken],
  );
  const reclaimed = await pool.query(
    `UPDATE wallet_journal_outbox
        SET claim_token = $3, updated_at = now(), attempts = attempts + 1
      WHERE user_id = $1 AND event_key = $2
        AND status = 'processing'
        AND updated_at < now() - interval '5 minutes'
      RETURNING id`,
    [user.id, fencedEventKey, newClaimToken],
  );
  assert.equal(reclaimed.rowCount, 1, 'stale task must be reclaimable by a new worker');
  const staleFinalize = await pool.query(
    `UPDATE wallet_journal_outbox
        SET status = 'processed', claim_token = NULL, processed_at = now()
      WHERE user_id = $1 AND event_key = $2
        AND status = 'processing' AND claim_token = $3`,
    [user.id, fencedEventKey, oldClaimToken],
  );
  assert.equal(staleFinalize.rowCount, 0, 'old worker must not finalize a task reclaimed by a newer worker');
  const staleSideEffectClaim = await pool.query(
    `SELECT id FROM wallet_journal_outbox
      WHERE user_id = $1 AND event_key = $2
        AND status = 'processing' AND claim_token = $3
      FOR UPDATE`,
    [user.id, fencedEventKey, oldClaimToken],
  );
  assert.equal(staleSideEffectClaim.rowCount, 0,
    'a superseded worker must fail the claim-lock check before posting a journal side effect');
  const currentSideEffectClaim = await pool.query(
    `SELECT id FROM wallet_journal_outbox
      WHERE user_id = $1 AND event_key = $2
        AND status = 'processing' AND claim_token = $3
      FOR UPDATE`,
    [user.id, fencedEventKey, newClaimToken],
  );
  assert.equal(currentSideEffectClaim.rowCount, 1,
    'the current claim owner must be able to lock the row for journal posting');
  const currentClaim = await pool.query(
    'SELECT status, claim_token FROM wallet_journal_outbox WHERE user_id = $1 AND event_key = $2',
    [user.id, fencedEventKey],
  );
  assert.equal(currentClaim.rows[0].status, 'processing');
  assert.equal(currentClaim.rows[0].claim_token, newClaimToken);
  await pool.query(
    `UPDATE wallet_journal_outbox
        SET status = 'pending', claim_token = NULL, available_at = now()
      WHERE user_id = $1 AND event_key = $2 AND claim_token = $3`,
    [user.id, fencedEventKey, newClaimToken],
  );

  // Emergency stop after claim but before execution must preserve the row
  // and return it to pending rather than losing or falsely processing it.
  const pausedTx = makeTransaction(`paused-${suffix}`, 'd');
  await insertOutbox(pausedTx, 'pending');
  const stopController = new AbortController();
  stopController.abort(new Error('Owner emergency stop'));
  const pausedResult = await drainWalletJournalOutbox(uid, 10, stopController.signal);
  assert.equal(pausedResult.processed, 0);
  const pausedRow = await pool.query(
    'SELECT status, last_error FROM wallet_journal_outbox WHERE user_id = $1 AND event_key = $2',
    [user.id, getWalletJournalEventKey(pausedTx)],
  );
  assert.equal(pausedRow.rowCount, 1);
  assert.equal(pausedRow.rows[0].status, 'pending');
  assert.match(pausedRow.rows[0].last_error, /emergency stop/i);
  } finally {
    try {
      if (fixtureUserId !== undefined) {
        // Delete only this test's rows. The user fixture is unique per run;
        // remove dependent journal/outbox/ledger rows before the owner row.
        await pool.query('DELETE FROM wallet_journal_outbox WHERE user_id = $1', [fixtureUserId]);
        await pool.query('DELETE FROM workspaces WHERE user_id = $1', [fixtureUserId]);
        await pool.query('DELETE FROM journal_lines WHERE user_id = $1', [fixtureUserId]);
        await pool.query('DELETE FROM journal_entries WHERE user_id = $1', [fixtureUserId]);
        await pool.query('DELETE FROM journal_accounts WHERE user_id = $1', [fixtureUserId]);
        await pool.query('DELETE FROM ledger_transactions WHERE user_id = $1', [fixtureUserId]);
        await pool.query('DELETE FROM users WHERE id = $1 AND uid = $2', [fixtureUserId, uid]);
      }
    } finally {
      try {
        // Restore only while this test still owns the singleton update.
        // Never overwrite a concurrent owner/admin stop transition.
        if (priorControl) {
          await pool.query(
            `UPDATE jerry_execution_control
                SET stopped = $1, epoch = epoch + 1, reason = $2,
                    updated_by = $3, updated_at = now()
              WHERE id = 1 AND updated_by = 'test-fixture'`,
            [priorControl.stopped, priorControl.reason, priorControl.updated_by],
          );
        }
      } finally {
        await pool.end();
      }
    }
  }
});


test('wallet journal retries use bounded exponential backoff', () => {
  assert.equal(getWalletJournalRetryDelayMs(1), 15_000);
  assert.equal(getWalletJournalRetryDelayMs(2), 30_000);
  assert.equal(getWalletJournalRetryDelayMs(3), 60_000);
  assert.equal(getWalletJournalRetryDelayMs(8), 1_920_000);
  assert.equal(getWalletJournalRetryDelayMs(20), 3_600_000);
  assert.equal(getWalletJournalRetryDelayMs(Number.MAX_SAFE_INTEGER), 3_600_000);
  assert.equal(getWalletJournalRetryDelayMs(0), 15_000);
  assert.equal(getWalletJournalRetryDelayMs(-5), 15_000);
});

  assert.equal(isEligibleWalletJournalEvent(transaction({ status: 'reorged', asset: 'ETH', isVerifiedOnChain: false })), false);
  assert.equal(isEligibleWalletJournalEvent(transaction({ status: 'reorged', network: 'Bitcoin Testnet', isVerifiedOnChain: false })), false);
  assert.equal(isEligibleWalletJournalEvent(transaction({ status: 'reorged', isVerifiedOnChain: false })), true);
});

test('eligible: confirmed Bitcoin mainnet transaction with independent on-chain verification', () => {
  assert.equal(isEligibleWalletJournalEvent(transaction()), true);
});

test('eligible: reorged Bitcoin mainnet transaction queues reversal handling', () => {
  assert.equal(isEligibleWalletJournalEvent(transaction({ status: 'reorged', isVerifiedOnChain: false })), true);
});

test('ineligible: pending or unverified confirmed Bitcoin transaction', () => {
  assert.equal(isEligibleWalletJournalEvent(transaction({ status: 'pending_approval' })), false);
  assert.equal(isEligibleWalletJournalEvent(transaction({ isVerifiedOnChain: false })), false);
});

test('ineligible: non-Bitcoin assets and non-mainnet networks', () => {
  assert.equal(isEligibleWalletJournalEvent(transaction({ asset: 'ETH' as unknown as 'BTC' })), false);
  assert.equal(isEligibleWalletJournalEvent(transaction({ network: 'Bitcoin Testnet' })), false);
});

test('journal event identity changes across block generations and reorg cycles', () => {
  const firstConfirmation = transaction({ verifiedBlockHash: 'a'.repeat(64), journalCycle: 0 });
  const firstReorg = transaction({ status: 'reorged', isVerifiedOnChain: false, verifiedBlockHash: 'a'.repeat(64), journalCycle: 0 });
  const secondConfirmation = transaction({ verifiedBlockHash: 'b'.repeat(64), journalCycle: 1 });
  const repeatedBlockAfterReorg = transaction({ verifiedBlockHash: 'a'.repeat(64), journalCycle: 1 });
  assert.notEqual(getWalletJournalEventKey(firstConfirmation), getWalletJournalEventKey(secondConfirmation));
  assert.notEqual(getWalletJournalEventKey(firstConfirmation), getWalletJournalEventKey(repeatedBlockAfterReorg));
  assert.notEqual(getWalletJournalEventKey(firstReorg), getWalletJournalEventKey(firstConfirmation));
  assert.notEqual(getWalletJournalEventKey(firstConfirmation), getWalletJournalEventKey(transaction({ verifiedBlockHash: 'a'.repeat(64), journalCycle: 1 })));
});


test('PostgreSQL outbox workers claim each event once and recover stale processing rows', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Outbox integration requires a disposable PostgreSQL database name containing test/tenant.');

  const { createPool } = await import('../db/index.ts');
  const { getOrCreateUser } = await import('../db/users.ts');
  const { drainWalletJournalOutbox } = await import('../db/walletJournalOutbox.ts');
  const { randomUUID } = await import('node:crypto');
  const pool = createPool();
  const suffix = randomUUID();
  const uid = `outbox-test-${suffix}`;
  let fixtureUserId: number | undefined;
  let priorControl: { stopped: boolean; reason: string | null; updated_by: string | null } | undefined;

  try {
    // Preserve the pre-test shared latch. Epoch remains monotonic when it is
    // restored, rather than rewinding to the captured value.
    const controlSnapshot = await pool.query(
      'SELECT stopped, reason, updated_by FROM jerry_execution_control WHERE id = 1',
    );
    assert.equal(controlSnapshot.rowCount, 1, 'shared execution control singleton must exist');
    priorControl = controlSnapshot.rows[0];
    // This disposable integration fixture explicitly enables workers.
    await pool.query("UPDATE jerry_execution_control SET stopped=false, epoch=epoch+1, reason='outbox integration fixture enabled', updated_by='test-fixture', updated_at=now() WHERE id=1");
  const user = await getOrCreateUser(uid, `outbox-${suffix}@example.invalid`);
  fixtureUserId = user.id;
  const makeTransaction = (id: string, block: string): WalletTransaction => ({
    id,
    timestamp: new Date().toISOString(),
    type: 'incoming',
    asset: 'BTC',
    network: 'Bitcoin Mainnet',
    amount: 0.001,
    fee: 0,
    counterparty: 'disposable-outbox-integration-test',
    status: 'confirmed',
    note: 'verified outbox integration fixture',
    isVerifiedOnChain: true,
    confirmationDepth: 6,
    verifiedBlockHeight: 900000,
    verifiedBlockHash: block.repeat(64),
    journalCycle: 0,
  });

  const concurrentTx = makeTransaction(`concurrent-${suffix}`, 'a');
  const staleTx = makeTransaction(`stale-${suffix}`, 'b');
  const duplicateDeliveryTx = makeTransaction(`duplicate-delivery-${suffix}`, 'c');
  const crashReplayTx = makeTransaction(`crash-replay-${suffix}`, 'f');
  const { ensureWalletTransactionJournaled } = await import('../db/walletJournal.ts');

  const { getWalletJournalEventKey } = await import('../lib/walletJournalPolicy.ts');
  const insertOutbox = async (tx: WalletTransaction, status: 'pending' | 'processing') => {
    await pool.query(
      `INSERT INTO wallet_journal_outbox
        (user_id, event_key, tx_ref, payload_json, status, available_at, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, now() - interval '10 minutes', 
         CASE WHEN $5 = 'processing' THEN now() - interval '10 minutes' ELSE now() END)
       ON CONFLICT (user_id, event_key) DO NOTHING`,
      [user.id, getWalletJournalEventKey(tx), tx.id, JSON.stringify(tx), status],
    );
  };

  // Simulate a worker crash after the journal transaction commits but before
  // the outbox row is marked processed. A later drain must replay idempotently.
  await insertOutbox(crashReplayTx, 'pending');
  const firstPosting = await ensureWalletTransactionJournaled(uid, crashReplayTx);
  assert.ok(firstPosting.journalEntryId, 'the simulated pre-crash journal operation must commit');
  assert.equal(firstPosting.action, 'posted');

  const replayDrain = await drainWalletJournalOutbox(uid, 1);
  assert.equal(replayDrain.processed, 1, 'the replay must finish the durable outbox marker');
  const replayOutbox = await pool.query(
    'SELECT status FROM wallet_journal_outbox WHERE user_id = $1 AND event_key = $2',
    [user.id, getWalletJournalEventKey(crashReplayTx)],
  );
  assert.equal(replayOutbox.rows[0].status, 'processed');
  const replayJournal = await pool.query(
    'SELECT count(*)::int AS count FROM journal_entries WHERE user_id = $1 AND id = $2 AND status = \'posted\'',
    [user.id, firstPosting.journalEntryId],
  );
  assert.equal(Number(replayJournal.rows[0].count), 1,
    'replaying after a crash must leave exactly one posted journal entry');

  await insertOutbox(concurrentTx, 'pending');
  await insertOutbox(staleTx, 'processing');
  // Simulate the same confirmed settlement being delivered twice through
  // distinct outbox event identities (e.g. replay from a repaired producer).
  await insertOutbox(duplicateDeliveryTx, 'pending');
  await pool.query(
    `INSERT INTO wallet_journal_outbox
      (user_id, event_key, tx_ref, payload_json, status, available_at)
     VALUES ($1, $2, $3, $4::jsonb, 'pending', now() - interval '10 minutes')
     ON CONFLICT (user_id, event_key) DO NOTHING`,
    [user.id, `duplicate-delivery-replay:${suffix}`, duplicateDeliveryTx.id, JSON.stringify(duplicateDeliveryTx)],
  );

  // SKIP LOCKED workers may legitimately return no work while another
  // worker owns the only eligible row in its claim window. Run bounded waves
  // until all four rows have been claimed instead of assuming one wave drains
  // more rows than its workers actually acquired.
  let totalProcessed = 0;
  for (let wave = 0; wave < 8 && totalProcessed < 4; wave++) {
    const concurrentDrains = await Promise.all(
      Array.from({ length: 8 }, () => drainWalletJournalOutbox(uid, 1)),
    );
    totalProcessed += concurrentDrains.reduce((sum, result) => sum + result.processed, 0);
  }
  assert.equal(totalProcessed, 4,
    'Concurrent workers must eventually process pending, stale, and duplicate-delivery events.');

  const eventKeys = [getWalletJournalEventKey(concurrentTx), getWalletJournalEventKey(staleTx), getWalletJournalEventKey(duplicateDeliveryTx), `duplicate-delivery-replay:${suffix}`];
  const outboxRows = await pool.query(
    'SELECT event_key, status, attempts FROM wallet_journal_outbox WHERE user_id = $1 AND event_key = ANY($2::text[])',
    [user.id, eventKeys],
  );
  assert.equal(outboxRows.rowCount, 4);
  assert.ok(outboxRows.rows.every((row) => row.status === 'processed'));
  assert.ok(outboxRows.rows.every((row) => row.attempts >= 1));

  const journalRows = await pool.query(
    'SELECT idempotency_key FROM journal_entries WHERE user_id = $1 AND idempotency_key = ANY($2::text[]) AND status = \'posted\'',
    [user.id, eventKeys],
  );
  assert.equal(journalRows.rowCount, 3, 'Duplicate delivery must produce only one posted journal entry for the same settlement.');

  // A reclaimed stale task receives a new fencing token. The original
  // worker may finish later, but it must not finalize the newer claim.
  const fencedTx = makeTransaction(`fenced-${suffix}`, 'e');
  await insertOutbox(fencedTx, 'processing');
  const fencedEventKey = getWalletJournalEventKey(fencedTx);
  const oldClaimToken = randomUUID();
  const newClaimToken = randomUUID();
  await pool.query(
    `UPDATE wallet_journal_outbox
        SET claim_token = $3, updated_at = now() - interval '10 minutes'
      WHERE user_id = $1 AND event_key = $2`,
    [user.id, fencedEventKey, oldClaimToken],
  );
  const reclaimed = await pool.query(
    `UPDATE wallet_journal_outbox
        SET claim_token = $3, updated_at = now(), attempts = attempts + 1
      WHERE user_id = $1 AND event_key = $2
        AND status = 'processing'
        AND updated_at < now() - interval '5 minutes'
      RETURNING id`,
    [user.id, fencedEventKey, newClaimToken],
  );
  assert.equal(reclaimed.rowCount, 1, 'stale task must be reclaimable by a new worker');
  const staleFinalize = await pool.query(
    `UPDATE wallet_journal_outbox
        SET status = 'processed', claim_token = NULL, processed_at = now()
      WHERE user_id = $1 AND event_key = $2
        AND status = 'processing' AND claim_token = $3`,
    [user.id, fencedEventKey, oldClaimToken],
  );
  assert.equal(staleFinalize.rowCount, 0, 'old worker must not finalize a task reclaimed by a newer worker');
  const staleSideEffectClaim = await pool.query(
    `SELECT id FROM wallet_journal_outbox
      WHERE user_id = $1 AND event_key = $2
        AND status = 'processing' AND claim_token = $3
      FOR UPDATE`,
    [user.id, fencedEventKey, oldClaimToken],
  );
  assert.equal(staleSideEffectClaim.rowCount, 0,
    'a superseded worker must fail the claim-lock check before posting a journal side effect');
  const currentSideEffectClaim = await pool.query(
    `SELECT id FROM wallet_journal_outbox
      WHERE user_id = $1 AND event_key = $2
        AND status = 'processing' AND claim_token = $3
      FOR UPDATE`,
    [user.id, fencedEventKey, newClaimToken],
  );
  assert.equal(currentSideEffectClaim.rowCount, 1,
    'the current claim owner must be able to lock the row for journal posting');
  const currentClaim = await pool.query(
    'SELECT status, claim_token FROM wallet_journal_outbox WHERE user_id = $1 AND event_key = $2',
    [user.id, fencedEventKey],
  );
  assert.equal(currentClaim.rows[0].status, 'processing');
  assert.equal(currentClaim.rows[0].claim_token, newClaimToken);
  await pool.query(
    `UPDATE wallet_journal_outbox
        SET status = 'pending', claim_token = NULL, available_at = now()
      WHERE user_id = $1 AND event_key = $2 AND claim_token = $3`,
    [user.id, fencedEventKey, newClaimToken],
  );

  // Emergency stop after claim but before execution must preserve the row
  // and return it to pending rather than losing or falsely processing it.
  const pausedTx = makeTransaction(`paused-${suffix}`, 'd');
  await insertOutbox(pausedTx, 'pending');
  const stopController = new AbortController();
  stopController.abort(new Error('Owner emergency stop'));
  const pausedResult = await drainWalletJournalOutbox(uid, 10, stopController.signal);
  assert.equal(pausedResult.processed, 0);
  const pausedRow = await pool.query(
    'SELECT status, last_error FROM wallet_journal_outbox WHERE user_id = $1 AND event_key = $2',
    [user.id, getWalletJournalEventKey(pausedTx)],
  );
  assert.equal(pausedRow.rowCount, 1);
  assert.equal(pausedRow.rows[0].status, 'pending');
  assert.match(pausedRow.rows[0].last_error, /emergency stop/i);
  } finally {
    try {
      if (fixtureUserId !== undefined) {
        // Delete only this test's rows. The user fixture is unique per run;
        // remove dependent journal/outbox/ledger rows before the owner row.
        await pool.query('DELETE FROM wallet_journal_outbox WHERE user_id = $1', [fixtureUserId]);
        await pool.query('DELETE FROM journal_lines WHERE user_id = $1', [fixtureUserId]);
        await pool.query('DELETE FROM journal_entries WHERE user_id = $1', [fixtureUserId]);
        await pool.query('DELETE FROM journal_accounts WHERE user_id = $1', [fixtureUserId]);
        await pool.query('DELETE FROM ledger_transactions WHERE user_id = $1', [fixtureUserId]);
        await pool.query('DELETE FROM users WHERE id = $1 AND uid = $2', [fixtureUserId, uid]);
      }
    } finally {
      try {
        // Restore only while this test still owns the singleton update.
        // Never overwrite a concurrent owner/admin stop transition.
        if (priorControl) {
          await pool.query(
            `UPDATE jerry_execution_control
                SET stopped = $1, epoch = epoch + 1, reason = $2,
                    updated_by = $3, updated_at = now()
              WHERE id = 1 AND updated_by = 'test-fixture'`,
            [priorControl.stopped, priorControl.reason, priorControl.updated_by],
          );
        }
      } finally {
        await pool.end();
      }
    }
  }
});


test('wallet journal retries use bounded exponential backoff', () => {
  assert.equal(getWalletJournalRetryDelayMs(1), 15_000);
  assert.equal(getWalletJournalRetryDelayMs(2), 30_000);
  assert.equal(getWalletJournalRetryDelayMs(3), 60_000);
  assert.equal(getWalletJournalRetryDelayMs(8), 1_920_000);
  assert.equal(getWalletJournalRetryDelayMs(20), 3_600_000);
  assert.equal(getWalletJournalRetryDelayMs(Number.MAX_SAFE_INTEGER), 3_600_000);
  assert.equal(getWalletJournalRetryDelayMs(0), 15_000);
  assert.equal(getWalletJournalRetryDelayMs(-5), 15_000);
});


test('journal generation advances only after approved re-confirmation', () => {
  assert.equal(getNextWalletJournalCycle('reorged', 0, true, true), 1);
  assert.equal(getNextWalletJournalCycle('reorged', 4, true, true), 5);
  assert.equal(getNextWalletJournalCycle('reorged', 4, false, true), 4);
  assert.equal(getNextWalletJournalCycle('reorged', 4, true, false), 4);
  assert.equal(getNextWalletJournalCycle('confirmed', 4, true, true), 4);
  assert.equal(getNextWalletJournalCycle('pending_approval', undefined, true, true), 0);
  assert.throws(() => getNextWalletJournalCycle('reorged', -1, true, true), /generation is invalid/i);
  assert.throws(() => getNextWalletJournalCycle('reorged', Number.MAX_SAFE_INTEGER, true, true), /generation exhausted/i);
});
