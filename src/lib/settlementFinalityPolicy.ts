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
  const currentHeight = current.block_height;
  if (current.confirmed !== true || currentHeight === undefined || !Number.isInteger(currentHeight) ||
      !Number.isInteger(tipHeight) || tipHeight < currentHeight ||
      !/^[0-9a-f]{64}$/i.test(current.block_hash ?? '')) {
    return { valid: false, reason: 'Bitcoin no longer reports a confirmed block for this settlement; reconcile it before approval.' };
  }
  if (currentHeight !== transaction.verifiedBlockHeight ||
      current.block_hash?.toLowerCase() !== transaction.verifiedBlockHash?.toLowerCase()) {
    return { valid: false, reason: 'Bitcoin block evidence changed since settlement admission; reconcile the possible reorganisation before approval.' };
  }
  const confirmationDepth = tipHeight - currentHeight + 1;
  if (confirmationDepth < 6) {
    return { valid: false, reason: `Settlement currently has ${confirmationDepth} confirmations; six are required before approval.` };
  }
  return { valid: true, confirmationDepth };
}
