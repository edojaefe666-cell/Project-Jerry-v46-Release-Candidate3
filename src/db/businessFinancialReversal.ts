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
  const uid = requiredText(input.uid, 'owner UID', 256);
  const receiptEventId = requiredText(input.receiptEventId, 'receipt event ID', 120);
  const reversalEventId = requiredText(input.reversalEventId, 'reversal event ID', 120);
  if (receiptEventId === reversalEventId) throw new Error('A financial event cannot reverse itself.');

  const user = await getOrCreateUser(uid, input.email);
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
  uid: string;
  email: string;
  refundReference: string;
  transactionReference: string;
  refundId: number;
  providerTransactionId: number;
  amountMinor: string;
  currency: 'NGN' | 'USD';
  verifiedAt?: string;
}

/**
 * Persist an API-verified Paystack refund as an immutable financial event.
 * USD refunds are linked to their exact owner-scoped USD receipt in the same
 * transaction, including cumulative-refund bounds. NGN refunds remain pending
 * and cannot reduce USD revenue without a separate verified FX process.
 */
export async function recordVerifiedPaystackRefundForUser(input: VerifiedPaystackRefundRecordInput): Promise<{
  refundEventId: string;
  receiptEventId: string | null;
  amountMinor: string;
  currency: 'NGN' | 'USD';
  duplicate: boolean;
}> {
  const uid = requiredText(input.uid, 'owner UID', 256);
  const refundReference = requiredText(input.refundReference, 'refund reference', 128);
  const transactionReference = requiredText(input.transactionReference, 'transaction reference', 128);
  const amountMinor = minorUnits(input.amountMinor, 'refund');
  if (!Number.isSafeInteger(input.refundId) || input.refundId <= 0 ||
      !Number.isSafeInteger(input.providerTransactionId) || input.providerTransactionId <= 0 ||
      !['NGN','USD'].includes(input.currency)) {
    throw new Error('Invalid verified Paystack refund facts.');
  }
  const verifiedAt = new Date(input.verifiedAt ?? Date.now());
  if (!Number.isFinite(verifiedAt.getTime())) throw new Error('Invalid refund verification time.');
  const user = await getOrCreateUser(uid, input.email);
  const client = await createPool().connect();
  const idempotencyKey = `paystack:refund:${input.refundId}`;
  const evidenceReference = `paystack:refund:${refundReference}:transaction:${input.providerTransactionId}`;
  const evidencePayload = JSON.stringify({
    provider: 'paystack', refundReference, transactionReference,
    refundId: input.refundId, providerTransactionId: input.providerTransactionId,
    amountMinor: amountMinor.toString(), currency: input.currency,
    status: 'processed', verifiedAt: verifiedAt.toISOString(),
  });
  const evidenceSha256 = createHash('sha256').update(evidencePayload).digest('hex');
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [uid]);
    const duplicate = await client.query(
      `SELECT id,metadata->>'sourceReceiptEventId' AS receipt_event_id
         FROM jerry_business_financial_events
        WHERE user_id=$1 AND idempotency_key=$2
        FOR SHARE`,
      [user.id, idempotencyKey],
    );
    if (duplicate.rows[0]) {
      const prior = duplicate.rows[0];
      await client.query('COMMIT');
      return {
        refundEventId: String(prior.id),
        receiptEventId: prior.receipt_event_id ? String(prior.receipt_event_id) : null,
        amountMinor: amountMinor.toString(), currency: input.currency, duplicate: true,
      };
    }

    const receiptResult = await client.query(
      `SELECT id,event_type,status,amount_minor::text,currency,usd_amount_minor::text,
              source,provider_reference,metadata
         FROM jerry_business_financial_events
        WHERE user_id=$1 AND event_type='receipt' AND source='paystack'
          AND provider_reference=$2
          AND metadata->>'providerTransactionId'=$3
        FOR UPDATE`,
      [user.id, transactionReference, String(input.providerTransactionId)],
    );
    if (receiptResult.rowCount !== 1) {
      throw new Error('Original Paystack receipt is missing or ambiguous for this owner.');
    }
    const receipt = receiptResult.rows[0];
    const receiptAmount = minorUnits(receipt.amount_minor, 'original receipt');
    if (receipt.currency !== input.currency ||
        (input.currency === 'USD' && (receipt.status !== 'verified' ||
          !receipt.usd_amount_minor || minorUnits(receipt.usd_amount_minor, 'original USD valuation') !== receiptAmount)) ||
        (input.currency === 'NGN' && !['pending','verified'].includes(String(receipt.status)))) {
      throw new Error('Original Paystack receipt currency or verification state does not match the refund.');
    }
    if (amountMinor > receiptAmount) throw new Error('Refund exceeds the original Paystack receipt amount.');

    const refundEventId = randomUUID();
    const usdAmountMinor = input.currency === 'USD' ? amountMinor.toString() : null;
    const eventStatus = input.currency === 'USD' ? 'verified' : 'pending';
    await client.query(
      `INSERT INTO jerry_business_financial_events
        (id,user_id,event_type,status,amount_minor,currency,usd_amount_minor,
         occurred_at,verified_at,source,provider_reference,evidence_reference,
         evidence_sha256,idempotency_key,metadata)
       VALUES ($1,$2,'refund',$3,$4,$5,$6,$7,$8,'paystack',$9,$10,$11,$12,$13::jsonb)`,
      [refundEventId,user.id,eventStatus,amountMinor.toString(),input.currency,usdAmountMinor,
        verifiedAt, input.currency === 'USD' ? verifiedAt : null,
        refundReference,evidenceReference,evidenceSha256,idempotencyKey,
        JSON.stringify({ refundId: input.refundId, providerTransactionId: input.providerTransactionId,
          transactionReference, sourceReceiptEventId: String(receipt.id), providerStatus: 'processed' })],
    );

    if (input.currency === 'USD') {
      const prior = await client.query(
        `SELECT COALESCE(SUM(amount_minor),0)::text AS total
           FROM jerry_business_financial_event_reversals
          WHERE user_id=$1 AND receipt_event_id=$2`,
        [user.id, String(receipt.id)],
      );
      const alreadyReversed = BigInt(String(prior.rows[0].total));
      if (alreadyReversed + amountMinor > receiptAmount) {
        throw new Error('Cumulative Paystack refunds cannot exceed the original receipt.');
      }
      await client.query(
        `INSERT INTO jerry_business_financial_event_reversals
          (user_id,receipt_event_id,reversal_event_id,provider,currency,amount_minor)
         VALUES ($1,$2,$3,'paystack','USD',$4)`,
        [user.id,String(receipt.id),refundEventId,amountMinor.toString()],
      );
    }
    await client.query('COMMIT');
    return {
      refundEventId, receiptEventId: String(receipt.id),
      amountMinor: amountMinor.toString(), currency: input.currency, duplicate: false,
    };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  } finally {
    client.release();
  }
}
