import type { WalletTransaction } from './types.ts';

export type SettlementApprovalSnapshot = Pick<
  WalletTransaction,
  'id' | 'approvalId' | 'txHash' | 'verifiedBlockHeight' | 'verifiedBlockHash' |
  'amount' | 'counterparty'
>;

export function createSettlementApprovalSnapshot(
  transaction: WalletTransaction,
): SettlementApprovalSnapshot {
  return {
    id: transaction.id,
    approvalId: transaction.approvalId,
    txHash: transaction.txHash?.toLowerCase(),
    verifiedBlockHeight: transaction.verifiedBlockHeight,
    verifiedBlockHash: transaction.verifiedBlockHash?.toLowerCase(),
    amount: transaction.amount,
    counterparty: transaction.counterparty,
  };
}

export function matchesSettlementApprovalSnapshot(
  transaction: WalletTransaction | undefined,
  snapshot: SettlementApprovalSnapshot | null,
  approvalId: string,
): boolean {
  return Boolean(
    transaction && snapshot &&
    transaction.id === snapshot.id &&
    transaction.id === snapshot.id &&
    transaction.approvalId === approvalId &&
    snapshot.approvalId === approvalId &&
    transaction.txHash?.toLowerCase() === snapshot.txHash &&
    transaction.verifiedBlockHeight === snapshot.verifiedBlockHeight &&
    transaction.verifiedBlockHash?.toLowerCase() === snapshot.verifiedBlockHash &&
    transaction.amount === snapshot.amount &&
    transaction.counterparty === snapshot.counterparty &&
    transaction.status === 'pending_approval' &&
    transaction.isVerifiedOnChain === true
  );
}
