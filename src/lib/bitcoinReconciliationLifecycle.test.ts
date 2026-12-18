import test from 'node:test';
import assert from 'node:assert/strict';
import { decideBitcoinReconciliation } from './bitcoinReconciliationLifecycle.ts';
import { fingerprintBitcoinSettlementEvidence } from './bitcoinReconciliationPolicy.ts';
import type { WalletTransaction } from './types.ts';

const txHash = 'a'.repeat(64);
const address = 'bc1qhistorical-address';
function transaction(overrides: Partial<WalletTransaction> = {}): WalletTransaction {
  return {
    id: 'settlement-1', timestamp: '2026-12-01T00:00:00.000Z',
    type: 'business_revenue', asset: 'BTC', network: 'Bitcoin Mainnet',
    amount: 0.00125, fee: 0, counterparty: 'test', status: 'confirmed',
    note: 'test', txHash, settlementMode: 'on_chain', isVerifiedOnChain: true,
    verifiedAmountSats: 125000, verifiedReceivingAddress: address,
    verifiedBlockHash: 'b'.repeat(64), verifiedBlockHeight: 900000,
    reconciliationEvidenceFingerprint: fingerprintBitcoinSettlementEvidence({
      txHash, receivingAddress: address, amountSats: 125000,
      blockHash: 'b'.repeat(64), blockHeight: 900000,
    }),
    reconciliationState: 'finalized', journalCycle: 0, ...overrides,
  };
}
function observation(overrides: Record<string, unknown> = {}) {
  return {
    checkedAt: '2026-12-06T10:00:00.000Z',
    outcome: 'verified_finalized' as const,
    txHash, source: 'test-provider', confirmationDepth: 6,
    blockHash: 'c'.repeat(64), blockHeight: 900010,
    receivingAddress: address, observedSats: 125000, ...overrides,
  };
}

test('provider outage preserves the current financial and lifecycle state', () => {
  const result = decideBitcoinReconciliation(transaction(), observation({ outcome: 'verification_unavailable' }));
  assert.equal(result.action, 'preserve_existing_state');
});

test('temporary disappearance marks only chain lifecycle pending, not a reversal', () => {
  const result = decideBitcoinReconciliation(transaction(), observation({ outcome: 'transaction_missing' }));
  assert.equal(result.action, 'mark_reorg_pending');
  if (result.action === 'mark_reorg_pending') assert.equal(result.nextState, 'reorg_pending');
});

test('temporary unconfirmation also enters pending without changing financial status', () => {
  const result = decideBitcoinReconciliation(transaction(), observation({ outcome: 'temporarily_unconfirmed' }));
  assert.equal(result.action, 'mark_reorg_pending');
});

test('an exact receiving-output mismatch is flagged for reversal preflight only', () => {
  const result = decideBitcoinReconciliation(transaction(), observation({
    outcome: 'invalid_output', observedSats: 120000,
  }));
  assert.equal(result.action, 'flag_exact_output_mismatch');
});

test('an invalid-output label without exact mismatch proof cannot trigger reversal preflight', () => {
  const result = decideBitcoinReconciliation(transaction(), observation({
    outcome: 'invalid_output', observedSats: 125000,
  }));
  assert.equal(result.action, 'preserve_existing_state');
});

test('missing historical proof fails closed', () => {
  const result = decideBitcoinReconciliation(transaction({ verifiedReceivingAddress: undefined }), observation());
  assert.equal(result.action, 'preserve_existing_state');
});

test('mismatched transaction hash is ignored', () => {
  const result = decideBitcoinReconciliation(transaction(), observation({ txHash: 'd'.repeat(64) }));
  assert.equal(result.action, 'preserve_existing_state');
});

test('incomplete finality evidence cannot finalize a settlement', () => {
  const result = decideBitcoinReconciliation(transaction(), observation({ confirmationDepth: 5 }));
  assert.equal(result.action, 'preserve_existing_state');
});

test('same exact output re-mined before reversal preserves existing journal generation', () => {
  const result = decideBitcoinReconciliation(transaction({ reconciliationState: 'reorg_pending' }), observation({ outcome: 'remined' }));
  assert.equal(result.action, 'record_finalized_observation');
});

test('reconfirmation after a completed reversal creates exactly one next journal cycle', () => {
  const result = decideBitcoinReconciliation(transaction({ status: 'reorged', reconciliationState: 'reorged', journalCycle: 3 }), observation({ outcome: 'remined' }), { originalJournalGenerationReversed: true });
  assert.equal(result.action, 'reconfirm_after_reversal');
  if (result.action === 'reconfirm_after_reversal') assert.equal(result.nextJournalCycle, 4);
});

test('remined proof must match the original historical address and exact satoshis', () => {
  const wrongAddress = decideBitcoinReconciliation(transaction(), observation({ outcome: 'remined', receivingAddress: 'bc1qother' }));
  const wrongAmount = decideBitcoinReconciliation(transaction(), observation({ outcome: 'remined', observedSats: 124999 }));
  assert.equal(wrongAddress.action, 'preserve_existing_state');
  assert.equal(wrongAmount.action, 'preserve_existing_state');
});

test('non-Bitcoin and non-business settlements are outside the reconciliation worker scope', () => {
  const other = transaction({ network: 'Bitcoin Testnet' });
  const result = decideBitcoinReconciliation(other, observation());
  assert.equal(result.action, 'ignore_ineligible');
});

test('blocks a new credit cycle until the original journal generation is proven reversed', () => {
  const result = decideBitcoinReconciliation(
    transaction({ status: 'reorged', reconciliationState: 'reorged', journalCycle: 3 }),
    observation({ outcome: 'remined' }),
    { originalJournalGenerationReversed: false },
  );
  assert.equal(result.action, 'preserve_existing_state');
});

test('rejects a corrupted canonical evidence fingerprint before changing lifecycle state', () => {
  const result = decideBitcoinReconciliation(
    transaction({ reconciliationEvidenceFingerprint: '0'.repeat(64) }),
    observation(),
  );
  assert.equal(result.action, 'preserve_existing_state');
});
