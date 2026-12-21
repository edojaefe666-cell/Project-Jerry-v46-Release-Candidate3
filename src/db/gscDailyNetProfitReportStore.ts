import { createPool } from './index.ts';
import { evaluateGscDailyNetProfit, type GscDailyNetProfitResult, type GscProfitEvidenceEntry } from '../lib/gscNetProfitTarget.ts';

function utcDay(date: string): { start: string; end: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('A UTC calendar date (YYYY-MM-DD) is required.');
  const start = new Date(date + 'T00:00:00.000Z');
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== date) throw new Error('The UTC calendar date is invalid.');
  return { start: start.toISOString(), end: new Date(start.getTime() + 86_400_000).toISOString() };
}

/**
 * Read-only, owner-scoped report over the existing canonical GSC order,
 * Flutterwave settlement-allocation and double-entry journal tables.
 * Cost coverage intentionally remains false until Jerry has source-backed
 * completeness records for every cost category; unknown is never zero.
 */
export async function getGscDailyNetProfitReport(input: {
  ownerUid: string; date: string; currency: 'USD' | 'NGN'; targetMinorUnits?: string;
}): Promise<GscDailyNetProfitResult> {
  if (!input.ownerUid?.trim() || input.ownerUid.length > 256) throw new Error('Authenticated owner identity is required.');
  if (input.currency !== 'USD' && input.currency !== 'NGN') throw new Error('Unsupported reporting currency.');
  const { start, end } = utcDay(input.date);
  const result = await createPool().query<{
    entryId: string; kind: string; amountMinorUnits: string; currency: string;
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
         ELSE NULL
       END AS kind,
       CASE WHEN l.debit_units > 0 THEN l.debit_units::text ELSE l.credit_units::text END AS "amountMinorUnits",
       l.asset AS currency, e.created_at::text AS "occurredAt",
       s.provider_settlement_ref || ':' || s.provider_transaction_ref || ':' || l.id::text AS "settlementReference",
       s.evidence_sha256 AS "reconciliationReference",
       e.id::text AS "journalEntryReference",
       (o.status = 'accepted' AND s.status = 'ledger_posted' AND e.status = 'posted') AS "revenueRecognized"
     FROM users u
     JOIN jerry_gsc_commerce_orders o ON o.owner_uid=u.uid AND o.status='accepted'
     JOIN payment_orders p ON p.id=o.payment_reference::uuid AND p.user_id=u.id
       AND p.provider='flutterwave' AND p.status='ledger_posted'
     JOIN payment_settlement_allocations s ON s.user_id=p.user_id AND s.payment_order_id=p.id
       AND s.status='ledger_posted' AND s.journal_entry_id IS NOT NULL
     JOIN journal_entries e ON e.user_id=s.user_id AND e.id=s.journal_entry_id AND e.status='posted'
     JOIN journal_lines l ON l.user_id=e.user_id AND l.journal_entry_id=e.id
     JOIN journal_accounts a ON a.user_id=l.user_id AND a.id=l.account_id AND a.asset=l.asset
     WHERE u.uid=$1 AND l.asset=$2 AND e.created_at >= $3::timestamptz AND e.created_at < $4::timestamptz
       AND (a.account_code LIKE 'income:global-sales:%'
         OR a.account_code LIKE 'contra-revenue:refunds:%'
         OR a.account_code LIKE 'expense:payment-fees:%'
         OR a.account_code LIKE 'expense:chargebacks:%'
         OR a.account_code LIKE 'expense:delivery:%'
         OR a.account_code LIKE 'expense:acquisition:%'
         OR a.account_code LIKE 'expense:operating:%')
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
    coverage: {
      settledReceipts: true,
      refundsAndChargebacks: false,
      providerFees: false,
      directDeliveryCosts: false,
      acquisitionCosts: false,
      operatingCosts: false,
      taxAndRequiredReserves: false,
    },
  });
}
