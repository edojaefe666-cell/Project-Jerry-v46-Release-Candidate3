import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';
import { matchesFlutterwaveIntent, type FlutterwaveCurrency, type FlutterwaveVerifiedChargeFacts } from '../lib/flutterwavePaymentIntent.ts';

const pool: Pool = createPool();

export interface FlutterwavePaymentIntent {
  id: string;
  txRef: string;
  amountMinor: string;
  currency: FlutterwaveCurrency;
  purpose: string;
  status: 'created' | 'pending' | 'settled' | 'expired' | 'cancelled' | 'failed';
  createdAt: string;
  expiresAt: string;
  settledAt: string | null;
}

function requiredText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error('Invalid ' + label + '.');
  }
  return value.trim();
}
function sha256(value: Buffer | string): string {
  return createHash('sha256').update(value).digest('hex');
}
function mapIntent(row: Record<string, unknown>): FlutterwavePaymentIntent {
  return {
    id: String(row.id),
    txRef: String(row.tx_ref),
    amountMinor: String(row.amount_minor),
    currency: row.currency as FlutterwaveCurrency,
    purpose: String(row.purpose),
    status: row.status as FlutterwavePaymentIntent['status'],
    createdAt: new Date(String(row.created_at)).toISOString(),
    expiresAt: new Date(String(row.expires_at)).toISOString(),
    settledAt: row.settled_at ? new Date(String(row.settled_at)).toISOString() : null,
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

export async function createFlutterwavePaymentIntent(input: {
  ownerUid: string;
  amountMinor: number;
  currency: FlutterwaveCurrency;
  purpose: string;
  ttlMs?: number;
}): Promise<FlutterwavePaymentIntent> {
  const ownerUid = requiredText(input.ownerUid, 'owner UID', 256);
  const purpose = requiredText(input.purpose, 'payment purpose', 1000);
  const ttlMs = input.ttlMs ?? 15 * 60 * 1000;
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 ||
      !['USD', 'NGN'].includes(input.currency) || purpose.length < 5 ||
      !Number.isSafeInteger(ttlMs) || ttlMs < 60_000 || ttlMs > 24 * 60 * 60 * 1000) {
    throw new Error('Invalid payment amount, currency, purpose or expiry.');
  }
  const id = randomUUID();
  const txRef = 'jerry_' + randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + ttlMs);
  return inTransaction(async (client) => {
    const owner = await client.query('SELECT id FROM users WHERE uid=$1 FOR SHARE', [ownerUid]);
    if (!owner.rows[0]) throw new Error('Authenticated owner does not exist.');
    const inserted = await client.query(
      `INSERT INTO jerry_flutterwave_payment_intents
        (id,user_id,provider,tx_ref,amount_minor,currency,purpose,status,expires_at)
       VALUES ($1,$2,'flutterwave',$3,$4,$5,$6,'created',$7)
       RETURNING id,tx_ref,amount_minor,currency,purpose,status,created_at,expires_at,settled_at`,
      [id, owner.rows[0].id, txRef, String(input.amountMinor), input.currency, purpose, expiresAt],
    );
    return mapIntent(inserted.rows[0]);
  });
}

export async function getFlutterwavePaymentIntentForOwner(
  ownerUid: string, intentId: string,
): Promise<FlutterwavePaymentIntent | null> {
  const uid = requiredText(ownerUid, 'owner UID', 256);
  const id = requiredText(intentId, 'intent ID', 80);
  const result = await pool.query(
    `SELECT i.id,i.tx_ref,i.amount_minor,i.currency,i.purpose,i.status,i.created_at,i.expires_at,i.settled_at
       FROM jerry_flutterwave_payment_intents i
       JOIN users u ON u.id=i.user_id
      WHERE u.uid=$1 AND i.id=$2 LIMIT 1`,
    [uid, id],
  );
  return result.rows[0] ? mapIntent(result.rows[0]) : null;
}

export async function getFlutterwavePaymentIntentByReference(
  txRef: string,
): Promise<FlutterwavePaymentIntent | null> {
  const reference = requiredText(txRef, 'transaction reference', 128);
  const result = await pool.query(
    `SELECT id,tx_ref,amount_minor,currency,purpose,status,created_at,expires_at,settled_at
       FROM jerry_flutterwave_payment_intents
      WHERE provider='flutterwave' AND tx_ref=$1 LIMIT 1`,
    [reference],
  );
  return result.rows[0] ? mapIntent(result.rows[0]) : null;
}

export async function recordFlutterwaveWebhookReceipt(input: {
  eventKey: string;
  rawBody: Buffer;
}): Promise<{ inboxId: string; duplicate: boolean }> {
  const eventKey = requiredText(input.eventKey, 'webhook event key', 200);
  if (!Buffer.isBuffer(input.rawBody) || input.rawBody.length === 0 || input.rawBody.length > 1024 * 1024) {
    throw new Error('Invalid webhook body.');
  }
  const id = randomUUID();
  const digest = sha256(input.rawBody);
  const inserted = await pool.query(
    `INSERT INTO jerry_flutterwave_webhook_inbox
      (id,provider,provider_event_key,payload_sha256,processing_status)
     VALUES ($1,'flutterwave',$2,$3,'received')
     ON CONFLICT (provider,provider_event_key) DO NOTHING
     RETURNING id`,
    [id, eventKey, digest],
  );
  if (inserted.rows[0]) return { inboxId: String(inserted.rows[0].id), duplicate: false };
  const existing = await pool.query(
    `SELECT id,payload_sha256,processing_status
       FROM jerry_flutterwave_webhook_inbox
      WHERE provider='flutterwave' AND provider_event_key=$1`,
    [eventKey],
  );
  if (!existing.rows[0] || existing.rows[0].payload_sha256 !== digest) {
    throw new Error('Webhook event key collision with different payload.');
  }
  return {
    inboxId: String(existing.rows[0].id),
    duplicate: existing.rows[0].processing_status !== 'received',
  };
}

export async function finishFlutterwaveWebhookReceipt(input: {
  inboxId: string;
  status: 'processed' | 'rejected';
  rejectionCode?: string;
}): Promise<void> {
  const id = requiredText(input.inboxId, 'webhook inbox ID', 80);
  const rejectionCode = input.rejectionCode
    ? requiredText(input.rejectionCode, 'rejection code', 80)
    : null;
  await pool.query(
    `UPDATE jerry_flutterwave_webhook_inbox
        SET processing_status=$2,processed_at=now(),rejection_code=$3
      WHERE id=$1 AND processing_status='received'`,
    [id, input.status, rejectionCode],
  );
}

export async function recordVerifiedFlutterwaveSettlement(input: {
  txRef: string;
  charge: FlutterwaveVerifiedChargeFacts;
}): Promise<{ settlementId: string; intentId: string; ledgerEventId: string; duplicate: boolean }> {
  const txRef = requiredText(input.txRef, 'transaction reference', 128);
  const charge = input.charge;
  if (!/^[1-9][0-9]{0,24}$/.test(charge.amountMinor) ||
      !Number.isSafeInteger(Number(charge.transactionId)) ||
      Number(charge.transactionId) <= 0 ||
      !charge.paidAt || !Number.isFinite(Date.parse(charge.paidAt)) ||
      !['USD', 'NGN'].includes(charge.currency) ||
      charge.transactionReference !== txRef || charge.status !== 'successful') {
    throw new Error('Invalid independently verified Flutterwave charge.');
  }
  const settlementId = randomUUID();
  const ledgerEventId = randomUUID();
  const idempotencyKey = 'flutterwave:settlement:' + String(charge.transactionId);
  const evidenceReference = 'flutterwave:transaction:' + String(charge.transactionId);
  const evidenceSha256 = sha256(JSON.stringify({
    transactionId: charge.transactionId, transactionReference: charge.transactionReference,
    amountMinor: charge.amountMinor, currency: charge.currency, status: charge.status,
    paidAt: charge.paidAt,
  }));

  return inTransaction(async (client) => {
    const selected = await client.query(
      `SELECT i.id,i.user_id,i.tx_ref,i.amount_minor,i.currency,i.purpose,i.status,
              i.created_at,i.expires_at,i.settled_at
         FROM jerry_flutterwave_payment_intents i
        WHERE i.provider='flutterwave' AND i.tx_ref=$1
        FOR UPDATE`,
      [txRef],
    );
    const row = selected.rows[0];
    if (!row) throw new Error('No matching Jerry Flutterwave payment intent.');
    const intent = mapIntent(row);
    const facts = {
      txRef: intent.txRef, amountMinor: intent.amountMinor, currency: intent.currency,
      purpose: intent.purpose, status: intent.status, createdAt: intent.createdAt,
      expiresAt: intent.expiresAt,
    };
    if (intent.status === 'settled') {
      const existing = await client.query(
        `SELECT id,provider_transaction_id,tx_ref,amount_minor,currency,evidence_sha256
           FROM jerry_flutterwave_payment_settlements
          WHERE intent_id=$1`,
        [intent.id],
      );
      if (existing.rows[0] && String(existing.rows[0].provider_transaction_id) === String(charge.transactionId) &&
          String(existing.rows[0].tx_ref) === txRef &&
          String(existing.rows[0].amount_minor) === charge.amountMinor &&
          existing.rows[0].currency === charge.currency &&
          String(existing.rows[0].evidence_sha256) === evidenceSha256) {
        const ledger = await client.query(
          `SELECT id,event_type,status,amount_minor,currency,usd_amount_minor,source,
                  provider_reference,evidence_reference,evidence_sha256
             FROM jerry_business_financial_events
            WHERE user_id=$1 AND idempotency_key=$2`,
          [row.user_id, idempotencyKey],
        );
        const expectedStatus = charge.currency === 'USD' ? 'verified' : 'pending';
        if (!ledger.rows[0] || ledger.rows[0].event_type !== 'receipt' ||
            ledger.rows[0].status !== expectedStatus ||
            String(ledger.rows[0].amount_minor) !== charge.amountMinor ||
            ledger.rows[0].currency !== charge.currency ||
            (charge.currency === 'USD' && String(ledger.rows[0].usd_amount_minor) !== charge.amountMinor) ||
            (charge.currency === 'NGN' && ledger.rows[0].usd_amount_minor !== null) ||
            ledger.rows[0].source !== 'flutterwave' ||
            ledger.rows[0].provider_reference !== txRef ||
            ledger.rows[0].evidence_reference !== evidenceReference ||
            ledger.rows[0].evidence_sha256 !== evidenceSha256) {
          throw new Error('Settled payment has missing or inconsistent financial ledger evidence; manual review required.');
        }
        return {
          settlementId: String(existing.rows[0].id),
          intentId: intent.id,
          ledgerEventId: String(ledger.rows[0].id),
          duplicate: true,
        };
      }
      throw new Error('Intent is already settled or inconsistent with another provider transaction.');
    }
    if (!matchesFlutterwaveIntent(facts, charge, Date.now())) {
      throw new Error('Verified Flutterwave charge does not match one live owner payment intent.');
    }
    await client.query(
      `INSERT INTO jerry_flutterwave_payment_settlements
        (id,intent_id,user_id,provider,tx_ref,provider_transaction_id,amount_minor,currency,
         paid_at,verified_at,evidence_reference,evidence_sha256)
       VALUES ($1,$2,$3,'flutterwave',$4,$5,$6,$7,$8,now(),$9,$10)`,
      [settlementId, intent.id, row.user_id, txRef, Number(charge.transactionId),
        charge.amountMinor, charge.currency, new Date(charge.paidAt), evidenceReference, evidenceSha256],
    );
    // USD receipts are immediately USD-valued from the provider's exact
    // verified currency/amount. NGN receipts remain pending until separate
    // immutable FX evidence is supplied; never convert currencies implicitly.
    await client.query(
      `INSERT INTO jerry_business_financial_events
        (id,user_id,event_type,status,amount_minor,currency,usd_amount_minor,occurred_at,
         verified_at,source,provider_reference,evidence_reference,evidence_sha256,
         idempotency_key,metadata)
       VALUES ($1,$2,'receipt',$3,$4,$5,$6,$7,$8,'flutterwave',$9,$10,$11,$12,$13::jsonb)`,
      [
        ledgerEventId,
        row.user_id,
        charge.currency === 'USD' ? 'verified' : 'pending',
        charge.amountMinor,
        charge.currency,
        charge.currency === 'USD' ? charge.amountMinor : null,
        new Date(charge.paidAt),
        charge.currency === 'USD' ? new Date() : null,
        txRef,
        evidenceReference,
        evidenceSha256,
        idempotencyKey,
        JSON.stringify({
          paymentIntentId: intent.id,
          providerTransactionId: charge.transactionId,
          provider: 'flutterwave',
        }),
      ],
    );
    const updated = await client.query(
      `UPDATE jerry_flutterwave_payment_intents
          SET status='settled',settled_at=now(),updated_at=now()
        WHERE id=$1 AND status IN ('created','pending')`,
      [intent.id],
    );
    if (updated.rowCount !== 1) throw new Error('Payment intent state changed during settlement.');
    return { settlementId, intentId: intent.id, ledgerEventId, duplicate: false };
  });
}
