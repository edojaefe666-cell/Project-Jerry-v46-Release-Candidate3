import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLegacyWalletSatoshis } from './financialReconciliationMath.ts';
import { auditReorgedWalletTransactionGenerations, auditWalletJournalEntries } from '../db/financialReconciliation.ts';

test('legacy BTC wallet balance is derived only from confirmed verified transactions', () => {
  assert.equal(calculateLegacyWalletSatoshis([
    { txType: 'incoming', amount: 1, fee: 0, status: 'confirmed', isVerifiedOnChain: true },
    { txType: 'outgoing', amount: 0.25, fee: 0.00001, status: 'confirmed', isVerifiedOnChain: true },
    { txType: 'incoming', amount: 9, fee: 0, status: 'pending_approval', isVerifiedOnChain: false },
    { txType: 'incoming', amount: 5, fee: 0, status: 'reorged', isVerifiedOnChain: false },
  ]), '74999000');
});

test('reconciliation source is tenant scoped and production backfill is fail-closed', async () => {
  const fs = await import('node:fs/promises');
  const source = await fs.readFile(new URL('../db/financialReconciliation.ts', import.meta.url), 'utf8');
  const server = await fs.readFile(new URL('../../server.ts', import.meta.url), 'utf8');
  assert.match(source, /WHERE u\.uid = \$1/);
  assert.match(source, /wallet-tx:/);
  assert.match(server, /JERRY_ALLOW_FINANCIAL_BACKFILL/);
  assert.match(server, /Historical financial backfill is disabled in production/);
});

test('financial-truth audit distinguishes an exact missing reversal from an ambiguous generation', () => {
  const rows = [
    { id: '100', idempotency_key: `wallet-tx:tx-gen:confirmed:cycle-0:block-${'a'.repeat(64)}`, reversal_of: null, status: 'posted' },
    { id: '101', idempotency_key: `wallet-tx:tx-gen:reorg-reversal:cycle-0:block-${'a'.repeat(64)}`, reversal_of: '100', status: 'posted' },
    { id: '102', idempotency_key: `wallet-tx:tx-gen:confirmed:cycle-1:block-${'b'.repeat(64)}`, reversal_of: null, status: 'posted' },
    { id: '103', idempotency_key: `wallet-tx:tx-ambiguous:confirmed:cycle-0:block-${'c'.repeat(64)}`, reversal_of: null, status: 'posted' },
  ];
  const result = auditReorgedWalletTransactionGenerations([
    { txRef: 'tx-gen', journalCycleText: '1', verifiedBlockHash: 'b'.repeat(64), verifiedBlockHeight: 900001 },
    { txRef: 'tx-ambiguous', journalCycleText: '2', verifiedBlockHash: 'd'.repeat(64), verifiedBlockHeight: 900002 },
    { txRef: 'tx-no-journal', journalCycleText: '0' },
  ], rows, auditWalletJournalEntries(rows));
  assert.deepEqual(result.missingReversalTransactions, ['tx-gen']);
  assert.deepEqual(result.ambiguousGenerationTransactions, ['tx-ambiguous']);
});

test('financial-truth audit treats malformed generation metadata as ambiguous', () => {
  const rows = [
    { id: '110', idempotency_key: `wallet-tx:tx-invalid:confirmed:cycle-0:block-${'e'.repeat(64)}`, reversal_of: null, status: 'posted' },
  ];
  const result = auditReorgedWalletTransactionGenerations([
    { txRef: 'tx-invalid', journalCycleText: 'not-a-cycle', verifiedBlockHash: 'e'.repeat(64) },
  ], rows, auditWalletJournalEntries(rows));
  assert.deepEqual(result.missingReversalTransactions, []);
  assert.deepEqual(result.ambiguousGenerationTransactions, ['tx-invalid']);
});

test('financial-truth audit only uses legacy confirmation keys when generation evidence is absent', () => {
  const rows = [
    { id: '120', idempotency_key: 'wallet-tx:tx-legacy-a:confirmed', reversal_of: null, status: 'posted' },
    { id: '121', idempotency_key: 'wallet-tx:tx-legacy-b:confirmed:cycle-1:block-f', reversal_of: null, status: 'posted' },
  ];
  const result = auditReorgedWalletTransactionGenerations([
    { txRef: 'tx-legacy-a' },
    { txRef: 'tx-legacy-b' },
  ], rows, auditWalletJournalEntries(rows));
  assert.deepEqual(result.missingReversalTransactions, ['tx-legacy-a']);
  assert.deepEqual(result.ambiguousGenerationTransactions, ['tx-legacy-b']);
});

test('financial-truth audit classifies a mis-keyed reversal as ambiguous, not missing', () => {
  const rows = [
    { id: '130', idempotency_key: `wallet-tx:tx-miskey:confirmed:cycle-1:block-${'1'.repeat(64)}`, reversal_of: null, status: 'posted' },
    { id: '131', idempotency_key: `wallet-tx:tx-miskey:reorg-reversal:cycle-2:block-${'2'.repeat(64)}`, reversal_of: '130', status: 'posted' },
  ];
  const result = auditReorgedWalletTransactionGenerations([
    { txRef: 'tx-miskey', journalCycleText: '1', verifiedBlockHash: '1'.repeat(64), verifiedBlockHeight: 900010 },
  ], rows, auditWalletJournalEntries(rows));
  assert.deepEqual(result.missingReversalTransactions, []);
  assert.deepEqual(result.ambiguousGenerationTransactions, ['tx-miskey']);
});
