import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const optedIn = process.env.JERRY_REALIZED_REVENUE_TEST_DATABASE === '1';
const dbName = process.env.SQL_DB_NAME ?? '';

test('PostgreSQL verified realized revenue binds owner approval, journal generation, reversals and tenant scope', {
  skip: !optedIn
    ? 'Set JERRY_REALIZED_REVENUE_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async (t) => {
  assert.notEqual(process.env.NODE_ENV, 'production',
    'Realized-revenue integration tests must never run in production.');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(dbName),
    'Integration requires SQL_HOST, SQL_USER and a disposable SQL_DB_NAME containing test/tenant.');

  const { createPool } = await import('./index.ts');
  const { getOrCreateUser, saveWorkspaceForUser } = await import('./users.ts');
  const { updateSharedExecutionControl } = await import('./executionControl.ts');
  const { postJournalEntry, reversePostedJournalEntry } = await import('./journal.ts');
  const { getVerifiedRealizedRevenueForUser } = await import('./financialReconciliation.ts');
  const { INITIAL_JERRY_STATE } = await import('../lib/seedData.ts');
  const pool = createPool();
  const suffix = randomUUID();
  const uid = `realized-revenue-test-${suffix}`;
  const otherUid = `realized-revenue-other-${suffix}`;
  const email = `realized-revenue-${suffix}@example.invalid`;
  const otherEmail = `other-realized-revenue-${suffix}@example.invalid`;
  const owner = await getOrCreateUser(uid, email);
  await getOrCreateUser(otherUid, otherEmail);

  await updateSharedExecutionControl({
    stopped: false,
    actorUid: uid,
    reason: 'Disposable realized-revenue integration fixture enabled journal posting',
  });
  t.after(async () => {
    await updateSharedExecutionControl({
      stopped: true,
      actorUid: uid,
      reason: 'Disposable realized-revenue integration fixture cleanup stop',
    });
  });

  const now = new Date();
  const timestamp = now.toISOString();
  const valuationAt = new Date(now.getTime() - 10_000).toISOString();
  const blockA = 'a'.repeat(64);
  const blockB = 'b'.repeat(64);
  const approvedTxRef = `approved-${suffix}`;
  const pendingTxRef = `pending-${suffix}`;
  const staleTxRef = `stale-generation-${suffix}`;
  const approvedHash = 'c'.repeat(64);
  const pendingHash = 'd'.repeat(64);
  const staleHash = 'e'.repeat(64);
  const staleCurrentBlock = 'f'.repeat(64);
  const staleJournalBlock = '9'.repeat(64);
  const approvedId = `approval-approved-${suffix}`;
  const pendingId = `approval-pending-${suffix}`;
  const staleId = `approval-stale-${suffix}`;

  const makeTransaction = (id: string, txHash: string, blockHash: string, approvalId: string) => ({
    id,
    timestamp,
    type: 'business_revenue',
    asset: 'BTC',
    network: 'Bitcoin Mainnet',
    amount: 0.01,
    fee: 0,
    counterparty: 'integration-fixture',
    status: 'confirmed',
    note: 'Disposable verified settlement fixture',
    txHash,
    isVerifiedOnChain: true,
    confirmationDepth: 6,
    verifiedBlockHeight: 900000,
    verifiedBlockHash: blockHash,
    usdValue: 950,
    usdValuationAt: valuationAt,
    usdValuationSource: 'Coinbase BTC-USD spot API',
    settlementMode: 'on_chain',
    approvalId,
    journalCycle: 0,
  });

  const approvedTx = makeTransaction(approvedTxRef, approvedHash, blockA, approvedId);
  const pendingTx = makeTransaction(pendingTxRef, pendingHash, blockB, pendingId);
  const staleTx = makeTransaction(staleTxRef, staleHash, staleCurrentBlock, staleId);
  const state = {
    ...structuredClone(INITIAL_JERRY_STATE),
    transactions: [approvedTx, pendingTx, staleTx],
    approvals: [
      { id: approvedId, kind: 'wallet_income', subjectId: approvedTxRef, title: 'Approved fixture', reason: 'Integration test', requestedAt: timestamp, decision: 'approved' },
      { id: pendingId, kind: 'wallet_income', subjectId: pendingTxRef, title: 'Pending fixture', reason: 'Integration test', requestedAt: timestamp, decision: 'pending' },
      { id: staleId, kind: 'wallet_income', subjectId: staleTxRef, title: 'Stale generation fixture', reason: 'Integration test', requestedAt: timestamp, decision: 'approved' },
    ],
  };
  await saveWorkspaceForUser(uid, email, state as typeof INITIAL_JERRY_STATE);

  for (const [txRef, txHash, blockHash, approvalId] of [
    [approvedTxRef, approvedHash, blockA, approvedId],
    [pendingTxRef, pendingHash, blockB, pendingId],
    [staleTxRef, staleHash, staleCurrentBlock, staleId],
  ]) {
    await pool.query(
      `INSERT INTO ledger_transactions
        (user_id, tx_ref, timestamp, tx_type, asset, network, amount, usd_value,
         usd_valuation_at, usd_valuation_source, fee, counterparty, status, note,
         tx_hash, is_verified_on_chain, confirmation_depth, verified_block_height,
         verified_block_hash)
       VALUES ($1, $2, $3, 'business_revenue', 'BTC', 'Bitcoin Mainnet', 0.01,
         950, $4, 'Coinbase BTC-USD spot API', 0, 'integration-fixture',
         'confirmed', 'Disposable verified settlement fixture', $5, true, 6,
         900000, $6)`,
      [owner.id, txRef, timestamp, valuationAt, txHash, blockHash],
    );
    const journalBlockHash = txRef === staleTxRef ? staleJournalBlock : blockHash;
    await postJournalEntry({
      uid,
      idempotencyKey: `wallet-tx:${txRef}:confirmed:cycle-0:block-${journalBlockHash}`,
      description: 'Disposable verified BTC settlement journal',
      lines: [
        { accountCode: 'asset:btc:wallet', asset: 'BTC', debitUnits: '1000000', creditUnits: '0' },
        { accountCode: 'income:btc:settlement', asset: 'BTC', debitUnits: '0', creditUnits: '1000000' },
      ],
    });
  }

  const initial = await getVerifiedRealizedRevenueForUser(uid, timestamp);
  assert.equal(initial.allTimeUsd, 950,
    'Only the owner-approved settlement may contribute to realized revenue.');
  assert.equal(initial.transactionCount, 1);
  assert.equal(initial.excludedCount, 2,
    'Pending approval and a journal entry for the wrong block generation must be excluded.');

  const otherTenant = await getVerifiedRealizedRevenueForUser(otherUid, timestamp);
  assert.equal(otherTenant.allTimeUsd, 0);
  assert.equal(otherTenant.transactionCount, 0,
    'A different owner must not see another tenant settlement.');

  // Corrupt JSON shapes must fail the read rather than silently treating
  // malformed financial evidence as an empty or valid collection.
  await saveWorkspaceForUser(uid, email, {
    ...state,
    transactions: { malformed: true },
  } as unknown as typeof INITIAL_JERRY_STATE);
  await assert.rejects(
    getVerifiedRealizedRevenueForUser(uid, timestamp),
    "Malformed transaction collection must make the endpoint's data read fail closed.",
  );
  await saveWorkspaceForUser(uid, email, state as typeof INITIAL_JERRY_STATE);
  await saveWorkspaceForUser(uid, email, {
    ...state,
    approvals: { malformed: true },
  } as unknown as typeof INITIAL_JERRY_STATE);
  await assert.rejects(
    getVerifiedRealizedRevenueForUser(uid, timestamp),
    "Malformed approval collection must make the endpoint's data read fail closed.",
  );
  await saveWorkspaceForUser(uid, email, state as typeof INITIAL_JERRY_STATE);

  const original = await pool.query(
    `SELECT je.id::text
       FROM journal_entries je
      WHERE je.user_id = $1
        AND je.idempotency_key = $2
        AND je.status = 'posted'`,
    [owner.id, `wallet-tx:${approvedTxRef}:confirmed:cycle-0:block-${blockA}`],
  );
  assert.equal(original.rowCount, 1, 'The approved fixture must have exactly one posted journal generation.');
  await reversePostedJournalEntry({
    uid,
    originalEntryId: original.rows[0].id,
    idempotencyKey: `reorg-reversal-${suffix}`,
    description: 'Disposable reorg reversal fixture',
  });

  const afterReversal = await getVerifiedRealizedRevenueForUser(uid, timestamp);
  assert.equal(afterReversal.allTimeUsd, 0,
    'A posted reversal must remove the settlement from realized revenue.');
  assert.equal(afterReversal.transactionCount, 0);
  assert.equal(afterReversal.excludedCount, 3);
});
