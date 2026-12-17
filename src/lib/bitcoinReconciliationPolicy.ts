import { createHash } from 'node:crypto';
import type { WalletTransaction } from './types.ts';

export interface CanonicalBitcoinSettlementEvidence {
  txHash: string;
  receivingAddress: string;
  amountSats: number;
  blockHash: string;
  blockHeight: number;
}

/**
 * Fingerprint the exact Bitcoin Mainnet settlement proof. Amounts are integer
 * satoshis; never reconstruct this value from a floating-point BTC amount.
 */
export function fingerprintBitcoinSettlementEvidence(
  evidence: CanonicalBitcoinSettlementEvidence,
): string | undefined {
  const txHash = evidence.txHash.trim().toLowerCase();
  const receivingAddress = evidence.receivingAddress.trim();
  const blockHash = evidence.blockHash.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(txHash) || !/^[a-f0-9]{64}$/.test(blockHash)) return undefined;
  if (!receivingAddress) return undefined;
  if (!Number.isSafeInteger(evidence.amountSats) || evidence.amountSats <= 0) return undefined;
  if (!Number.isSafeInteger(evidence.blockHeight) || evidence.blockHeight <= 0) return undefined;

  const canonical = [
    'jerry-bitcoin-mainnet-settlement-v1',
    txHash,
    receivingAddress,
    String(evidence.amountSats),
    blockHash,
    String(evidence.blockHeight),
  ].join('\n');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function fingerprintForWalletTransaction(tx: WalletTransaction): string | undefined {
  if (tx.asset !== 'BTC' || tx.network !== 'Bitcoin Mainnet') return undefined;
  if (!tx.txHash || !tx.verifiedReceivingAddress || tx.verifiedAmountSats === undefined ||
      !tx.verifiedBlockHash || tx.verifiedBlockHeight === undefined) return undefined;
  return fingerprintBitcoinSettlementEvidence({
    txHash: tx.txHash,
    receivingAddress: tx.verifiedReceivingAddress,
    amountSats: tx.verifiedAmountSats,
    blockHash: tx.verifiedBlockHash,
    blockHeight: tx.verifiedBlockHeight,
  });
}

/** A previously captured baseline is stale if it changed or can no longer be reconstructed. */
export function isReconciliationEvidenceStale(
  expectedFingerprint: string | undefined,
  currentFingerprint: string | undefined,
): boolean {
  return Boolean(expectedFingerprint && (!currentFingerprint || expectedFingerprint !== currentFingerprint));
}

export function isEligibleBitcoinSettlementForReconciliation(tx: WalletTransaction): boolean {
  return tx.asset === 'BTC' &&
    tx.network === 'Bitcoin Mainnet' &&
    tx.type === 'business_revenue' &&
    tx.settlementMode === 'on_chain' &&
    Boolean(tx.txHash?.trim()) &&
    (tx.status === 'confirmed' ||
      tx.status === 'reorged' ||
      tx.reconciliationState === 'reorg_pending' ||
      (tx.status === 'pending_approval' && tx.isVerifiedOnChain === true));
}

/** Only independently proven invalid outputs may enter reversal preflight. */
export function selectBitcoinSettlementReversalCandidates(
  transactions: WalletTransaction[],
  invalidOutputIds: Iterable<string>,
): WalletTransaction[] {
  const ids = new Set(invalidOutputIds);
  return transactions.filter((tx) =>
    ids.has(tx.id) &&
    tx.status !== 'reorged' &&
    (tx.status === 'confirmed' || tx.reconciliationState === 'reorg_pending')
  );
}
