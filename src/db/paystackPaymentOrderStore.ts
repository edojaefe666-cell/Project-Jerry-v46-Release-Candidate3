import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';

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
