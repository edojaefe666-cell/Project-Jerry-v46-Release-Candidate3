import { sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { withSharedExecutionLease } from './executionControl.ts';
import { ensureWalletTransactionJournaled } from './walletJournal.ts';
import type { WalletTransaction } from '../lib/types.ts';
import { getWalletJournalEventKey, getWalletJournalRetryDelayMs, isEligibleWalletJournalEvent } from '../lib/walletJournalPolicy.ts';
import { isValidWalletJournalReviewLimit, parseWalletJournalReviewId } from '../lib/walletJournalReviewPolicy.ts';

type PgQueryClient = {
  query: (text: string, values?: unknown[]) => Promise<unknown>;
};

type DrizzleSqlExecutor = {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
};

type WalletJournalDbClient = PgQueryClient | DrizzleSqlExecutor;


export async function enqueueWalletJournalEvent(
  client: WalletJournalDbClient,
  userId: number,
  transaction: WalletTransaction,
): Promise<void> {
  const eventKey = getWalletJournalEventKey(transaction);
  const payload = JSON.stringify(transaction);

  if ('execute' in client) {
    await client.execute(sql`
      INSERT INTO wallet_journal_outbox
        (user_id, event_key, tx_ref, payload_json, status, available_at)
      VALUES (
        ${userId},
        ${eventKey},
        ${transaction.id},
        ${payload}::jsonb,
        'pending',
        now()
      )
      ON CONFLICT (user_id, event_key) DO NOTHING
    `);
    return;
  }

  await client.query(
    `INSERT INTO wallet_journal_outbox
       (user_id, event_key, tx_ref, payload_json, status, available_at)
     VALUES ($1, $2, $3, $4::jsonb, 'pending', now())
     ON CONFLICT (user_id, event_key) DO NOTHING`,
    [userId, eventKey, transaction.id, payload],
  );
}


export interface WalletJournalOutboxHealth {
  pendingCount: number;
  processingCount: number;
  repeatedlyFailingCount: number;
  oldestPendingAt: string | null;
  latestError: string | null;
  latestErrorAt: string | null;
}

/** Returns metadata only; never exposes transaction payloads or counterparty details. */
export async function getWalletJournalOutboxHealth(uid: string): Promise<WalletJournalOutboxHealth> {
  const pool = createPool();
  const summary = await pool.query(
    `SELECT
       COUNT(*) FILTER (WHERE o.status = 'pending')::int AS pending_count,
       COUNT(*) FILTER (WHERE o.status = 'processing')::int AS processing_count,
       COUNT(*) FILTER (WHERE o.status <> 'processed' AND o.attempts >= 5)::int AS repeatedly_failing_count,
       MIN(o.created_at) FILTER (WHERE o.status = 'pending') AS oldest_pending_at
     FROM wallet_journal_outbox o
     JOIN users u ON u.id = o.user_id
     WHERE u.uid = $1 AND o.status <> 'processed'`,
    [uid],
  );
  const latest = await pool.query(
    `SELECT (o.last_error IS NOT NULL) AS has_error, o.updated_at
       FROM wallet_journal_outbox o
       JOIN users u ON u.id = o.user_id
      WHERE u.uid = $1 AND o.status <> 'processed' AND o.last_error IS NOT NULL
      ORDER BY o.updated_at DESC, o.id DESC
      LIMIT 1`,
    [uid],
  );
  const row = summary.rows[0] ?? {};
  const latestRow = latest.rows[0];
  return {
    pendingCount: Number(row.pending_count ?? 0),
    processingCount: Number(row.processing_count ?? 0),
    repeatedlyFailingCount: Number(row.repeatedly_failing_count ?? 0),
    oldestPendingAt: row.oldest_pending_at ? new Date(row.oldest_pending_at).toISOString() : null,
    latestError: latestRow?.has_error === true ? 'A journal event has a recorded processing error. Detailed diagnostics remain in server logs.' : null,
    latestErrorAt: latestRow?.updated_at ? new Date(latestRow.updated_at).toISOString() : null,
  };
}


export interface WalletJournalReviewItem { id: string; attempts: number; status: 'pending' | 'processing'; createdAt: string; updatedAt: string; availableAt: string; hasError: boolean; acknowledgedAt: string | null; }
/** Bounded owner-scoped metadata; no payload or raw error text is returned. */
export async function listWalletJournalReviewItems(uid: string, limit = 20): Promise<WalletJournalReviewItem[]> {
  if (!isValidWalletJournalReviewLimit(limit)) throw new Error('Review limit must be between 1 and 50.');
  const pool = createPool();
  const result = await pool.query(`SELECT o.id, o.attempts, o.status, o.created_at, o.updated_at, o.available_at, (o.last_error IS NOT NULL) AS has_error, (SELECT r.reviewed_at FROM wallet_journal_outbox_reviews r WHERE r.outbox_id = o.id AND r.user_id = o.user_id ORDER BY r.reviewed_at DESC, r.id DESC LIMIT 1) AS acknowledged_at FROM wallet_journal_outbox o JOIN users u ON u.id = o.user_id WHERE u.uid = $1 AND o.status <> 'processed' AND o.attempts >= 5 ORDER BY o.attempts DESC, o.updated_at ASC, o.id ASC LIMIT $2`, [uid, limit]);
  return result.rows.map((row: any) => ({ id: String(row.id), attempts: Number(row.attempts), status: row.status, createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString(), availableAt: new Date(row.available_at).toISOString(), hasError: row.has_error === true, acknowledgedAt: row.acknowledged_at ? new Date(row.acknowledged_at).toISOString() : null }));
}
/** Append-only acknowledgement; does not alter or pause the financial event. */
export async function acknowledgeWalletJournalReview(uid: string, outboxId: string): Promise<boolean> {
  const safeId = parseWalletJournalReviewId(outboxId);
  if (!safeId) return false;
  const pool = createPool();
  const result = await pool.query(`INSERT INTO wallet_journal_outbox_reviews (user_id, outbox_id, reviewed_by_uid) SELECT u.id, o.id, u.uid FROM users u JOIN wallet_journal_outbox o ON o.user_id = u.id WHERE u.uid = $1 AND o.id = $2::bigint AND o.status <> 'processed' AND o.attempts >= 5 ON CONFLICT (user_id, outbox_id) DO NOTHING RETURNING id`, [uid, safeId]);
  if (result.rowCount === 1) return true;
  const existing = await pool.query(`SELECT 1 FROM wallet_journal_outbox_reviews r JOIN users u ON u.id = r.user_id JOIN wallet_journal_outbox o ON o.id = r.outbox_id AND o.user_id = r.user_id WHERE u.uid = $1 AND o.id = $2::bigint AND o.status <> 'processed' AND o.attempts >= 5 LIMIT 1`, [uid, safeId]);
  return existing.rowCount === 1;
}

export async function drainWalletJournalOutbox(uid: string, limit = 50, signal?: AbortSignal): Promise<{
  processed: number;
  retried: number;
  failed: number;
}> {
  if (typeof uid !== 'string' || uid.trim().length === 0) {
    throw new Error('A verified owner UID is required to drain the wallet journal outbox.');
  }
  const ownerUid = uid.trim();
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) {
    throw new Error('Outbox drain limit must be an integer between 1 and 500.');
  }
  const claimToken = randomUUID();
  const pool = createPool();
  const client = await pool.connect();
  let processed = 0;
  let retried = 0;
  let failed = 0;

  try {
    const picked = await withSharedExecutionLease(async () => {
      if (signal?.aborted) throw new Error('Jerry emergency stop interrupted the outbox before claiming work.');
      return client.query(
        `WITH picked AS (
           SELECT o.id FROM wallet_journal_outbox o
           JOIN users u ON u.id = o.user_id
           WHERE (
               (o.status = 'pending' AND o.available_at <= now())
               OR (o.status = 'processing' AND o.updated_at < now() - interval '5 minutes')
             )
             AND u.uid = $1
           ORDER BY o.id
           FOR UPDATE SKIP LOCKED
           LIMIT $2
         )
         UPDATE wallet_journal_outbox o
            SET status = 'processing', claim_token = $3, attempts = attempts + 1, updated_at = now()
          WHERE o.id IN (SELECT id FROM picked)
         RETURNING o.id, o.user_id, o.event_key, o.tx_ref, o.payload_json, o.claim_token, o.attempts`,
        [ownerUid, limit, claimToken],
      );
    });

    const claimedRows = picked.rows as Array<{
      id: number;
      user_id: number;
      event_key: string;
      tx_ref: string;
      payload_json: WalletTransaction;
      claim_token: string;
      attempts: number;
    }>;

    for (let index = 0; index < claimedRows.length; index++) {
      const row = claimedRows[index];

      // Claimed rows are durable work, not disposable queue messages. If the
      // owner stops Jerry, return unstarted rows to pending without deleting
      // their payload or audit history.
      if (signal?.aborted) {
        const remainingIds = claimedRows.slice(index).map((item) => item.id);
        if (remainingIds.length > 0) {
          await client.query(
            `UPDATE wallet_journal_outbox
                SET status = 'pending', claim_token = NULL,
                    available_at = now(),
                    last_error = 'Paused by Jerry emergency stop',
                    updated_at = now()
              WHERE id = ANY($1::bigint[]) AND status = 'processing' AND claim_token = $2`,
            [remainingIds, claimToken],
          );
        }
        break;
      }

      try {
        const user = await client.query(
          'SELECT uid FROM users WHERE id = $1',
          [row.user_id],
        );

        if (!user.rowCount) {
          throw new Error('Outbox owner no longer exists.');
        }

        const finalized = await withSharedExecutionLease(async () => {
          // Lock the outbox row while the shared STOP lease is held. A stale
          // worker must prove it still owns the claim before it can post any
          // journal side effect; the row lock prevents a concurrent reclaim
          // until the journal write and outbox finalization are atomic as a
          // worker operation.
          if (signal?.aborted) {
            throw new Error('Jerry emergency stop interrupted the outbox before ledger posting.');
          }
          await client.query('BEGIN');
          try {
            const currentClaim = await client.query(
              `SELECT id FROM wallet_journal_outbox
                WHERE id = $1 AND status = 'processing' AND claim_token = $2
                FOR UPDATE`,
              [row.id, claimToken],
            );
            if (currentClaim.rowCount !== 1) {
              throw new Error('Wallet journal outbox claim was superseded; stale worker side effects are blocked.');
            }
            if (signal?.aborted) {
              throw new Error('Jerry emergency stop interrupted the outbox before ledger posting.');
            }
            await ensureWalletTransactionJournaled(
              user.rows[0].uid,
              row.payload_json,
            );
            if (signal?.aborted) {
              throw new Error('Jerry emergency stop interrupted the outbox before finalization.');
            }
            const result = await client.query(
              `UPDATE wallet_journal_outbox
                  SET status = 'processed', claim_token = NULL,
                      processed_at = now(),
                      last_error = NULL,
                      updated_at = now()
                WHERE id = $1 AND status = 'processing' AND claim_token = $2`,
              [row.id, claimToken],
            );
            if (result.rowCount !== 1) {
              throw new Error('Wallet journal outbox claim changed before finalization.');
            }
            await client.query('COMMIT');
            return true;
          } catch (error) {
            try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
            throw error;
          }
        });

        if (finalized) processed++;
      } catch (error) {
        const interrupted = signal?.aborted === true;
        const message = interrupted
          ? 'Paused by Jerry emergency stop'
          : error instanceof Error ? error.message : String(error);

        if (interrupted) {
          // Stop is a batch boundary: return this row and every not-yet-started
          // claim immediately. Do not strand later rows in processing until
          // the five-minute stale-claim timeout.
          const remainingIds = claimedRows.slice(index).map((item) => item.id);
          if (remainingIds.length > 0) {
            await client.query(
              `UPDATE wallet_journal_outbox
                  SET status = 'pending', claim_token = NULL,
                      last_error = $3,
                      available_at = now(),
                      updated_at = now()
                WHERE id = ANY($1::bigint[]) AND status = 'processing' AND claim_token = $2`,
              [remainingIds, claimToken, message],
            );
          }
          break;
        }

        const retry = await client.query(
          `UPDATE wallet_journal_outbox
              SET status = 'pending', claim_token = NULL,
                  last_error = $3,
                  available_at = now() + ($4 * interval '1 millisecond'),
                  updated_at = now()
            WHERE id = $1 AND status = 'processing' AND claim_token = $2`,
          [row.id, claimToken, message, getWalletJournalRetryDelayMs(row.attempts)],
        );

        // Do not report a retry for a stale worker whose claim was replaced.
        if (retry.rowCount === 1) {
          failed++;
          retried++;
        }
      }
    }
  } finally {
    client.release();
  }

  return { processed, retried, failed };
}
