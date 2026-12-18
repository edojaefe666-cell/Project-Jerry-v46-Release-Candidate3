import { createPool } from './index.ts';
import { getOrCreateUser } from './users.ts';
import { linkVerifiedBusinessFinancialReversalForUser } from './businessFinancialReversal.ts';

export interface PaystackRefundReviewItem {
  refundEventId: string;
  refundReference: string;
  transactionReference: string;
  providerTransactionId: string;
  amountMinor: string;
  verifiedAt: string;
  receiptEventId: string | null;
  receiptAmountMinor: string | null;
  cumulativeReversedMinor: string;
  remainingReceiptMinor: string | null;
  canLink: boolean;
  reviewReason: 'original_receipt_not_unique' | 'cumulative_refund_limit_exceeded' | 'awaiting_owner_confirmation';
}

/** Owner-only view of verified USD Paystack refunds not yet linked to a receipt. */
export async function listPaystackRefundsForOwnerReview(input: {
  uid: string;
  email: string;
}): Promise<PaystackRefundReviewItem[]> {
  const user = await getOrCreateUser(input.uid, input.email);
  const pool = createPool();
  const result = await pool.query(
    `SELECT refund.id::text AS refund_event_id,
            refund.provider_reference AS refund_reference,
            refund.metadata->>'transactionReference' AS transaction_reference,
            refund.metadata->>'providerTransactionId' AS provider_transaction_id,
            refund.amount_minor::text AS amount_minor,
            refund.verified_at,
            receipt.id AS receipt_event_id,
            receipt.amount_minor AS receipt_amount_minor,
            receipt.match_count AS receipt_match_count,
            COALESCE(reversed.total,'0') AS cumulative_reversed_minor
       FROM jerry_business_financial_events refund
       LEFT JOIN LATERAL (
         SELECT CASE WHEN COUNT(*)=1 THEN MIN(candidate.id::text) END AS id,
                CASE WHEN COUNT(*)=1 THEN MIN(candidate.amount_minor::text) END AS amount_minor,
                COUNT(*)::int AS match_count
           FROM jerry_business_financial_events candidate
          WHERE candidate.user_id=refund.user_id
            AND candidate.source='paystack' AND candidate.event_type='receipt'
            AND candidate.status='verified' AND candidate.currency='USD'
            AND candidate.usd_amount_minor=candidate.amount_minor
            AND candidate.provider_reference=refund.metadata->>'transactionReference'
            AND candidate.metadata->>'providerTransactionId'=refund.metadata->>'providerTransactionId'
       ) receipt ON true
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(link.amount_minor),0)::text AS total
           FROM jerry_business_financial_event_reversals link
          WHERE link.user_id=refund.user_id AND link.receipt_event_id::text=receipt.id
            AND link.provider='paystack' AND link.currency='USD'
       ) reversed ON true
      WHERE refund.user_id=$1 AND refund.source='paystack'
        AND refund.event_type='refund' AND refund.status='verified'
        AND refund.currency='USD' AND refund.usd_amount_minor=refund.amount_minor
        AND NOT EXISTS (
          SELECT 1 FROM jerry_business_financial_event_reversals linked
           WHERE linked.user_id=refund.user_id AND linked.reversal_event_id=refund.id
        )
      ORDER BY refund.verified_at DESC,refund.id DESC`,
    [user.id],
  );
  return result.rows.map(row => {
    const amount = BigInt(String(row.amount_minor));
    const receiptAmount = row.receipt_amount_minor == null ? null : BigInt(String(row.receipt_amount_minor));
    const reversed = BigInt(String(row.cumulative_reversed_minor ?? '0'));
    const canLink = Number(row.receipt_match_count) === 1 && row.receipt_event_id != null && receiptAmount != null &&
      receiptAmount > 0n && reversed + amount <= receiptAmount;
    return {
      refundEventId: String(row.refund_event_id),
      refundReference: String(row.refund_reference),
      transactionReference: String(row.transaction_reference ?? ''),
      providerTransactionId: String(row.provider_transaction_id ?? ''),
      amountMinor: amount.toString(),
      verifiedAt: new Date(row.verified_at).toISOString(),
      receiptEventId: row.receipt_event_id == null ? null : String(row.receipt_event_id),
      receiptAmountMinor: receiptAmount?.toString() ?? null,
      cumulativeReversedMinor: reversed.toString(),
      remainingReceiptMinor: receiptAmount == null ? null : (receiptAmount - reversed).toString(),
      canLink,
      reviewReason: Number(row.receipt_match_count) !== 1 || receiptAmount == null
        ? 'original_receipt_not_unique'
        : reversed + amount > receiptAmount
          ? 'cumulative_refund_limit_exceeded'
          : 'awaiting_owner_confirmation',
    };
  });
}

/**
 * Owner-confirmed link of an existing immutable refund fact. The caller supplies
 * only the refund event ID; receipt, amount and provider are resolved from the
 * persisted verified evidence and independently checked by the reversal linker.
 */
export async function linkPaystackRefundAfterOwnerReview(input: {
  uid: string;
  email: string;
  refundEventId: string;
}) {
  const user = await getOrCreateUser(input.uid, input.email);
  const pool = createPool();
  const result = await pool.query(
    `SELECT refund.id::text AS refund_event_id,refund.event_type,refund.status,
            refund.currency,refund.amount_minor::text,refund.usd_amount_minor::text,
            refund.source,refund.verified_at,refund.metadata,
            receipt.id::text AS receipt_event_id
       FROM jerry_business_financial_events refund
       JOIN jerry_business_financial_events receipt
         ON receipt.user_id=refund.user_id
        AND receipt.source='paystack' AND receipt.event_type='receipt'
        AND receipt.provider_reference=refund.metadata->>'transactionReference'
        AND receipt.metadata->>'providerTransactionId'=refund.metadata->>'providerTransactionId'
      WHERE refund.user_id=$1 AND refund.id=$2
        AND refund.source='paystack' AND refund.event_type='refund'
        AND refund.status='verified' AND refund.currency='USD'
        AND refund.usd_amount_minor=refund.amount_minor
      FOR SHARE OF refund,receipt`,
    [user.id, input.refundEventId],
  );
  if (result.rowCount !== 1) {
    throw new Error('This verified USD refund has no unique owner-scoped original receipt; manual review is required.');
  }
  const row = result.rows[0];
  return linkVerifiedBusinessFinancialReversalForUser({
    uid: input.uid,
    email: input.email,
    receiptEventId: String(row.receipt_event_id),
    reversalEventId: String(row.refund_event_id),
  });
}
