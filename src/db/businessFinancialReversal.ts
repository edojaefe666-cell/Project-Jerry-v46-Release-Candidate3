import { createHash, randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { getOrCreateUser } from './users.ts';

function requiredText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`Invalid ${label}.`);
  }
  return value.trim();
}

function minorUnits(value: unknown, label: string): bigint {
  const raw = typeof value === 'string' ? value : String(value ?? '');
  if (!/^\d+$/.test(raw)) throw new Error(`Invalid ${label} minor-unit amount.`);
  const parsed = BigInt(raw);
  if (parsed <= 0n) throw new Error(`Invalid ${label} minor-unit amount.`);
  return parsed;
}

export interface BusinessFinancialReversalLinkResult {
  receiptEventId: string;
  reversalEventId: string;
  provider: string;
  amountMinor: string;
  cumulativeReversedMinor: string;
  remainingReceiptMinor: string;
  duplicate: boolean;
}

/**
 * Links an already-persisted, independently verified USD refund/chargeback to
 * its original provider receipt. It never creates provider facts or calls a
 * payment API. Receipt row locking serializes cumulative reversal checks.
 */
export async function linkVerifiedBusinessFinancialReversalForUser(input: {
  uid: string;
  email: string;
  receiptEventId: string;
  reversalEventId: string;
}): Promise<BusinessFinancialReversalLinkResult> {
  const receiptEventId = requiredText(input.receiptEventId, 'receipt event ID', 120);
  const reversalEventId = requiredText(input.reversalEventId, 'reversal event ID', 120);
  if (receiptEventId === reversalEventId) throw new Error('A financial event cannot reverse itself.');

  const client = await createPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [uid]);

    const receiptResult = await client.query(
      `SELECT id,event_type,status,amount_minor::text,currency,usd_amount_minor::text,
              source,verified_at,evidence_reference,evidence_sha256
         FROM jerry_business_financial_events
        WHERE user_id=$1 AND id=$2
        FOR UPDATE`,
      [user.id, receiptEventId],
    );
    const receipt = receiptResult.rows[0];
    if (!receipt || receipt.event_type !== 'receipt' || receipt.status !== 'verified' ||
        receipt.currency !== 'USD' || !receipt.verified_at ||
        !receipt.evidence_reference || !/^[a-f0-9]{64}$/.test(String(receipt.evidence_sha256))) {
      throw new Error('Original receipt is not an independently verified USD provider receipt.');
    }
    const receiptMinor = minorUnits(receipt.amount_minor, 'receipt');
    const receiptUsdMinor = minorUnits(receipt.usd_amount_minor, 'receipt USD valuation');
    if (receiptMinor !== receiptUsdMinor ||
        !['paystack','flutterwave','stripe','paypal'].includes(String(receipt.source))) {
      throw new Error('Original receipt does not have an exact supported USD provider valuation.');
    }

    const reversalResult = await client.query(
      `SELECT id,event_type,status,amount_minor::text,currency,usd_amount_minor::text,
              source,verified_at,evidence_reference,evidence_sha256
         FROM jerry_business_financial_events
        WHERE user_id=$1 AND id=$2
        FOR UPDATE`,
      [user.id, reversalEventId],
    );
    const reversal = reversalResult.rows[0];
    if (!reversal || !['refund','chargeback'].includes(String(reversal.event_type)) ||
        reversal.status !== 'verified' || reversal.currency !== 'USD' || !reversal.verified_at ||
        !reversal.evidence_reference || !/^[a-f0-9]{64}$/.test(String(reversal.evidence_sha256)) ||
        reversal.source !== receipt.source) {
      throw new Error('Reversal must be independently verified, USD-valued and from the receipt provider.');
    }
    const reversalMinor = minorUnits(reversal.amount_minor, 'reversal');
    const reversalUsdMinor = minorUnits(reversal.usd_amount_minor, 'reversal USD valuation');
    if (reversalMinor !== reversalUsdMinor) {
      throw new Error('USD reversal valuation must equal its verified USD amount.');
    }

    const prior = await client.query(
      `SELECT receipt_event_id,provider,amount_minor::text
         FROM jerry_business_financial_event_reversals
        WHERE user_id=$1 AND reversal_event_id=$2
        FOR SHARE`,
      [user.id, reversalEventId],
    );
    if (prior.rowCount) {
      const row = prior.rows[0];
      if (String(row.receipt_event_id) !== receiptEventId ||
          String(row.provider) !== String(receipt.source) ||
          minorUnits(row.amount_minor, 'linked reversal') !== reversalMinor) {
        throw new Error('This reversal event is already linked to a different receipt.');
      }
      const sum = await client.query(
        `SELECT COALESCE(SUM(amount_minor),0)::text AS total
           FROM jerry_business_financial_event_reversals
          WHERE user_id=$1 AND receipt_event_id=$2`,
        [user.id, receiptEventId],
      );
      const cumulative = BigInt(String(sum.rows[0].total));
      await client.query('COMMIT');
      return {
        receiptEventId, reversalEventId, provider: String(receipt.source),
        amountMinor: reversalMinor.toString(), cumulativeReversedMinor: cumulative.toString(),
        remainingReceiptMinor: (receiptMinor - cumulative).toString(), duplicate: true,
      };
    }

    const sum = await client.query(
      `SELECT COALESCE(SUM(amount_minor),0)::text AS total
         FROM jerry_business_financial_event_reversals
        WHERE user_id=$1 AND receipt_event_id=$2`,
      [user.id, receiptEventId],
    );
    const alreadyReversed = BigInt(String(sum.rows[0].total));
    if (alreadyReversed + reversalMinor > receiptMinor) {
      throw new Error('Cumulative verified refunds and chargebacks cannot exceed the original receipt.');
    }

    await client.query(
      `INSERT INTO jerry_business_financial_event_reversals
        (user_id,receipt_event_id,reversal_event_id,provider,currency,amount_minor)
       VALUES ($1,$2,$3,$4,'USD',$5)`,
      [user.id, receiptEventId, reversalEventId, receipt.source, reversalMinor.toString()],
    );
    const cumulative = alreadyReversed + reversalMinor;
    await client.query('COMMIT');
    return {
      receiptEventId, reversalEventId, provider: String(receipt.source),
      amountMinor: reversalMinor.toString(), cumulativeReversedMinor: cumulative.toString(),
      remainingReceiptMinor: (receiptMinor - cumulative).toString(), duplicate: false,
    };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    client.release();
  }
}


export interface VerifiedPaystackRefundRecordInput {
  refundReference: string;
  transactionReference: string;
  refundId: number;
  providerTransactionId: number;
  amountMinor: string;
  originalTransactionAmountMinor: string;
  currency: 'NGN' | 'USD';
  verifiedAt?: string;
}

/** Persist a provider-verified refund; USD event + receipt link commit atomically. */
export async function recordVerifiedPaystackRefundForUser(input: VerifiedPaystackRefundRecordInput): Promise<{
  refundEventId: string; receiptEventId: string; amountMinor: string;
  currency: 'NGN' | 'USD'; duplicate: boolean;
}> {
  const refundReference = requiredText(input.refundReference, 'refund reference', 128);
  const transactionReference = requiredText(input.transactionReference, 'transaction reference', 128);
  const amountMinor = minorUnits(input.amountMinor, 'refund');
  const originalTransactionAmountMinor = minorUnits(input.originalTransactionAmountMinor, 'original provider transaction');
  if (!Number.isSafeInteger(input.refundId) || input.refundId <= 0 ||
      !Number.isSafeInteger(input.providerTransactionId) || input.providerTransactionId <= 0 ||
      !['NGN','USD'].includes(input.currency)) throw new Error('Invalid verified Paystack refund facts.');
  const verifiedAt = new Date(input.verifiedAt ?? Date.now());
  if (!Number.isFinite(verifiedAt.getTime())) throw new Error('Invalid refund verification time.');
  const client = await createPool().connect();
  const idempotencyKey = `paystack:refund:${input.refundId}`;
  const evidenceReference = `paystack:refund:${refundReference}:transaction:${input.providerTransactionId}`;
  const evidenceSha256 = createHash('sha256').update(JSON.stringify({
    provider: 'paystack', refundReference, transactionReference, refundId: input.refundId,
    providerTransactionId: input.providerTransactionId, amountMinor: amountMinor.toString(),
    currency: input.currency, status: 'processed', verifiedAt: verifiedAt.toISOString(),
  })).digest('hex');
  try {
    await client.query('BEGIN');
    const ownerLookup = await client.query(
      `SELECT user_id FROM jerry_business_financial_events
        WHERE event_type='receipt' AND source='paystack'
          AND provider_reference=$1 AND metadata->>'providerTransactionId'=$2`,
      [transactionReference, String(input.providerTransactionId)],
    );
    if (ownerLookup.rowCount !== 1) throw new Error('Original Paystack receipt is missing or ambiguous.');
    const ownerId = Number(ownerLookup.rows[0].user_id);
    if (!Number.isSafeInteger(ownerId) || ownerId <= 0) throw new Error('Original receipt owner is invalid.');
    // Lock the original receipt before summing reversals. This is the same
    // serialization point used by the general reversal-linking service.
    const receiptResult = await client.query(
      `SELECT id,user_id,status,amount_minor::text,currency,usd_amount_minor::text
         FROM jerry_business_financial_events
        WHERE user_id=$1 AND event_type='receipt' AND source='paystack'
          AND provider_reference=$2 AND metadata->>'providerTransactionId'=$3
        FOR UPDATE`,
      [ownerId, transactionReference, String(input.providerTransactionId)],
    );
    if (receiptResult.rowCount !== 1) throw new Error('Original Paystack receipt changed during verification.');
    const receipt = receiptResult.rows[0];
    const duplicate = await client.query(
      `SELECT id,amount_minor::text,currency,provider_reference,metadata->>'sourceReceiptEventId' AS receipt_event_id
         FROM jerry_business_financial_events WHERE user_id=$1 AND idempotency_key=$2 FOR SHARE`,
      [ownerId, idempotencyKey],
    );
    if (duplicate.rows[0]) {
      const prior = duplicate.rows[0];
      if (String(prior.receipt_event_id ?? '') !== String(receipt.id) ||
          String(prior.amount_minor) !== amountMinor.toString() || prior.currency !== input.currency ||
          String(prior.provider_reference) !== refundReference) {
        throw new Error('Refund idempotency key is already bound to a different receipt.');
      }
      await client.query('COMMIT');
      return { refundEventId: String(prior.id), receiptEventId: String(receipt.id),
        amountMinor: amountMinor.toString(), currency: input.currency, duplicate: true };
    }
    const receiptAmount = minorUnits(receipt.amount_minor, 'original receipt');
    if (receipt.currency !== input.currency ||
        (input.currency === 'USD' && (receipt.status !== 'verified' || !receipt.usd_amount_minor ||
          minorUnits(receipt.usd_amount_minor, 'original USD valuation') !== receiptAmount)) ||
        (input.currency === 'NGN' && !['pending','verified'].includes(String(receipt.status)))) {
      throw new Error('Original Paystack receipt currency or verification state does not match the refund.');
    }
    if (originalTransactionAmountMinor !== receiptAmount) throw new Error('Stored original receipt amount does not match Paystack verification.');
    if (amountMinor > receiptAmount) throw new Error('Refund exceeds the original Paystack receipt amount.');
    const refundEventId = randomUUID();
    const isUsd = input.currency === 'USD';
    await client.query(
      `INSERT INTO jerry_business_financial_events
        (id,user_id,event_type,status,amount_minor,currency,usd_amount_minor,
         occurred_at,verified_at,source,provider_reference,evidence_reference,
         evidence_sha256,idempotency_key,metadata)
       VALUES ($1,$2,'refund',$3,$4,$5,$6,$7,$8,'paystack',$9,$10,$11,$12,$13::jsonb)`,
      [refundEventId,ownerId,isUsd ? 'verified' : 'pending',amountMinor.toString(),input.currency,
        isUsd ? amountMinor.toString() : null,verifiedAt,isUsd ? verifiedAt : null,
        refundReference,evidenceReference,evidenceSha256,idempotencyKey,
        JSON.stringify({ refundId: input.refundId, providerTransactionId: input.providerTransactionId,
          transactionReference, sourceReceiptEventId: String(receipt.id), providerStatus: 'processed' })],
    );
    if (isUsd) {
      const prior = await client.query(
        `SELECT COALESCE(SUM(amount_minor),0)::text AS total
           FROM jerry_business_financial_event_reversals WHERE user_id=$1 AND receipt_event_id=$2`,
        [ownerId, String(receipt.id)],
      );
      const alreadyReversed = BigInt(String(prior.rows[0].total));
      if (alreadyReversed + amountMinor > receiptAmount) {
        throw new Error('Cumulative Paystack refunds cannot exceed the original receipt.');
      }
      await client.query(
        `INSERT INTO jerry_business_financial_event_reversals
          (user_id,receipt_event_id,reversal_event_id,provider,currency,amount_minor)
         VALUES ($1,$2,$3,'paystack','USD',$4)`,
        [ownerId,String(receipt.id),refundEventId,amountMinor.toString()],
      );
    }
    await client.query('COMMIT');
    return { refundEventId, receiptEventId: String(receipt.id), amountMinor: amountMinor.toString(),
      currency: input.currency, duplicate: false };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  } finally { client.release(); }
}
