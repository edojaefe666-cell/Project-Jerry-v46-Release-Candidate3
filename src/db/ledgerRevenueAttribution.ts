import { createPool } from './index.ts';
import { getOrCreateUser } from './users.ts';
import { getWalletJournalIdentity } from '../lib/walletJournalPolicy.ts';
import {
  assertVerifiedBusinessRevenueTransaction,
  assertPersistedRevenueEvidenceMatches,
  resolveRevenueAttributionTargets,
} from '../lib/ledgerRevenueAttribution.ts';
import type { JerryState, WalletTransaction } from '../lib/types.ts';

export interface LedgerRevenueAttributionResult {
  transactionId: string;
  goalId: string | null;
  ventureId: string | null;
  usdRevenue: number;
  journalEntryId: string;
  replayed: boolean;
}

/**
 * Assigns one already-posted, verified BTC business-revenue transaction to
 * workspace goal/venture records. It never creates a journal entry or moves
 * funds. The owner lock serializes this with workspace edits.
 */
export async function attributeVerifiedBusinessRevenueForUser(input: {
  uid: string;
  email: string;
  transactionId: string;
  goalId?: string | null;
  ventureId?: string | null;
}): Promise<LedgerRevenueAttributionResult> {
  const uid = input.uid?.trim();
  const transactionId = input.transactionId?.trim();
  if (!uid || uid.length > 256 || !transactionId || transactionId.length > 200) {
    throw new Error('A valid owner and ledger transaction ID are required.');
  }
  const user = await getOrCreateUser(uid, input.email);
  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [uid]);

    const workspaceResult = await client.query(
      'SELECT state_json FROM workspaces WHERE user_id = $1 FOR SHARE',
      [user.id],
    );
    const state = workspaceResult.rows[0]?.state_json as JerryState | undefined;
    if (!state || !Array.isArray(state.goals) || !Array.isArray(state.ventures) ||
        !Array.isArray(state.transactions)) {
      throw new Error('Owner workspace is unavailable or malformed.');
    }

    const transaction = state.transactions.find((item) => item.id === transactionId);
    if (!transaction) throw new Error('Ledger transaction does not exist in the owner workspace.');
    assertVerifiedBusinessRevenueTransaction(transaction);

    const targets = resolveRevenueAttributionTargets({
      goalId: input.goalId,
      ventureId: input.ventureId,
      goals: state.goals,
      ventures: state.ventures,
    });

    const ledgerResult = await client.query(
      `SELECT id, tx_type, asset, network, status, usd_value,
              is_verified_on_chain, tx_hash, verified_block_height,
              verified_block_hash, goal_id, venture_id
         FROM ledger_transactions
        WHERE user_id = $1 AND tx_ref = $2
        FOR UPDATE`,
      [user.id, transactionId],
    );
    if (!ledgerResult.rowCount) throw new Error('Owner-scoped ledger transaction was not found.');
    const ledger = ledgerResult.rows[0];
    if (ledger.tx_type !== 'business_revenue' || ledger.asset !== 'BTC' ||
        ledger.network !== 'Bitcoin Mainnet' || ledger.status !== 'confirmed' ||
        ledger.is_verified_on_chain !== true || !Number.isFinite(ledger.usd_value) ||
        ledger.usd_value <= 0) {
      throw new Error('Persisted ledger evidence does not match the verified workspace transaction.');
    }
    assertPersistedRevenueEvidenceMatches({
      transaction,
      persisted: {
        usdValue: ledger.usd_value,
        txHash: ledger.tx_hash,
        verifiedBlockHeight: ledger.verified_block_height,
        verifiedBlockHash: ledger.verified_block_hash,
      },
    });

    const identity = getWalletJournalIdentity(transaction);
    const currentKey = `wallet-tx:${transaction.id}:confirmed:${identity}`;
    let journal = await client.query(
      `SELECT e.id::text
         FROM journal_entries e
        WHERE e.user_id = $1 AND e.idempotency_key = $2 AND e.status = 'posted'
          AND NOT EXISTS (
            SELECT 1 FROM journal_entries reversal
             WHERE reversal.user_id = e.user_id
               AND reversal.reversal_of = e.id
               AND reversal.status = 'posted'
          )
        LIMIT 1`,
      [user.id, currentKey],
    );
    if (!journal.rowCount && (transaction.journalCycle ?? 0) === 0) {
      journal = await client.query(
        `SELECT e.id::text
           FROM journal_entries e
          WHERE e.user_id = $1 AND e.idempotency_key = $2 AND e.status = 'posted'
            AND NOT EXISTS (
              SELECT 1 FROM journal_entries reversal
               WHERE reversal.user_id = e.user_id
                 AND reversal.reversal_of = e.id
                 AND reversal.status = 'posted'
            )
          LIMIT 1`,
        [user.id, `wallet-tx:${transaction.id}:confirmed`],
      );
    }
    if (!journal.rowCount) {
      throw new Error('A currently posted, non-reversed double-entry journal record is required before revenue attribution.');
    }

    const existing = ledger.goal_id === targets.goalId && ledger.venture_id === targets.ventureId;
    if (!existing) {
      const hadPriorAttribution = Boolean(ledger.goal_id || ledger.venture_id);
      await client.query(
        `INSERT INTO ledger_transaction_attribution_audit
          (user_id, tx_ref, previous_goal_id, previous_venture_id,
           goal_id, venture_id, journal_entry_id, action)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [user.id, transactionId, ledger.goal_id ?? null, ledger.venture_id ?? null,
          targets.goalId, targets.ventureId, journal.rows[0].id,
          hadPriorAttribution ? 'reassigned' : 'attributed'],
      );
      await client.query(
        `UPDATE ledger_transactions
            SET goal_id = $3, venture_id = $4
          WHERE user_id = $1 AND tx_ref = $2`,
        [user.id, transactionId, targets.goalId, targets.ventureId],
      );
    }
    await client.query('COMMIT');
    return {
      transactionId,
      goalId: targets.goalId,
      ventureId: targets.ventureId,
      usdRevenue: Math.round(ledger.usd_value * 100) / 100,
      journalEntryId: journal.rows[0].id,
      replayed: existing,
    };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    client.release();
  }
}


/** Returns only owner-attributed rows whose current chain generation is still posted and unreversed. */
export async function listVerifiedBusinessRevenueAttributionsForUser(input: {
  uid: string;
  email: string;
}): Promise<Array<{
  transactionId: string;
  goalId: string | null;
  ventureId: string | null;
  usdRevenue: number;
  journalEntryId: string;
}>> {
  const user = await getOrCreateUser(input.uid, input.email);
  const client = await createPool().connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const workspaceResult = await client.query(
      'SELECT state_json FROM workspaces WHERE user_id = $1',
      [user.id],
    );
    const ledgerResult = await client.query(
      `SELECT tx_ref, tx_type, asset, network, status, usd_value,
              is_verified_on_chain, tx_hash, verified_block_height,
              verified_block_hash, goal_id, venture_id
         FROM ledger_transactions
        WHERE user_id = $1 AND (goal_id IS NOT NULL OR venture_id IS NOT NULL)
        ORDER BY timestamp DESC, id DESC`,
      [user.id],
    );
    const state = workspaceResult.rows[0]?.state_json as JerryState | undefined;
    if (!state || !Array.isArray(state.goals) || !Array.isArray(state.ventures) ||
        !Array.isArray(state.transactions)) {
      throw new Error('Owner workspace is unavailable or malformed.');
    }

    const candidates = ledgerResult.rows.flatMap((row) => {
      const transaction = state.transactions.find((item) => item.id === row.tx_ref);
      if (!transaction) return [];
      try {
        assertVerifiedBusinessRevenueTransaction(transaction);
        const targets = resolveRevenueAttributionTargets({
          goalId: row.goal_id,
          ventureId: row.venture_id,
          goals: state.goals,
          ventures: state.ventures,
        });
        if (targets.goalId !== (row.goal_id ?? null) ||
            targets.ventureId !== (row.venture_id ?? null) ||
            row.tx_type !== 'business_revenue' || row.asset !== 'BTC' ||
            row.network !== 'Bitcoin Mainnet' || row.status !== 'confirmed' ||
            row.is_verified_on_chain !== true || !Number.isFinite(row.usd_value) ||
            row.usd_value <= 0) {
          return [];
        }
        assertPersistedRevenueEvidenceMatches({
          transaction,
          persisted: {
            usdValue: row.usd_value,
            txHash: row.tx_hash,
            verifiedBlockHeight: row.verified_block_height,
            verifiedBlockHash: row.verified_block_hash,
          },
        });
        const identity = getWalletJournalIdentity(transaction);
        const keys = [`wallet-tx:${transaction.id}:confirmed:${identity}`];
        if ((transaction.journalCycle ?? 0) === 0) keys.push(`wallet-tx:${transaction.id}:confirmed`);
        return [{
          transactionId: transaction.id,
          goalId: targets.goalId,
          ventureId: targets.ventureId,
          usdRevenue: Math.round(row.usd_value * 100) / 100,
          keys,
        }];
      } catch {
        return [];
      }
    });
    const keys = [...new Set(candidates.flatMap((candidate) => candidate.keys))];
    if (keys.length === 0) {
      await client.query('COMMIT');
      return [];
    }
    const journalResult = await client.query(
      `SELECT e.id::text, e.idempotency_key
         FROM journal_entries e
        WHERE e.user_id = $1 AND e.idempotency_key = ANY($2::text[])
          AND e.status = 'posted'
          AND NOT EXISTS (
            SELECT 1 FROM journal_entries reversal
             WHERE reversal.user_id = e.user_id
               AND reversal.reversal_of = e.id
               AND reversal.status = 'posted'
          )`,
      [user.id, keys],
    );
    const journalByKey = new Map<string, string>(
      journalResult.rows.map((row) => [row.idempotency_key, row.id]),
    );
    const result = candidates.flatMap((candidate) => {
      const journalEntryId = candidate.keys.map((key) => journalByKey.get(key)).find(Boolean);
      if (!journalEntryId) return [];
      return [{
        transactionId: candidate.transactionId,
        goalId: candidate.goalId,
        ventureId: candidate.ventureId,
        usdRevenue: candidate.usdRevenue,
        journalEntryId,
      }];
    });
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    client.release();
  }
}
