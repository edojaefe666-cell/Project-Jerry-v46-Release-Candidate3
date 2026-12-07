import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSettlementFinalityForApproval } from './settlementFinalityPolicy.ts';
import type { WalletTransaction } from './types.ts';

const approvalId = 'approval-1';
const settlement: WalletTransaction = {
  id: 'tx-1', timestamp: '2026-12-06T00:00:00.000Z', type: 'business_revenue',
  asset: 'BTC', network: 'Bitcoin Mainnet', amount: 0.01, fee: 0,
  counterparty: 'customer', status: 'pending_approval', note: 'settlement',
  txHash: 'a'.repeat(64), isVerifiedOnChain: true, settlementMode: 'on_chain',
  confirmationDepth: 6, verifiedBlockHeight: 900000, verifiedBlockHash: 'b'.repeat(64),
  approvalId,
};
const chain = { confirmed: true, block_height: 900000, block_hash: 'b'.repeat(64) };

test('settlement approval requires the same still-confirmed Bitcoin block and six current confirmations', () => {
  assert.deepEqual(validateSettlementFinalityForApproval(settlement, approvalId, chain, 900005), { valid: true, confirmationDepth: 6 });
});

test('settlement approval rejects changed block evidence after a reorganisation', () => {
  const result = validateSettlementFinalityForApproval(settlement, approvalId, { ...chain, block_hash: 'c'.repeat(64) }, 900010);
  assert.equal(result.valid, false);
  if (!result.valid) assert.match(result.reason, /reorganisation/i);
});

test('settlement approval rejects disappeared or insufficiently confirmed transactions', () => {
  assert.equal(validateSettlementFinalityForApproval(settlement, approvalId, { ...chain, confirmed: false }, 900010).valid, false);
  const shallow = validateSettlementFinalityForApproval(settlement, approvalId, chain, 900004);
  assert.equal(shallow.valid, false);
});

test('settlement approval is bound to its pending approval and complete stored evidence', () => {
  assert.equal(validateSettlementFinalityForApproval(settlement, 'other-approval', chain, 900010).valid, false);
  assert.equal(validateSettlementFinalityForApproval({ ...settlement, status: 'reorged' }, approvalId, chain, 900010).valid, false);
  assert.equal(validateSettlementFinalityForApproval({ ...settlement, verifiedBlockHash: undefined }, approvalId, chain, 900010).valid, false);
});
