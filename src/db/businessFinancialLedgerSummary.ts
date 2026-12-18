import { createPool } from './index.ts';
import { summarizeOwnerLedgerRows } from '../lib/businessFinancialLedgerSummary.ts';

/**
 * Reads one owner-scoped snapshot of durable provider financial events.
 * The pure summarizer reconciles the complete returned row set and fails
 * closed on malformed or unsupported accounting evidence.
 */
export async function getOwnerBusinessFinancialLedgerSummary(uid: string) {
  if (typeof uid !== 'string' || !uid.trim() || uid.trim().length > 256) {
    throw new Error('A valid owner UID is required for the financial ledger summary.');
  }
  const client = await createPool().connect();
  try {
    const owner = await client.query<{ id: number }>(
      'SELECT id FROM users WHERE uid = $1 LIMIT 1',
      [uid.trim()],
    );
    if (!owner.rows[0]) throw new Error('Owner financial ledger identity was not found.');
    const result = await client.query<{
      eventType: unknown;
      status: unknown;
      currency: unknown;
      usdAmountMinor: unknown;
    }>(
      `SELECT event_type AS "eventType", status, currency,
              usd_amount_minor::text AS "usdAmountMinor"
         FROM jerry_business_financial_events
        WHERE user_id = $1`,
      [owner.rows[0].id],
    );
    return summarizeOwnerLedgerRows(result.rows, result.rows.length);
  } finally {
    client.release();
  }
}
