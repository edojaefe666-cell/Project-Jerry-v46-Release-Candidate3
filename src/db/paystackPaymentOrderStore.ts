import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';
import { valueVerifiedNgnReceiptInUsd, type VerifiedNgnUsdQuote } from '../lib/ngnUsdValuation.ts';
import type { PaystackVerifiedRefund } from '../lib/paystackWebhook.ts';
import { linkVerifiedBusinessFinancialReversalForUser } from './businessFinancialReversal.ts';

const pool: Pool = createPool();

export interface PaystackPaymentOrder {
  id: string;
  providerReference: string;
  amountMinor: number;
  currency: 'NGN';
  purpose: string;
  status: 'created' | 'pending' | 'settled' | 'expired' | 'cancelled' | 'failed';
  expiresAt: string;
  createdAt: string;
}

export interface VerifiedPaystackSettlementInput {
  providerReference: string;
  transactionId: number;
  amountMinor: number;
  currency: string;
  paidAt: string;
  evidenceReference: string;
  verifiedPayload: unknown;
}

function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}
function requiredText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`Invalid ${label}.`);
  }
  return value.trim();
}
function mapOrder(row: Record<string, unknown>): PaystackPaymentOrder {
  return {
    id: String(row.id),
    providerReference: String(row.provider_reference),
    amountMinor: Number(row.amount_minor),
    currency: 'NGN',
    purpose: String(row.purpose),
    status: row.status as PaystackPaymentOrder['status'],
    expiresAt: new Date(String(row.expires_at)).toISOString(),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}
async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Create a payment order for an existing authenticated owner. The caller must
 * derive ownerUid from verified server authentication, never request JSON.
 * This function creates no charge and makes no provider API call.
 */
export async function createPaystackPaymentOrder(input: {
  ownerUid: string;
  amountMinor: number;
  currency: 'NGN';
  purpose: string;
  ttlMs?: number;
}): Promise<PaystackPaymentOrder> {
  const ownerUid = requiredText(input.ownerUid, 'owner UID', 256);
  const purpose = requiredText(input.purpose, 'payment purpose', 1000);
  const amountMinor = input.amountMinor;
  const ttlMs = input.ttlMs ?? 15 * 60 * 1000;
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 ||
      input.currency !== 'NGN' || !Number.isSafeInteger(ttlMs) ||
      ttlMs < 60_000 || ttlMs > 24 * 60 * 60 * 1000) {
    throw new Error('Invalid payment amount, currency or expiry.');
  }

  const id = randomUUID();
  const providerReference = `jerry_${randomUUID().replaceAll('-', '')}`;
  const expiresAt = new Date(Date.now() + ttlMs);
  return inTransaction(async (client) => {
    const owner = await client.query('SELECT id FROM users WHERE uid=$1 FOR SHARE', [ownerUid]);
    if (!owner.rows[0]) throw new Error('Authenticated owner does not exist.');
    const inserted = await client.query(
      `INSERT INTO jerry_payment_orders
        (id,user_id,provider,provider_reference,amount_minor,currency,purpose,status,expires_at)
       VALUES ($1,$2,'paystack',$3,$4,'NGN',$5,'created',$6)
       RETURNING id,provider_reference,amount_minor,currency,purpose,status,expires_at,created_at`,
      [id, owner.rows[0].id, providerReference, amountMinor, purpose, expiresAt],
    );
    return mapOrder(inserted.rows[0]);
  });
}

/** Owner-scoped lookup; an order belonging to another owner is indistinguishable from missing. */
export async function getPaystackPaymentOrder(ownerUid: string, orderId: string): Promise<PaystackPaymentOrder | null> {
  const uid = requiredText(ownerUid, 'owner UID', 256);
  const id = requiredText(orderId, 'order ID', 80);
  const result = await pool.query(
    `SELECT o.id,o.provider_reference,o.amount_minor,o.currency,o.purpose,o.status,o.expires_at,o.created_at
       FROM jerry_payment_orders o JOIN users u ON u.id=o.user_id
      WHERE u.uid=$1 AND o.id=$2 LIMIT 1`, [uid, id]);
  return result.rows[0] ? mapOrder(result.rows[0]) : null;
}

/**
 * Accept a settlement only after a trusted server-side Paystack verification
 * adapter has checked the reference, transaction ID, status, amount and currency.
 * NGN evidence remains pending in the USD ledger until independently valued and
 * reconciled. This function never calls Paystack and never trusts browser input.
 */
export async function recordVerifiedPaystackSettlement(
  input: VerifiedPaystackSettlementInput,
): Promise<{ settlementId: string; orderId: string; ledgerEventId: string }> {
  const reference = requiredText(input.providerReference, 'provider reference', 120);
  const evidenceReference = requiredText(input.evidenceReference, 'evidence reference', 500);
  const paidAt = new Date(input.paidAt);
  if (!Number.isSafeInteger(input.transactionId) || input.transactionId <= 0 ||
      !Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 ||
      input.currency !== 'NGN' || !Number.isFinite(paidAt.getTime())) {
    throw new Error('Invalid verified Paystack settlement evidence.');
  }
  const evidenceHash = sha256(JSON.stringify(input.verifiedPayload));
  const settlementId = randomUUID();
  const ledgerEventId = randomUUID();

  return inTransaction(async (client) => {
    const selected = await client.query(
      `SELECT id,user_id,provider_reference,amount_minor,currency,status,expires_at,created_at
         FROM jerry_payment_orders WHERE provider='paystack' AND provider_reference=$1 FOR UPDATE`,
      [reference]);
    const order = selected.rows[0];
    if (!order) throw new Error('No matching Jerry payment order.');
    if (order.status === 'settled') {
      const existing = await client.query(
        'SELECT id,provider_transaction_id FROM jerry_payment_settlements WHERE order_id=$1', [order.id]);
      if (existing.rows[0]) {
        if (Number(existing.rows[0].provider_transaction_id) !== input.transactionId) {
          throw new Error('Payment order is already settled by a different provider transaction.');
        }
        const ledgerEvent = await client.query(
          'SELECT id FROM jerry_business_financial_events WHERE user_id=$1 AND idempotency_key=$2',
          [order.user_id, `paystack:settlement:${input.transactionId}`]);
        if (!ledgerEvent.rows[0]) {
          throw new Error('Settled payment has no corresponding ledger evidence; manual review required.');
        }
        return {
          settlementId: String(existing.rows[0].id),
          orderId: String(order.id),
          ledgerEventId: String(ledgerEvent.rows[0].id),
        };
      }
      throw new Error('Payment order state is inconsistent; manual review required.');
    }
    if (order.status !== 'created' && order.status !== 'pending') {
      throw new Error('Payment order is not payable.');
    }
    if (Number(order.amount_minor) !== input.amountMinor || order.currency !== input.currency) {
      throw new Error('Verified payment amount or currency does not match the payment order.');
    }
    if (paidAt.getTime() < new Date(order.created_at).getTime() ||
        paidAt.getTime() > new Date(order.expires_at).getTime()) {
      throw new Error('Payment occurred outside the order validity window.');
    }

    await client.query(
      `INSERT INTO jerry_payment_settlements
        (id,order_id,user_id,provider,provider_reference,provider_transaction_id,
         amount_minor,currency,paid_at,verified_at,evidence_reference,evidence_sha256)
       VALUES ($1,$2,$3,'paystack',$4,$5,$6,'NGN',$7,now(),$8,$9)`,
      [settlementId, order.id, order.user_id, reference, input.transactionId,
        input.amountMinor, paidAt, evidenceReference, evidenceHash]);

    // The provider confirms NGN settlement, but no trusted USD valuation exists
    // here. Keep this receipt pending so it cannot inflate Jerry's development fund.
    await client.query(
      `INSERT INTO jerry_business_financial_events
        (id,user_id,event_type,status,amount_minor,currency,occurred_at,source,
         provider_reference,evidence_reference,evidence_sha256,idempotency_key,metadata)
       VALUES ($1,$2,'receipt','pending',$3,'NGN',$4,'paystack',$5,$6,$7,$8,$9::jsonb)`,
      [ledgerEventId, order.user_id, input.amountMinor, paidAt, reference,
        evidenceReference, evidenceHash, `paystack:settlement:${input.transactionId}`,
        JSON.stringify({ paymentOrderId: order.id, providerTransactionId: input.transactionId })]);

    await client.query(
      `UPDATE jerry_payment_orders SET status='settled',settled_at=now(),updated_at=now()
        WHERE id=$1 AND status IN ('created','pending')`, [order.id]);
    return { settlementId, orderId: String(order.id), ledgerEventId };
  });
}

/** Idempotently record callback receipt without storing its raw body or secrets. */
export async function recordPaystackWebhookReceipt(input: {
  eventKey: string;
  rawBody: Buffer;
}): Promise<{ inboxId: string; duplicate: boolean }> {
  const eventKey = requiredText(input.eventKey, 'webhook event key', 200);
  if (!Buffer.isBuffer(input.rawBody) || input.rawBody.length === 0 || input.rawBody.length > 1024 * 1024) {
    throw new Error('Invalid webhook body.');
  }
  const id = randomUUID();
  const digest = sha256(input.rawBody);
  const result = await pool.query(
    `INSERT INTO jerry_payment_webhook_inbox
      (id,provider,provider_event_key,payload_sha256,processing_status)
     VALUES ($1,'paystack',$2,$3,'received')
     ON CONFLICT (provider,provider_event_key) DO NOTHING
     RETURNING id`, [id, eventKey, digest]);
  if (result.rows[0]) return { inboxId: String(result.rows[0].id), duplicate: false };
  const existing = await pool.query(
    `SELECT id,payload_sha256,processing_status FROM jerry_payment_webhook_inbox
      WHERE provider='paystack' AND provider_event_key=$1`, [eventKey]);
  if (!existing.rows[0] || existing.rows[0].payload_sha256 !== digest) {
    throw new Error('Webhook event key collision with different payload.');
  }
  // A previously received-but-unprocessed event must be retried, not
  // acknowledged as complete. Only terminal inbox records are duplicates.
  return {
    inboxId: String(existing.rows[0].id),
    duplicate: existing.rows[0].processing_status !== 'received',
  };
}

/**
 * Atomically admit an owner-scoped order for provider initialization.
 * Returns the email from the owner's database record, never request data.
 * The pending state permits safe retries if the provider response is lost.
 */
export async function preparePaystackPaymentOrderInitialization(
  ownerUid: string,
  orderId: string,
): Promise<{ order: PaystackPaymentOrder; email: string }> {
  const uid = requiredText(ownerUid, 'owner UID', 256);
  const id = requiredText(orderId, 'order ID', 80);
  return inTransaction(async (client) => {
    const selected = await client.query(
      `SELECT o.id,o.provider_reference,o.amount_minor,o.currency,o.purpose,o.status,
              o.expires_at,o.created_at,u.email
         FROM jerry_payment_orders o
         JOIN users u ON u.id=o.user_id
        WHERE u.uid=$1 AND o.id=$2
        FOR UPDATE OF o`,
      [uid, id],
    );
    const row = selected.rows[0];
    if (!row) throw new Error('Payment order was not found.');
    if (row.status !== 'created' && row.status !== 'pending') {
      throw new Error('Payment order is not available for initialization.');
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      throw new Error('Payment order has expired.');
    }
    if (typeof row.email !== 'string' || !row.email.trim()) {
      throw new Error('Owner email is unavailable for payment initialization.');
    }
    if (row.status === 'created') {
      await client.query(
        `UPDATE jerry_payment_orders SET status='pending',updated_at=now()
          WHERE id=$1 AND status='created'`,
        [id],
      );
      row.status = 'pending';
    }
    return { order: mapOrder(row), email: row.email.trim() };
  });
}

/** Mark a verified webhook inbox record terminal after settlement processing. */
export async function finishPaystackWebhookReceipt(input: {
  inboxId: string;
  status: 'processed' | 'rejected';
  rejectionCode?: string;
}): Promise<void> {
  const id = requiredText(input.inboxId, 'webhook inbox ID', 80);
  const rejectionCode = input.rejectionCode
    ? requiredText(input.rejectionCode, 'rejection code', 80)
    : null;
  await pool.query(
    `UPDATE jerry_payment_webhook_inbox
        SET processing_status=$2,processed_at=now(),rejection_code=$3
      WHERE id=$1 AND processing_status='received'`,
    [id, input.status, rejectionCode],
  );
}

/** Internal webhook lookup; callers must already have verified Paystack signature. */
export async function getPaystackOrderByProviderReference(reference: string): Promise<PaystackPaymentOrder | null> {
  const providerReference = requiredText(reference, 'provider reference', 120);
  const result = await pool.query(
    `SELECT id,provider_reference,amount_minor,currency,purpose,status,expires_at,created_at
       FROM jerry_payment_orders
      WHERE provider='paystack' AND provider_reference=$1 LIMIT 1`,
    [providerReference],
  );
  if (!result.rows[0]) return null;
  const order = mapOrder(result.rows[0]);
  if (!Number.isSafeInteger(order.amountMinor)) {
    throw new Error('Stored payment order amount exceeds safe integer range.');
  }
  return order;
}


/**
 * Reconcile a previously verified Paystack NGN receipt using independently
 * verified FX evidence. The pending receipt remains immutable and excluded;
 * a second, linked verified ledger fact records the conservative USD value.
 * This function never fetches a rate and never moves money.
 */
export async function recordVerifiedNgnReceiptValuation(input: {
  ownerUid: string;
  providerTransactionId: number;
  quote: VerifiedNgnUsdQuote;
}): Promise<{
  valuationEvidenceId: string;
  ledgerEventId: string;
  valuation: ReturnType<typeof valueVerifiedNgnReceiptInUsd>;
  duplicate: boolean;
}> {
  const ownerUid = requiredText(input.ownerUid, 'owner UID', 256);
  if (!Number.isSafeInteger(input.providerTransactionId) || input.providerTransactionId <= 0) {
    throw new Error('Invalid Paystack provider transaction ID.');
  }
  const quote = input.quote;
  const now = new Date().toISOString();

  return inTransaction(async (client) => {
    const selected = await client.query(
      `SELECT e.id AS source_event_id,e.user_id,e.amount_minor,e.currency,e.occurred_at,
              e.status,e.event_type,e.source,e.provider_reference,e.evidence_reference,
              e.evidence_sha256,s.provider_transaction_id
         FROM jerry_payment_settlements s
         JOIN jerry_business_financial_events e
           ON e.user_id=s.user_id
          AND e.idempotency_key='paystack:settlement:' || s.provider_transaction_id::text
         JOIN users u ON u.id=s.user_id
        WHERE u.uid=$1 AND s.provider='paystack' AND s.provider_transaction_id=$2
        FOR UPDATE OF e`,
      [ownerUid, input.providerTransactionId],
    );
    const source = selected.rows[0];
    if (!source) throw new Error('No owner-scoped verified Paystack receipt exists for this transaction.');
    if (source.event_type !== 'receipt' || source.source !== 'paystack' ||
        source.currency !== 'NGN' || source.status !== 'pending') {
      throw new Error('Paystack receipt is not eligible for first-time FX reconciliation.');
    }
    const amountKobo = Number(source.amount_minor);
    if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
      throw new Error('Stored NGN receipt amount is outside the safe integer range.');
    }

    const valuation = valueVerifiedNgnReceiptInUsd({
      amountKobo,
      occurredAt: new Date(source.occurred_at).toISOString(),
      quote,
      now,
    });
    const quoteDigest = sha256(JSON.stringify({
      quoteId: quote.quoteId,
      source: quote.source,
      ngnPerUsd: quote.ngnPerUsd,
      observedAt: quote.observedAt,
      validUntil: quote.validUntil,
      verifiedAt: quote.verifiedAt,
      evidenceReference: quote.evidenceReference,
      evidenceSha256: quote.evidenceSha256,
    }));

    const existing = await client.query(
      `SELECT id,quote_id,quote_digest,usd_amount_minor,ngn_per_usd
         FROM jerry_fx_valuation_evidence
        WHERE source_financial_event_id=$1`,
      [source.source_event_id],
    );
    if (existing.rows[0]) {
      const row = existing.rows[0];
      if (row.quote_id !== quote.quoteId || row.quote_digest !== quoteDigest ||
          Number(row.usd_amount_minor) !== valuation.targetCurrencyMinor) {
        throw new Error('Receipt already has a different FX valuation; append-only evidence requires manual review.');
      }
      const ledger = await client.query(
        `SELECT id FROM jerry_business_financial_events
          WHERE user_id=$1 AND idempotency_key=$2`,
        [source.user_id, `paystack:fx-valuation:${input.providerTransactionId}:${quoteDigest}`],
      );
      if (!ledger.rows[0]) throw new Error('FX valuation evidence has no verified ledger event; manual review required.');
      return {
        valuationEvidenceId: String(row.id),
        ledgerEventId: String(ledger.rows[0].id),
        valuation,
        duplicate: true,
      };
    }

    const valuationEvidenceId = randomUUID();
    const ledgerEventId = randomUUID();
    const providerReference = `paystack-fx:${input.providerTransactionId}:${quoteDigest.slice(0, 24)}`;
    const idempotencyKey = `paystack:fx-valuation:${input.providerTransactionId}:${quoteDigest}`;
    const combinedEvidenceReference = `receipt:${source.evidence_reference};fx:${quote.evidenceReference.trim()}`;
    const combinedEvidenceHash = sha256(JSON.stringify({
      receiptEvidenceSha256: source.evidence_sha256,
      quoteDigest,
      valuation,
    }));

    await client.query(
      `INSERT INTO jerry_fx_valuation_evidence
        (id,user_id,source_financial_event_id,provider_transaction_id,quote_id,quote_digest,
         source,ngn_per_usd,quote_observed_at,quote_valid_until,quote_verified_at,
         source_evidence_reference,source_evidence_sha256,source_amount_minor,
         usd_amount_minor,rounding)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'down_to_nearest_usd_cent')`,
      [valuationEvidenceId, source.user_id, source.source_event_id, input.providerTransactionId,
        quote.quoteId, quoteDigest, quote.source, quote.ngnPerUsd, new Date(quote.observedAt),
        new Date(quote.validUntil), new Date(quote.verifiedAt), quote.evidenceReference.trim(),
        quote.evidenceSha256, amountKobo, valuation.targetCurrencyMinor],
    );

    await client.query(
      `INSERT INTO jerry_business_financial_events
        (id,user_id,event_type,status,amount_minor,currency,usd_amount_minor,fx_rate,
         occurred_at,verified_at,source,provider_reference,evidence_reference,
         evidence_sha256,idempotency_key,metadata)
       VALUES ($1,$2,'receipt','verified',$3,'NGN',$4,$5,$6,$7,'paystack',$8,$9,$10,$11,$12::jsonb)`,
      [ledgerEventId, source.user_id, amountKobo, valuation.targetCurrencyMinor,
        quote.ngnPerUsd, source.occurred_at, now, providerReference,
        combinedEvidenceReference, combinedEvidenceHash, idempotencyKey,
        JSON.stringify({
          sourceFinancialEventId: source.source_event_id,
          providerTransactionId: input.providerTransactionId,
          fxValuationEvidenceId: valuationEvidenceId,
          fxQuoteId: quote.quoteId,
          rounding: valuation.rounding,
        })],
    );

    return { valuationEvidenceId, ledgerEventId, valuation, duplicate: false };
  });
}


/**
 * Authoritative owner-scoped read-only ledger summary. Reconciliation is
 * derived from a repeatable-read database snapshot and exact row count; no
 * browser-provided events, counts, or flags are accepted.
 */
export async function getOwnerBusinessFinancialLedgerSummary(ownerUid: string): Promise<{
  asOf: string;
  eventCount: number;
  totals: import('../lib/businessFinancialLedger.ts').BusinessFinancialLedgerTotals;
  operatingProfitUsd: number;
  availableSurplusUsd: number;
}> {
  const uid = requiredText(ownerUid, 'owner UID', 256);
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const rows = await client.query(
      `SELECT e.event_type,e.status,e.amount_minor,e.currency,e.usd_amount_minor,
              e.source,e.provider_reference,e.evidence_reference,e.evidence_sha256,
              e.verified_at,e.idempotency_key
         FROM jerry_business_financial_events e
         JOIN users u ON u.id=e.user_id
        WHERE u.uid=$1
        ORDER BY e.created_at ASC,e.id ASC`,
      [uid],
    );
    const countResult = await client.query(
      `SELECT count(*)::text AS event_count
         FROM jerry_business_financial_events e
         JOIN users u ON u.id=e.user_id
        WHERE u.uid=$1`,
      [uid],
    );
    const countText = countResult.rows[0]?.event_count;
    if (typeof countText !== 'string' || !/^\d+$/.test(countText)) {
      throw new Error('Ledger reconciliation count is invalid.');
    }
    const evidenceCount = Number(countText);
    if (!Number.isSafeInteger(evidenceCount) || evidenceCount !== rows.rows.length) {
      throw new Error('Ledger snapshot is incomplete or exceeds safe row-count limits.');
    }
    const events: import('../lib/businessFinancialLedger.ts').VerifiedBusinessFinancialEvent[] =
      rows.rows.map((row) => {
        const eventType = row.event_type;
        const status = row.status;
        const currency = row.currency;
        const amountRaw = row.amount_minor;
        const amountMinor = typeof amountRaw === 'string' && /^\\d+$/.test(amountRaw)
          ? Number(amountRaw)
          : amountRaw;
        const source = row.source;
        const evidenceHash = row.evidence_sha256;
        if (typeof eventType !== 'string' || typeof status !== 'string' ||
            !['receipt','refund','chargeback','provider_fee','bank_fee','operating_expense','tax_obligation','protected_reserve','commitment'].includes(eventType) ||
            !['pending','verified','reversed'].includes(status) ||
            typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency) ||
            !Number.isSafeInteger(amountMinor) || Number(amountMinor) <= 0 ||
            typeof source !== 'string' || !['paystack','flutterwave','stripe','paypal','bank_statement','manual_owner_verified'].includes(source) ||
            typeof row.provider_reference !== 'string' || !row.provider_reference.trim() ||
            typeof row.evidence_reference !== 'string' || !row.evidence_reference.trim() ||
            typeof evidenceHash !== 'string' || !/^[a-f0-9]{64}$/.test(evidenceHash) ||
            typeof row.idempotency_key !== 'string' || !row.idempotency_key.trim() ||
            (status === 'verified' && !row.verified_at)) {
          throw new Error('Ledger contains an unsupported or malformed accounting row.');
        }
        let usdAmountMinor: number | null = null;
        if (status === 'verified') {
          const raw = row.usd_amount_minor;
          if (typeof raw === 'string' && /^\d+$/.test(raw)) {
            const parsed = Number(raw);
            if (Number.isSafeInteger(parsed) && parsed > 0) usdAmountMinor = parsed;
          } else if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0) {
            usdAmountMinor = raw;
          }
        }
        return {
          eventType: eventType as import('../lib/businessFinancialLedger.ts').BusinessFinancialEventType,
          status: status as 'pending' | 'verified' | 'reversed',
          usdAmountMinor,
        };
      });
    const { calculateBusinessFinancialLedgerTotals, availableBusinessSurplusUsd, businessOperatingProfitUsd } =
      await import('../lib/businessFinancialLedger.ts');
    const totals = calculateBusinessFinancialLedgerTotals(events, {
      complete: true,
      evidenceCount,
    });
    if (!totals.reconciled) {
      throw new Error('Ledger evidence is incomplete or cannot be safely reconciled.');
    }
    const operatingProfitUsd = businessOperatingProfitUsd(totals);
    const availableSurplusUsd = availableBusinessSurplusUsd(totals);
    await client.query('COMMIT');
    return {
      asOf: new Date().toISOString(),
      eventCount: evidenceCount,
      totals,
      operatingProfitUsd,
      availableSurplusUsd,
    };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  } finally {
    client.release();
  }
}


/**
 * Owner-scoped, read-only review queue derived from immutable Paystack refund
 * evidence. Only verified USD refunds lacking a reversal link are listed;
 * pending NGN refunds remain outside USD accounting and this queue.
 */
export async function listPaystackRefundsRequiringOwnerReview(ownerUid: string): Promise<Array<{
  refundEventId: string;
  refundReference: string;
  transactionReference: string;
  amountMinor: string;
  currency: 'USD';
  occurredAt: string;
  receiptEventId: string;
  receiptAmountMinor: string;
  reasonCode: 'verified_refund_not_linked';
}>> {
  const uid = requiredText(ownerUid, 'owner UID', 256);
  const result = await pool.query(
    `SELECT refund.id AS refund_event_id,
            refund.provider_reference AS refund_reference,
            refund.metadata->>'transactionReference' AS transaction_reference,
            refund.amount_minor::text AS amount_minor,
            refund.occurred_at,
            receipt.id AS receipt_event_id,
            receipt.amount_minor::text AS receipt_amount_minor
       FROM jerry_business_financial_events refund
       JOIN users owner ON owner.id=refund.user_id
       JOIN jerry_business_financial_events receipt
         ON receipt.user_id=refund.user_id
        AND receipt.source='paystack'
        AND receipt.event_type='receipt'
        AND receipt.provider_reference=refund.metadata->>'transactionReference'
        AND receipt.metadata->>'providerTransactionId'=refund.metadata->>'providerTransactionId'
      WHERE owner.uid=$1
        AND refund.source='paystack'
        AND refund.event_type='refund'
        AND refund.status='verified'
        AND refund.currency='USD'
        AND NOT EXISTS (
          SELECT 1 FROM jerry_business_financial_event_reversals link
           WHERE link.user_id=refund.user_id
             AND link.reversal_event_id=refund.id
        )
      ORDER BY refund.occurred_at ASC, refund.id ASC
      LIMIT 100`,
    [uid],
  );
  return result.rows.map((row) => ({
    refundEventId: String(row.refund_event_id),
    refundReference: String(row.refund_reference),
    transactionReference: String(row.transaction_reference),
    amountMinor: String(row.amount_minor),
    currency: 'USD' as const,
    occurredAt: new Date(row.occurred_at).toISOString(),
    receiptEventId: String(row.receipt_event_id),
    receiptAmountMinor: String(row.receipt_amount_minor),
    reasonCode: 'verified_refund_not_linked' as const,
  }));
}

/**
 * Persist an independently API-verified Paystack refund as immutable owner
 * accounting evidence. USD refunds are linked to their verified USD receipt;
 * NGN refunds remain pending and are deliberately excluded from USD revenue
 * until a separately verified FX valuation exists.
 */
export async function recordVerifiedPaystackRefund(input: {
  refund: PaystackVerifiedRefund;
  signatureKeyId: string;
}): Promise<{
  refundEventId: string;
  currency: 'NGN' | 'USD';
  linked: boolean;
  linkRequiresOwnerReview: boolean;
  duplicate: boolean;
  reversal?: {
    cumulativeReversedMinor: string;
    remainingReceiptMinor: string;
    duplicate: boolean;
  };
}> {
  const refund = input.refund;
  const signatureKeyId = requiredText(input.signatureKeyId, 'Paystack signing key ID', 120);
  if (!refund || refund.status !== 'processed' ||
      !/^[A-Za-z0-9._-]{1,128}$/.test(refund.refundReference) ||
      !/^[A-Za-z0-9._-]{1,128}$/.test(refund.transactionReference) ||
      !Number.isSafeInteger(refund.refundId) || refund.refundId <= 0 ||
      !Number.isSafeInteger(refund.providerTransactionId) || refund.providerTransactionId <= 0 ||
      !/^[1-9][0-9]{0,17}$/.test(refund.amountMinor) ||
      !/^[1-9][0-9]{0,17}$/.test(refund.originalTransactionAmountMinor) ||
      !['NGN', 'USD'].includes(refund.currency)) {
    throw new Error('Invalid independently verified Paystack refund facts.');
  }

  const evidenceReference = `paystack:refund:${refund.refundId}`;
  const idempotencyKey = `paystack:refund:${refund.refundId}`;
  const verifiedAt = new Date();
  // Keep the evidence digest stable across webhook retries; ingestion time is
  // metadata, not part of the provider's independently verified financial fact.
  const evidenceSha256 = sha256(JSON.stringify({
    provider: 'paystack',
    refund,
  }));

  const persisted = await inTransaction(async (client) => {
    const receiptResult = await client.query(
      `SELECT event.id,event.user_id,event.event_type,event.status,
              event.amount_minor::text,event.currency,event.usd_amount_minor::text,
              event.source,event.provider_reference,event.metadata,
              owner.uid,owner.email
         FROM jerry_business_financial_events event
         JOIN users owner ON owner.id=event.user_id
        WHERE event.source='paystack'
          AND event.event_type='receipt'
          AND event.provider_reference=$1
          AND event.metadata->>'providerTransactionId'=$2
        FOR SHARE OF event,owner`,
      [refund.transactionReference, String(refund.providerTransactionId)],
    );
    if (receiptResult.rowCount !== 1) {
      throw new Error('Refund does not resolve to exactly one owner-scoped Paystack receipt.');
    }
    const receipt = receiptResult.rows[0];
    const receiptAmount = BigInt(String(receipt.amount_minor));
    const refundAmount = BigInt(refund.amountMinor);
    const verifiedTransactionAmount = BigInt(refund.originalTransactionAmountMinor);
    if (receiptAmount <= 0n || verifiedTransactionAmount !== receiptAmount || refundAmount > receiptAmount ||
        receipt.source !== 'paystack' ||
        (refund.currency === 'USD' &&
          (receipt.currency !== 'USD' || receipt.status !== 'verified' ||
           String(receipt.usd_amount_minor) !== String(receipt.amount_minor))) ||
        (refund.currency === 'NGN' &&
          (receipt.currency !== 'NGN' || receipt.status !== 'pending'))) {
      throw new Error('Refund currency, amount or original receipt state does not match the verified receipt.');
    }

    const existing = await client.query(
      `SELECT id,event_type,status,amount_minor::text,currency,usd_amount_minor::text,
              evidence_sha256,provider_reference
         FROM jerry_business_financial_events
        WHERE user_id=$1 AND (
          idempotency_key=$2 OR (source='paystack' AND provider_reference=$3)
        )
        FOR SHARE`,
      [receipt.user_id, idempotencyKey, refund.refundReference],
    );
    if ((existing.rowCount ?? existing.rows.length) > 1) {
      // The idempotency key and provider reference are independently unique
      // in normal operation. If legacy/corrupt data makes them resolve to
      // different rows, never select an arbitrary first match and report a
      // successful replay; stop for explicit reconciliation instead.
      throw new Error('Multiple existing Paystack refund records match this verified refund; manual review required.');
    }
    if (existing.rowCount) {
      const row = existing.rows[0];
      const expectedStatus = refund.currency === 'USD' ? 'verified' : 'pending';
      if (row.event_type !== 'refund' || row.status !== expectedStatus ||
          String(row.amount_minor) !== refund.amountMinor || row.currency !== refund.currency ||
          String(row.provider_reference) !== refund.refundReference ||
          String(row.evidence_sha256) !== evidenceSha256) {
        throw new Error('Existing Paystack refund evidence conflicts with this verified provider response.');
      }
      return {
        refundEventId: String(row.id),
        receiptEventId: String(receipt.id),
        uid: String(receipt.uid),
        email: String(receipt.email),
        duplicate: true,
      };
    }

    const refundEventId = randomUUID();
    const metadata = {
      providerTransactionId: refund.providerTransactionId,
      transactionReference: refund.transactionReference,
      refundId: refund.refundId,
      refundReference: refund.refundReference,
      currency: refund.currency,
      signatureKeyId,
      verifiedAt: verifiedAt.toISOString(),
    };
    await client.query(
      `INSERT INTO jerry_business_financial_events
        (id,user_id,event_type,status,amount_minor,currency,usd_amount_minor,
         occurred_at,verified_at,source,provider_reference,evidence_reference,
         evidence_sha256,idempotency_key,metadata)
       VALUES ($1,$2,'refund',$3,$4,$5,$6,now(),$7,'paystack',$8,$9,$10,$11,$12::jsonb)`,
      [
        refundEventId, receipt.user_id,
        refund.currency === 'USD' ? 'verified' : 'pending',
        refund.amountMinor, refund.currency,
        refund.currency === 'USD' ? refund.amountMinor : null,
        refund.currency === 'USD' ? verifiedAt : null,
        refund.refundReference, evidenceReference, evidenceSha256,
        idempotencyKey, JSON.stringify(metadata),
      ],
    );
    return {
      refundEventId,
      receiptEventId: String(receipt.id),
      uid: String(receipt.uid),
      email: String(receipt.email),
      duplicate: false,
    };
  });

  if (refund.currency === 'NGN') {
    return {
      refundEventId: persisted.refundEventId,
      currency: 'NGN',
      linked: false,
      linkRequiresOwnerReview: false,
      duplicate: persisted.duplicate,
    };
  }

  try {
    const reversal = await linkVerifiedBusinessFinancialReversalForUser({
      uid: persisted.uid,
      email: persisted.email,
      receiptEventId: persisted.receiptEventId,
      reversalEventId: persisted.refundEventId,
    });
    return {
      refundEventId: persisted.refundEventId,
      currency: 'USD',
      linked: true,
      linkRequiresOwnerReview: false,
      duplicate: persisted.duplicate,
      reversal: {
        cumulativeReversedMinor: reversal.cumulativeReversedMinor,
        remainingReceiptMinor: reversal.remainingReceiptMinor,
        duplicate: reversal.duplicate,
      },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : '';
    const requiresReview = /cannot exceed the original receipt|already linked to a different receipt|not an independently verified USD provider receipt|does not have an exact supported USD provider valuation|must be independently verified, USD-valued|USD reversal valuation must equal|cannot reverse itself/i.test(reason);
    if (!requiresReview) throw error;
    // The immutable verified refund fact remains recorded, but an invalid,
    // over-limit or inconsistent link must never reduce portfolio revenue.
    return {
      refundEventId: persisted.refundEventId,
      currency: 'USD',
      linked: false,
      linkRequiresOwnerReview: true,
      duplicate: persisted.duplicate,
    };
  }
}
