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
  const uid = requiredText(input.uid, 'owner UID', 256);
  const email = requiredText(input.email, 'owner email', 320);
  const user = await getOrCreateUser(uid, email);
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


