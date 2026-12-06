/**
 * Advance the journal generation only after a transaction already marked
 * reorged is independently confirmed and its owner approval remains valid.
 * Reject malformed/overflowing counters rather than reusing an old identity.
 */
export function getNextWalletJournalCycle(
  currentStatus: 'confirmed' | 'pending_approval' | 'rejected' | 'reorged',
  currentCycle: number | undefined,
  chainFinal: boolean,
  ownerApproved: boolean,
): number {
  const cycle = currentCycle ?? 0;
  if (!Number.isSafeInteger(cycle) || cycle < 0) {
    throw new Error('Wallet journal generation is invalid; reconciliation requires review.');
  }
  if (currentStatus !== 'reorged' || !chainFinal || !ownerApproved) return cycle;
  if (cycle >= Number.MAX_SAFE_INTEGER) {
    throw new Error('Wallet journal generation exhausted; reconciliation requires review.');
  }
  return cycle + 1;
}
