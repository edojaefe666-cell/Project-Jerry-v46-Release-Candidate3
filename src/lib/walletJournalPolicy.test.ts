import test from 'node:test';
import assert from 'node:assert/strict';
import { getWalletJournalEventKey, getWalletJournalIdentity, isEligibleWalletJournalEvent } from './walletJournalPolicy.ts';
import type { WalletTransaction } from './types.ts';

function settlement(overrides: Partial<WalletTransaction> = {}): WalletTransaction {
  return {
    id: 'settlement-journal-identity',
    timestamp: '2026-12-01T00:00:00.000Z',
    type: 'business_revenue',
    asset: 'BTC',
    network: 'Bitcoin Mainnet',
    amount: 0.001,
    fee: 0,
    counterparty: 'test',
    status: 'confirmed',
    note: 'journal identity test',
    txHash: 'a'.repeat(64),
    isVerifiedOnChain: true,
    settlementMode: 'on_chain',
    verifiedBlockHeight: 900000,
    verifiedBlockHash: 'b'.repeat(64),
    verifiedAmountSats: 100000,
    verifiedReceivingAddress: 'bc1qhistorical',
    reconciliationState: 'finalized',
    journalCycle: 0,
    ...overrides,
  };
}

test('pending observation preserves the original journal generation identity', () => {
  const original = settlement();
  const pending = settlement({
    isVerifiedOnChain: false,
    reconciliationState: 'reorg_pending',
    reconciliationObservedEvidenceFingerprint: 'c'.repeat(64),
    reconciliationEvidence: {
      checkedAt: '2026-12-05T00:00:00.000Z',
      outcome: 'temporarily_unconfirmed',
      txHash: 'a'.repeat(64),
      source: 'test',
      blockHash: 'd'.repeat(64),
      blockHeight: 900001,
    },
  });
  assert.equal(getWalletJournalIdentity(pending), getWalletJournalIdentity(original));
  assert.equal(getWalletJournalEventKey(pending), getWalletJournalEventKey(original));
  assert.equal(isEligibleWalletJournalEvent(pending), false);
});

test('reorg event retains the exact original journal generation for reversal', () => {
  const original = settlement();
  const reorged = settlement({ status: 'reorged', isVerifiedOnChain: false, reconciliationState: 'reorged' });
  assert.equal(getWalletJournalIdentity(reorged), getWalletJournalIdentity(original));
  assert.equal(getWalletJournalEventKey(reorged), 'wallet-tx:settlement-journal-identity:reorg:cycle-0:block-' + 'b'.repeat(64));
  assert.equal(isEligibleWalletJournalEvent(reorged), true);
});

test('reconfirmation after a posted reversal uses a new journal cycle and block identity', () => {
  const reorged = settlement({ status: 'reorged', isVerifiedOnChain: false, reconciliationState: 'reorged' });
  const reconfirmed = settlement({
    status: 'confirmed',
    isVerifiedOnChain: true,
    reconciliationState: 'finalized',
    journalCycle: (reorged.journalCycle ?? 0) + 1,
    verifiedBlockHeight: 900100,
    verifiedBlockHash: 'e'.repeat(64),
  });
  assert.notEqual(getWalletJournalEventKey(reconfirmed), getWalletJournalEventKey(reorged));
  assert.match(getWalletJournalEventKey(reconfirmed), /cycle-1:block-e{64}$/);
  assert.equal(isEligibleWalletJournalEvent(reconfirmed), true);
});
