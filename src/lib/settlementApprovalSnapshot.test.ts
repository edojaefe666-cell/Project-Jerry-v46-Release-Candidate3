import test from 'node:test';
import assert from 'node:assert/strict';
import type { WalletTransaction } from './types.ts';
import { createSettlementApprovalSnapshot, matchesSettlementApprovalSnapshot } from './settlementApprovalSnapshot.ts';

const transaction: WalletTransaction = {
  id: 'tx-1', timestamp: '2026-12-06T00:00:00.000Z', type: 'business_revenue',
  asset: 'BTC', network: 'Bitcoin Mainnet', amount: 0.01, fee: 0,
  counterparty: 'customer', status: 'pending_approval', note: 'settlement',
  txHash: 'A'.repeat(64), isVerifiedOnChain: true, settlementMode: 'on_chain',
  confirmationDepth: 6, verifiedBlockHeight: 900000, verifiedBlockHash: 'B'.repeat(64),
  approvalId: 'approval-1',
};

test('snapshot binds settlement identity and evidence fields', () => {
  const snapshot = createSettlementApprovalSnapshot(transaction);
  assert.equal(snapshot.txHash, 'a'.repeat(64));
  assert.equal(snapshot.verifiedBlockHash, 'b'.repeat(64));
  assert.equal(matchesSettlementApprovalSnapshot(transaction, snapshot, 'approval-1'), true);
});

test('snapshot rejects a changed transaction hash, block, amount, or destination', () => {
  const snapshot = createSettlementApprovalSnapshot(transaction);
  for (const changed of [
    { ...transaction, txHash: 'c'.repeat(64) },
    { ...transaction, verifiedBlockHeight: 900001 },
    { ...transaction, verifiedBlockHash: 'd'.repeat(64) },
    { ...transaction, amount: 0.02 },
    { ...transaction, counterparty: 'other-customer' },
    { ...transaction, status: 'reorged' as const },
    { ...transaction, isVerifiedOnChain: false },
  ]) {
    assert.equal(matchesSettlementApprovalSnapshot(changed, snapshot, 'approval-1'), false);
  }
});

test('snapshot rejects missing records and mismatched approval identity', () => {
  const snapshot = createSettlementApprovalSnapshot(transaction);
  assert.equal(matchesSettlementApprovalSnapshot(undefined, snapshot, 'approval-1'), false);
  assert.equal(matchesSettlementApprovalSnapshot(transaction, snapshot, 'another-approval'), false);
  assert.equal(matchesSettlementApprovalSnapshot(transaction, null, 'approval-1'), false);
});
