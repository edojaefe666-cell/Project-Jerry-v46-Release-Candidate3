import type { WalletTransaction } from './types.ts';

/** Only independently verified Bitcoin mainnet wallet events enter the double-entry journal. */
export function isEligibleWalletJournalEvent(transaction: WalletTransaction): boolean {
  if (transaction.asset !== 'BTC' || transaction.network !== 'Bitcoin Mainnet') return false;
  return transaction.status === 'reorged' ||
    (transaction.status === 'confirmed' && transaction.isVerifiedOnChain === true);
}

/** Stable identity for one confirmed-chain generation of a transaction. */
export function getWalletJournalIdentity(transaction: WalletTransaction): string {
  const cycle = Number.isSafeInteger(transaction.journalCycle) && (transaction.journalCycle ?? 0) >= 0
    ? transaction.journalCycle ?? 0
    : 0;
  const block = transaction.verifiedBlockHash?.toLowerCase()
    ?? (Number.isSafeInteger(transaction.verifiedBlockHeight) && (transaction.verifiedBlockHeight ?? 0) > 0
      ? `height-${transaction.verifiedBlockHeight}`
      : 'legacy');
  return `cycle-${cycle}:block-${block}`;
}

/** Outbox idempotency distinguishes repeated confirmations after chain reorganisations. */
export function getWalletJournalEventKey(transaction: WalletTransaction): string {
  const event = transaction.status === 'reorged' ? 'reorg' : transaction.status;
  return `wallet-tx:${transaction.id}:${event}:${getWalletJournalIdentity(transaction)}`;
}

/**
 * Legacy journal keys contain no block/cycle identity. They may only be used
 * for a legacy transaction snapshot that itself carries no generation
 * evidence; a later cycle must never fall back and reverse that old entry.
 */
export function canUseLegacyWalletJournalFallback(transaction: WalletTransaction): boolean {
  const cycle = transaction.journalCycle ?? 0;
  return Number.isSafeInteger(cycle) && cycle === 0 &&
    !transaction.verifiedBlockHash &&
    !(Number.isSafeInteger(transaction.verifiedBlockHeight) && (transaction.verifiedBlockHeight ?? 0) > 0);
}


/** Exponential retry delay for journal outbox failures; capped to avoid hot-looping poison events. */
export function getWalletJournalRetryDelayMs(attempts: number): number {
  const normalized = Number.isSafeInteger(attempts) && attempts > 0 ? attempts : 1;
  const exponent = Math.min(normalized - 1, 8);
  return Math.min(15_000 * (2 ** exponent), 60 * 60 * 1000);
}
