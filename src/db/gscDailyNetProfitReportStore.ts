import { createPool } from './index.ts';
import { evaluateGscDailyNetProfit, type GscDailyNetProfitResult, type GscProfitEvidenceEntry } from '../lib/gscNetProfitTarget.ts';

type EvidenceQueryable = {
  query<Row = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>;
};

function utcDay(date: string): { start: string; end: string } {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) throw new Error('A UTC calendar date (YYYY-MM-DD) is required.');
  const start = new Date(date + 'T00:00:00.000Z');
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== date) throw new Error('The UTC calendar date is invalid.');
  return { start: start.toISOString(), end: new Date(start.getTime() + 86_400_000).toISOString() };
}

/**
 * Read-only commercial evidence aggregator over the owner's complete posted journal.
 * It includes source-backed settled receipts only when the matching GSC order is
 * accepted and its provider settlement allocation is ledger-posted. It also scans
 * all posted journal lines for recognized cost categories, not merely the sales
 * settlement journal. Coverage stays NOT_PROVEN until every external cost and
 * receipt source is independently reconciled; absence of a row is never zero cost.
 */
export async function getGscDailyNetProfitReport(input: {
  ownerUid: string; date: string; currency: 'USD' | 'NGN'; targetMinorUnits?: string;
}, queryable: EvidenceQueryable = createPool()): Promise<GscDailyNetProfitResult> {
  if (!input.ownerUid?.trim() || input.ownerUid.length > 256) throw new Error('Authenticated owner identity is required.');
  if (input.currency !== 'USD' && input.currency !== 'NGN') throw new Error('Unsupported reporting currency.');
  const { start, end } = utcDay(input.date);
  const result = await queryable.query<{
    entryId: string; kind: string | null; amountMinorUnits: string; currency: string;
    occurredAt: string; settlementReference: string; reconciliationReference: string;
    journalEntryReference: string; revenueRecognized: boolean;
  }>(
    `SELECT
       (a.id::text || ':' || l.id::text) AS "entryId",
       CASE
         WHEN a.account_code LIKE 'income:global-sales:%' THEN 'settled_customer_receipt'
         WHEN a.account_code LIKE 'contra-revenue:refunds:%' THEN 'refund'
         WHEN a.account_code LIKE 'expense:payment-fees:%' THEN 'provider_fee'
         WHEN a.account_code LIKE 'expense:chargebacks:%' THEN 'chargeback'
         WHEN a.account_code LIKE 'expense:delivery:%' THEN 'direct_delivery_cost'
         WHEN a.account_code LIKE 'expense:acquisition:%' THEN 'acquisition_cost'
         WHEN a.account_code LIKE 'expense:operating:%' THEN 'operating_cost'
         WHEN a.account_code LIKE 'liability:tax-reserve:%' OR a.account_code LIKE 'expense:tax-reserve:%' THEN 'tax_reserve'
         ELSE NULL
       END AS kind,
       CASE WHEN l.debit_units > 0 THEN l.debit_units::text ELSE l.credit_units::text END AS "amountMinorUnits",
       l.asset AS currency, e.created_at::text AS "occurredAt",
       COALESCE(
         s.provider_settlement_ref || ':' || s.provider_transaction_ref || ':' || l.id::text,
         'journal-entry:' || e.id::text || ':line:' || l.id::text
       ) AS "settlementReference",
       COALESCE(s.evidence_sha256, e.request_hash, 'unhashed-journal-entry:' || e.id::text) AS "reconciliationReference",
       e.id::text AS "journalEntryReference",
       (a.account_code LIKE 'income:global-sales:%'
         AND o.status = 'accepted'
         AND p.status = 'ledger_posted'
         AND s.status = 'ledger_posted'
         AND s.independently_verified_at IS NOT NULL
         AND s.evidence_sha256 ~ '^[a-f0-9]{64}
     FROM users u
     JOIN journal_entries e ON e.user_id=u.id AND e.status='posted'
     JOIN journal_lines l ON l.user_id=e.user_id AND l.journal_entry_id=e.id
     JOIN journal_accounts a ON a.user_id=l.user_id AND a.id=l.account_id AND a.asset=l.asset
     LEFT JOIN payment_settlement_allocations s
       ON s.user_id=e.user_id AND s.journal_entry_id=e.id AND s.status='ledger_posted'
     LEFT JOIN payment_orders p ON p.id=s.payment_order_id AND p.user_id=s.user_id
       AND p.provider='flutterwave'
     LEFT JOIN jerry_gsc_commerce_orders o ON o.owner_uid=u.uid
       AND o.payment_reference=p.id::text
     WHERE u.uid=$1 AND l.asset=$2 AND e.created_at >= $3::timestamptz AND e.created_at < $4::timestamptz
       AND (a.account_code LIKE 'income:global-sales:%'
         OR a.account_code LIKE 'contra-revenue:refunds:%'
         OR a.account_code LIKE 'expense:payment-fees:%'
         OR a.account_code LIKE 'expense:chargebacks:%'
         OR a.account_code LIKE 'expense:delivery:%'
         OR a.account_code LIKE 'expense:acquisition:%'
         OR a.account_code LIKE 'expense:operating:%'
         OR a.account_code LIKE 'liability:tax-reserve:%'
         OR a.account_code LIKE 'expense:tax-reserve:%')
     ORDER BY e.created_at, e.id, l.id`,
    [input.ownerUid, input.currency, start, end],
  );
  const entries: GscProfitEvidenceEntry[] = result.rows.filter(row => row.kind !== null).map(row => ({
    id: row.entryId,
    kind: row.kind as GscProfitEvidenceEntry['kind'],
    amountMinorUnits: row.amountMinorUnits,
    currency: row.currency,
    occurredAt: new Date(row.occurredAt).toISOString(),
    settlementReference: row.settlementReference,
    reconciliationReference: row.reconciliationReference,
    journalEntryReference: row.journalEntryReference,
    ...(row.kind === 'settled_customer_receipt' ? { revenueRecognized: row.revenueRecognized } : {}),
  }));
  return evaluateGscDailyNetProfit({
    dayStart: start, dayEnd: end, currency: input.currency,
    targetMinorUnits: input.targetMinorUnits ?? (input.currency === 'USD' ? '10000' : '15000000'),
    entries,
    // The ledger can prove observed postings, but not that every external bank,
    // provider, invoice, refund and reserve source has been supplied. Do not infer
    // completeness from a successful query or an empty result set.
    coverage: {
      settledReceipts: false,
      refundsAndChargebacks: false,
      providerFees: false,
      directDeliveryCosts: false,
      acquisitionCosts: false,
      operatingCosts: false,
      taxAndRequiredReserves: false,
    },
  });
}

         AND e.status = 'posted'
         AND EXISTS (
           SELECT 1
             FROM jerry_gsc_commerce_order_events accepted_event
             JOIN jerry_gsc_customer_acceptance_tokens acceptance_token
               ON acceptance_token.owner_uid=accepted_event.owner_uid
              AND acceptance_token.order_id=accepted_event.order_id
              AND acceptance_token.token_id::text=substring(accepted_event.actor_uid from length('customer_acceptance:') + 1)
             JOIN jerry_gsc_commerce_order_events delivered_event
               ON delivered_event.owner_uid=acceptance_token.owner_uid
              AND delivered_event.order_id=acceptance_token.order_id
              AND delivered_event.event_type='delivered'
              AND delivered_event.details->>'deliveryReference'=acceptance_token.delivery_reference
            WHERE accepted_event.owner_uid=o.owner_uid AND accepted_event.order_id=o.order_id
              AND accepted_event.event_type='accepted'
              AND accepted_event.actor_uid LIKE 'customer_acceptance:%'
              AND acceptance_token.consumed_at IS NOT NULL
              AND acceptance_token.revoked_at IS NULL
              AND accepted_event.details->>'customerAcceptanceReference'='customer-acceptance:' || acceptance_token.token_id::text
              AND accepted_event.details->>'deliveryReference'=acceptance_token.delivery_reference
         )) AS "revenueRecognized"
     FROM users u
     JOIN journal_entries e ON e.user_id=u.id AND e.status='posted'
     JOIN journal_lines l ON l.user_id=e.user_id AND l.journal_entry_id=e.id
     JOIN journal_accounts a ON a.user_id=l.user_id AND a.id=l.account_id AND a.asset=l.asset
     LEFT JOIN payment_settlement_allocations s
       ON s.user_id=e.user_id AND s.journal_entry_id=e.id AND s.status='ledger_posted'
     LEFT JOIN payment_orders p ON p.id=s.payment_order_id AND p.user_id=s.user_id
       AND p.provider='flutterwave'
     LEFT JOIN jerry_gsc_commerce_orders o ON o.owner_uid=u.uid
       AND o.payment_reference=p.id::text
     WHERE u.uid=$1 AND l.asset=$2 AND e.created_at >= $3::timestamptz AND e.created_at < $4::timestamptz
       AND (a.account_code LIKE 'income:global-sales:%'
         OR a.account_code LIKE 'contra-revenue:refunds:%'
         OR a.account_code LIKE 'expense:payment-fees:%'
         OR a.account_code LIKE 'expense:chargebacks:%'
         OR a.account_code LIKE 'expense:delivery:%'
         OR a.account_code LIKE 'expense:acquisition:%'
         OR a.account_code LIKE 'expense:operating:%'
         OR a.account_code LIKE 'liability:tax-reserve:%'
         OR a.account_code LIKE 'expense:tax-reserve:%')
     ORDER BY e.created_at, e.id, l.id`,
    [input.ownerUid, input.currency, start, end],
  );
  const entries: GscProfitEvidenceEntry[] = result.rows.filter(row => row.kind !== null).map(row => ({
    id: row.entryId,
    kind: row.kind as GscProfitEvidenceEntry['kind'],
    amountMinorUnits: row.amountMinorUnits,
    currency: row.currency,
    occurredAt: new Date(row.occurredAt).toISOString(),
    settlementReference: row.settlementReference,
    reconciliationReference: row.reconciliationReference,
    journalEntryReference: row.journalEntryReference,
    ...(row.kind === 'settled_customer_receipt' ? { revenueRecognized: row.revenueRecognized } : {}),
  }));
  return evaluateGscDailyNetProfit({
    dayStart: start, dayEnd: end, currency: input.currency,
    targetMinorUnits: input.targetMinorUnits ?? (input.currency === 'USD' ? '10000' : '15000000'),
    entries,
    // The ledger can prove observed postings, but not that every external bank,
    // provider, invoice, refund and reserve source has been supplied. Do not infer
    // completeness from a successful query or an empty result set.
    coverage: {
      settledReceipts: false,
      refundsAndChargebacks: false,
      providerFees: false,
      directDeliveryCosts: false,
      acquisitionCosts: false,
      operatingCosts: false,
      taxAndRequiredReserves: false,
    },
  });
}
