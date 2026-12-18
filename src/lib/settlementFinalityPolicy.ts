import type { WalletTransaction } from './types.ts';

export interface BitcoinFinalitySnapshot {
  confirmed?: boolean;
  block_height?: number;
  block_hash?: string;
}

export function validateSettlementFinalityForApproval(
  transaction: WalletTransaction,
  approvalId: string,
  current: BitcoinFinalitySnapshot,
  tipHeight: number,
): { valid: true; confirmationDepth: number } | { valid: false; reason: string } {
  if (transaction.approvalId !== approvalId || transaction.status !== 'pending_approval') {
    return { valid: false, reason: 'Settlement no longer matches this pending owner approval.' };
  }
  if (transaction.type !== 'business_revenue' || transaction.asset !== 'BTC' ||
      transaction.network !== 'Bitcoin Mainnet' || transaction.settlementMode !== 'on_chain' ||
      transaction.isVerifiedOnChain !== true || !/^[0-9a-f]{64}$/i.test(transaction.txHash ?? '') ||
      !Number.isInteger(transaction.verifiedBlockHeight) || (transaction.verifiedBlockHeight ?? 0) <= 0 ||
      !/^[0-9a-f]{64}$/i.test(transaction.verifiedBlockHash ?? '') ||
      !Number.isInteger(transaction.confirmationDepth) || (transaction.confirmationDepth ?? 0) < 6) {
    return { valid: false, reason: 'Stored settlement evidence is incomplete; reconcile the transaction before approval.' };
  }
  if (current.confirmed !== true || !Number.isInteger(current.block_height) ||
      !Number.isInteger(tipHeight) || tipHeight < (current.block_height ?? Number.MAX_SAFE_INTEGER) ||
      !/^[0-9a-f]{64}$/i.test(current.block_hash ?? '')) {
    return { valid: false, reason: 'Bitcoin no longer reports a confirmed block for this settlement; reconcile it before approval.' };
  }
  if (current.block_height !== transaction.verifiedBlockHeight ||
      current.block_hash?.toLowerCase() !== transaction.verifiedBlockHash?.toLowerCase()) {
    return { valid: false, reason: 'Bitcoin block evidence changed since settlement admission; reconcile the possible reorganisation before approval.' };
  }
  const confirmationDepth = tipHeight - current.block_height + 1;
  if (confirmationDepth < 6) {
    return { valid: false, reason: `Settlement currently has ${confirmationDepth} confirmations; six are required before approval.` };
  }
  return { valid: true, confirmationDepth };
}
