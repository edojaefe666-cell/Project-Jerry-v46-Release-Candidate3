import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fingerprintBitcoinSettlementEvidence,
  fingerprintForWalletTransaction,
  isReconciliationEvidenceStale,
  isEligibleBitcoinSettlementForReconciliation,
  selectBitcoinSettlementReversalCandidates,
} from './bitcoinReconciliationPolicy.ts';
import type { WalletTransaction } from './types.ts';

const evidence = {
  txHash: 'a'.repeat(64),
  receivingAddress: 'bc1qhistorical-address',
  amountSats: 125000,
  blockHash: 'b'.repeat(64),
  blockHeight: 900000,
};

function tx(overrides: Partial<WalletTransaction> = {}): WalletTransaction {
  return {
    id: 'settlement-1',
    timestamp: '2026-12-01T00:00:00.000Z',
    type: 'business_revenue',
    asset: 'BTC',
    network: 'Bitcoin Mainnet',
    amount: 0.00125,
    fee: 0,
    counterparty: 'test',
    status: 'confirmed',
    note: 'test settlement',
    txHash: evidence.txHash,
    isVerifiedOnChain: true,
    settlementMode: 'on_chain',
    verifiedAmountSats: evidence.amountSats,
    verifiedReceivingAddress: evidence.receivingAddress,
    verifiedBlockHash: evidence.blockHash,
    verifiedBlockHeight: evidence.blockHeight,
    reconciliationState: 'finalized',
    ...overrides,
  };
}

test('fingerprints canonical exact-satoshi settlement evidence deterministically', () => {
  const first = fingerprintBitcoinSettlementEvidence(evidence);
  const second = fingerprintBitcoinSettlementEvidence({ ...evidence, txHash: evidence.txHash.toUpperCase() });
  assert.match(first ?? '', /^[a-f0-9]{64}$/);
  assert.equal(first, second);
});

test('fingerprint changes when any canonical evidence field changes', () => {
  const baseline = fingerprintBitcoinSettlementEvidence(evidence);
  const variants = [
    { ...evidence, receivingAddress: 'bc1qdifferent-address' },
    { ...evidence, amountSats: evidence.amountSats + 1 },
    { ...evidence, blockHash: 'c'.repeat(64) },
    { ...evidence, blockHeight: evidence.blockHeight + 1 },
    { ...evidence, txHash: 'd'.repeat(64) },
  ];
  for (const variant of variants) {
    assert.notEqual(fingerprintBitcoinSettlementEvidence(variant), baseline);
  }
});

test('rejects incomplete or unsafe canonical evidence instead of deriving it from BTC floats', () => {
  assert.equal(fingerprintBitcoinSettlementEvidence({ ...evidence, amountSats: 0 }), undefined);
  assert.equal(fingerprintBitcoinSettlementEvidence({ ...evidence, amountSats: 1.5 }), undefined);
  assert.equal(fingerprintBitcoinSettlementEvidence({ ...evidence, blockHeight: 0 }), undefined);
  assert.equal(fingerprintBitcoinSettlementEvidence({ ...evidence, txHash: 'not-a-hash' }), undefined);
  assert.equal(fingerprintForWalletTransaction(tx({ verifiedAmountSats: undefined })), undefined);
  assert.equal(fingerprintForWalletTransaction(tx({ verifiedReceivingAddress: undefined })), undefined);
});

test('flags a baseline as stale when changed or no longer reconstructable', () => {
  const fingerprint = fingerprintBitcoinSettlementEvidence(evidence);
  assert.equal(isReconciliationEvidenceStale(fingerprint, fingerprint), false);
  assert.equal(isReconciliationEvidenceStale(fingerprint, 'f'.repeat(64)), true);
  assert.equal(isReconciliationEvidenceStale(fingerprint, undefined), true);
  assert.equal(isReconciliationEvidenceStale(undefined, undefined), false);
});

test('reconciliation eligibility is limited to on-chain Bitcoin Mainnet business settlements', () => {
  assert.equal(isEligibleBitcoinSettlementForReconciliation(tx()), true);
  assert.equal(isEligibleBitcoinSettlementForReconciliation(tx({ network: 'Bitcoin Testnet' })), false);
  assert.equal(isEligibleBitcoinSettlementForReconciliation(tx({ settlementMode: 'verified_ledger' })), false);
  assert.equal(isEligibleBitcoinSettlementForReconciliation(tx({ type: 'incoming' })), false);
  assert.equal(isEligibleBitcoinSettlementForReconciliation(tx({ status: 'pending_approval', isVerifiedOnChain: false })), false);
  assert.equal(isEligibleBitcoinSettlementForReconciliation(tx({ status: 'pending_approval', isVerifiedOnChain: true })), true);
  assert.equal(isEligibleBitcoinSettlementForReconciliation(tx({ status: 'reorged', reconciliationState: 'reorged' })), true);
});

test('reversal preflight includes confirmed and reorg-pending invalid outputs but excludes reorged rows', () => {
  const transactions = [
    tx({ id: 'confirmed' }),
    tx({ id: 'pending', reconciliationState: 'reorg_pending' }),
    tx({ id: 'reorged', status: 'reorged', reconciliationState: 'reorged' }),
  ];
  const selected = selectBitcoinSettlementReversalCandidates(transactions, ['confirmed', 'pending', 'reorged']);
  assert.deepEqual(selected.map((item) => item.id), ['confirmed', 'pending']);
});
