import type { WalletTransaction } from '../lib/types.ts';
import { canUseLegacyWalletJournalFallback, getWalletJournalIdentity, isEligibleWalletJournalEvent } from '../lib/walletJournalPolicy.ts';
import { btcToSatoshis, buildWalletJournalLines } from '../lib/btcUnits.ts';
import { createPool } from './index.ts';
import { postJournalEntry, reversePostedJournalEntry } from './journal.ts';


/**
 * Make confirmed wallet transactions visible in the double-entry journal.
 * The journal has its own idempotency key so retries repair a crash between
 * the workspace/legacy-ledger commit and journal commit.
 */
export async function ensureWalletTransactionJournaled(uid: string, transaction: WalletTransaction): Promise<{
  action: 'posted' | 'already-posted' | 'reversed' | 'not-eligible';
  journalEntryId?: string;
}> {
  // Enforce the asset/network boundary here as well as at outbox admission.\n  // This helper is also called by repair/backfill paths and must never post or\n  // reverse a non-Bitcoin or non-mainnet transaction if a caller is incorrect.\n  if (!isEligibleWalletJournalEvent(transaction)) return { action: 'not-eligible' };\n\n  const identity = getWalletJournalIdentity(transaction);
  const baseKey = `wallet-tx:${transaction.id}:confirmed:${identity}`;
  const client = createPool();

  if (transaction.status === 'reorged') {
    const original = await client.query(
      `SELECT id::text FROM journal_entries WHERE user_id = (SELECT id FROM users WHERE uid = $1)
       AND idempotency_key = $2 AND status = 'posted'`,
      [uid, baseKey],
    );
    let originalEntryId: string | undefined = original.rows[0]?.id;
    // Preserve compatibility with journal entries posted before cycle-aware keys.
    if (!originalEntryId && canUseLegacyWalletJournalFallback(transaction)) {
      const legacy = await client.query(
        `SELECT id::text FROM journal_entries WHERE user_id = (SELECT id FROM users WHERE uid = $1)
         AND idempotency_key = $2 AND status = 'posted'`,
        [uid, `wallet-tx:${transaction.id}:confirmed`],
      );
      originalEntryId = legacy.rows[0]?.id;
    }
    if (!originalEntryId) return { action: 'not-eligible' };
    const reversal = await reversePostedJournalEntry({
      uid,
      originalEntryId,
      idempotencyKey: `wallet-tx:${transaction.id}:reorg-reversal:${identity}`,
      description: `Reverse wallet transaction ${transaction.id} after Bitcoin finality loss`,
    });
    return { action: 'reversed', journalEntryId: reversal.id };
  }

  if (transaction.status !== 'confirmed' || !transaction.isVerifiedOnChain) {
    return { action: 'not-eligible' };
  }

  const amount = btcToSatoshis(transaction.amount);
  const fee = btcToSatoshis(transaction.fee ?? 0);
  if (BigInt(amount) <= 0n) throw new Error('Confirmed wallet journal amount must be positive.');

  const lines = buildWalletJournalLines(transaction.type, amount, fee);

  // Avoid double-posting transactions that were journaled before the
  // cycle-aware key format was introduced. A later reorg/reconfirmation uses
  // journalCycle > 0 and therefore receives a new posting identity.
  if ((transaction.journalCycle ?? 0) === 0) {
    const legacy = await client.query(
      `SELECT id::text, status FROM journal_entries
       WHERE user_id = (SELECT id FROM users WHERE uid = $1)
         AND idempotency_key = $2`,
      [uid, `wallet-tx:${transaction.id}:confirmed`],
    );
    if (legacy.rowCount && legacy.rows[0].status === 'posted') {
      return { action: 'already-posted', journalEntryId: legacy.rows[0].id };
    }
  }

  const entry = await postJournalEntry({
    uid,
    idempotencyKey: baseKey,
    description: `${transaction.type === 'outgoing' ? 'Confirmed outgoing transfer' : 'Confirmed incoming settlement'} ${transaction.id}`,
    lines,
  });
  return { action: entry.replayed ? 'already-posted' : 'posted', journalEntryId: entry.id };
}
