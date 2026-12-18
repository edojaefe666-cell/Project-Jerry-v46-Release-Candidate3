import type { WalletTransaction, BitcoinReconciliationEvidence } from './types.ts';
import {
  fingerprintBitcoinSettlementEvidence,
  fingerprintForWalletTransaction,
  isEligibleBitcoinSettlementForReconciliation,
} from './bitcoinReconciliationPolicy.ts';

export interface BitcoinChainObservation {
  checkedAt: string;
  outcome: BitcoinReconciliationEvidence['outcome'];
  txHash: string;
  source: string;
  confirmationDepth?: number;
  blockHash?: string;
  blockHeight?: number;
  receivingAddress?: string;
  observedSats?: number;
}

export type BitcoinLifecycleDecision =
  | { action: 'ignore_ineligible'; reason: string }
  | { action: 'preserve_existing_state'; reason: string }
  | { action: 'mark_reorg_pending'; nextState: 'reorg_pending'; evidence: BitcoinReconciliationEvidence }
  | { action: 'flag_exact_output_mismatch'; evidence: BitcoinReconciliationEvidence }
  | { action: 'record_finalized_observation'; nextState: 'finalized'; observedFingerprint: string; evidence: BitcoinReconciliationEvidence }
  | { action: 'reconfirm_after_reversal'; nextState: 'finalized'; nextJournalCycle: number; observedFingerprint: string; evidence: BitcoinReconciliationEvidence };

/**
 * Pure decision layer. It never changes a ledger or posts/reverses a journal.
 * Callers must persist its decision under the existing owner/workspace lock,
 * shared execution stop and journal outbox transaction.
 */
export function decideBitcoinReconciliation(
  tx: WalletTransaction,
  observation: BitcoinChainObservation,
  context: { originalJournalGenerationReversed?: boolean } = {},
): BitcoinLifecycleDecision {
  if (!isEligibleBitcoinSettlementForReconciliation(tx)) {
    return { action: 'ignore_ineligible', reason: 'Transaction is outside the eligible Bitcoin Mainnet business-settlement scope.' };
  }

  const txHash = tx.txHash?.trim().toLowerCase();
  if (!txHash || observation.txHash.trim().toLowerCase() !== txHash) {
    return { action: 'preserve_existing_state', reason: 'Observation transaction hash does not match the stored settlement.' };
  }

  const expectedSats = tx.verifiedAmountSats;
  const receivingAddress = tx.verifiedReceivingAddress;
  // Number.isSafeInteger is not a TypeScript type guard; explicitly narrow the
  // optional historical amount before passing it to the fingerprint function.
  if (typeof expectedSats !== 'number' || !Number.isSafeInteger(expectedSats) || expectedSats <= 0 || !receivingAddress) {
    return { action: 'preserve_existing_state', reason: 'Historical exact-satoshi or receiving-address proof is unavailable.' };
  }
  const canonicalFingerprint = fingerprintForWalletTransaction(tx);
  if (!canonicalFingerprint || tx.reconciliationEvidenceFingerprint !== canonicalFingerprint) {
    return { action: 'preserve_existing_state', reason: 'Stored canonical settlement fingerprint is missing or does not match the immutable historical proof.' };
  }

  const evidence: BitcoinReconciliationEvidence = {
    checkedAt: observation.checkedAt,
    outcome: observation.outcome,
    txHash,
    source: observation.source,
    blockHash: observation.blockHash,
    blockHeight: observation.blockHeight,
    confirmationDepth: observation.confirmationDepth,
    receivingAddress: observation.receivingAddress,
    expectedSats,
    observedSats: observation.observedSats,
  };

  if (observation.outcome === 'verification_unavailable') {
    return { action: 'preserve_existing_state', reason: 'Provider uncertainty is not evidence of a chain reorganization.' };
  }

  if (observation.outcome === 'transaction_missing' || observation.outcome === 'temporarily_unconfirmed') {
    return { action: 'mark_reorg_pending', nextState: 'reorg_pending', evidence };
  }

  if (observation.outcome === 'invalid_output') {
    if (observation.receivingAddress !== receivingAddress ||
        !Number.isSafeInteger(observation.observedSats) ||
        observation.observedSats === undefined ||
        observation.observedSats === expectedSats) {
      return { action: 'preserve_existing_state', reason: 'An exact, independently observed output mismatch was not established.' };
    }
    return { action: 'flag_exact_output_mismatch', evidence };
  }

  if (observation.outcome !== 'verified_finalized' && observation.outcome !== 'remined') {
    return { action: 'preserve_existing_state', reason: 'Observation does not establish a recognized finality transition.' };
  }

  if (observation.receivingAddress !== receivingAddress ||
      observation.observedSats !== expectedSats ||
      !Number.isSafeInteger(observation.confirmationDepth) ||
      (observation.confirmationDepth ?? 0) < 6 ||
      !observation.blockHash ||
      !/^[a-f0-9]{64}$/i.test(observation.blockHash) ||
      !Number.isSafeInteger(observation.blockHeight) ||
      (observation.blockHeight ?? 0) <= 0) {
    return { action: 'preserve_existing_state', reason: 'Observation does not contain complete exact-output and six-confirmation proof.' };
  }

  const observedFingerprint = fingerprintBitcoinSettlementEvidence({
    txHash,
    receivingAddress,
    amountSats: expectedSats,
    blockHash: observation.blockHash,
    blockHeight: observation.blockHeight!,
  });
  if (!observedFingerprint) {
    return { action: 'preserve_existing_state', reason: 'Observed settlement proof could not be fingerprinted.' };
  }

  if (tx.status === 'reorged') {
    if (context.originalJournalGenerationReversed !== true) {
      return { action: 'preserve_existing_state', reason: 'The original journal generation has not been independently confirmed as reversed; a new credit cycle is blocked.' };
    }
    return {
      action: 'reconfirm_after_reversal',
      nextState: 'finalized',
      nextJournalCycle: (tx.journalCycle ?? 0) + 1,
      observedFingerprint,
      evidence,
    };
  }

  return {
    action: 'record_finalized_observation',
    nextState: 'finalized',
    observedFingerprint,
    evidence,
  };
}
