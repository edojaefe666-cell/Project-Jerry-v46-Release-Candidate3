import { randomUUID } from 'node:crypto';
import { pool } from './index.ts';
import { getOrCreateUser } from './users.ts';

export interface CreateFlutterwaveOrderInput {
  ownerUid: string;
  ownerEmail: string;
  idempotencyKey: string;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  customerEmail: string;
}

export interface StoredFlutterwaveOrder {
  id: string;
  userId: number;
  idempotencyKey: string;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  status: string;
  providerPaymentRef: string | null;
  checkoutReference: string | null;
}

/**
 * Persist the canonical owner-scoped order before any provider network call.
 * Replays return the existing order only when the immutable payment intent
 * matches; reusing a key for a different payment is rejected.
 */
export async function createOrGetFlutterwavePaymentOrder(
  input: CreateFlutterwaveOrderInput,
): Promise<StoredFlutterwaveOrder> {
  if (!input.ownerUid.trim() || !input.ownerEmail.includes('@')) throw new Error('Authenticated owner identity is required.');
  const providerAccountRef = process.env.FLUTTERWAVE_ACCOUNT_REF?.trim();
  if (!providerAccountRef) throw new Error('Flutterwave merchant account reference must be explicitly configured before checkout orders can be created.');
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 256) throw new Error('A valid idempotency key is required.');
  if (!/^[1-9][0-9]*$/.test(input.amountMinorUnits) || !Number.isSafeInteger(Number(input.amountMinorUnits))) throw new Error('Amount must be a positive safe integer in minor units.');
  if (input.currency !== 'USD' && input.currency !== 'NGN') throw new Error('Only USD or NGN is supported.');
  if (!input.customerEmail.includes('@') || input.customerEmail.length > 256) throw new Error('A valid customer email is required.');
  const user = await getOrCreateUser(input.ownerUid, input.ownerEmail);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const id = randomUUID();
    const inserted = await client.query<StoredFlutterwaveOrder>(
      `INSERT INTO payment_orders
        (id, user_id, idempotency_key, deliverable_reference, provider,
         provider_account_ref, amount_minor_units, currency, metadata_json, status)
       VALUES ($1, $2, $3, 'jerry-customer-payment', 'flutterwave',
         $4, $5::bigint, $6, $7::jsonb, 'created')
       ON CONFLICT (user_id, idempotency_key) DO NOTHING
       RETURNING id, user_id AS "userId", idempotency_key AS "idempotencyKey",
         amount_minor_units::text AS "amountMinorUnits", currency, status,
         provider_payment_ref AS "providerPaymentRef", checkout_reference AS "checkoutReference"`,
      [
        id,
        user.id,
        input.idempotencyKey,
        providerAccountRef,
        input.amountMinorUnits,
        input.currency,
        JSON.stringify({ customerEmail: input.customerEmail }),
      ],
    );

    let order = inserted.rows[0];
    if (!order) {
      const existing = await client.query<StoredFlutterwaveOrder & { metadata: { customerEmail?: string }; provider: string; providerAccountRef: string | null }>(
        `SELECT id, user_id AS "userId", idempotency_key AS "idempotencyKey",
           amount_minor_units::text AS "amountMinorUnits", currency, status,
           provider, provider_account_ref AS "providerAccountRef",
           provider_payment_ref AS "providerPaymentRef", checkout_reference AS "checkoutReference",
           metadata_json AS metadata
         FROM payment_orders
         WHERE user_id = $1 AND idempotency_key = $2
         FOR UPDATE`,
        [user.id, input.idempotencyKey],
      );
      const row = existing.rows[0];
      if (!row) throw new Error('Idempotent payment order could not be recovered.');
      const expectedAccountRef = providerAccountRef;
      if (row.provider !== 'flutterwave' || row.providerAccountRef !== expectedAccountRef) {
        throw new Error('Idempotency key is already bound to a different payment provider or provider account.');
      }
      if (
        row.amountMinorUnits !== input.amountMinorUnits ||
        row.currency !== input.currency ||
        row.metadata?.customerEmail !== input.customerEmail
      ) {
        throw new Error('Idempotency key was already used for a different payment intent.');
      }
      order = row;
    }

    await client.query('COMMIT');
    return order;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Store a provider checkout result only while the canonical order is pending. */
export async function attachFlutterwaveCheckout(
  input: { ownerUid: string; orderId: string; providerPaymentRef: string; checkoutReference: string },
): Promise<void> {
  const user = await pool.query<{ id: number }>('SELECT id FROM users WHERE uid = $1', [input.ownerUid]);
  if (!user.rows[0]) throw new Error('Payment order owner was not found.');
  const result = await pool.query(
    `UPDATE payment_orders
       SET status = 'checkout_pending', provider_payment_ref = $3,
           checkout_reference = $4, updated_at = now()
     WHERE id = $1 AND user_id = $2 AND provider = 'flutterwave'
       AND status IN ('created', 'checkout_pending')
       AND (provider_payment_ref IS NULL OR provider_payment_ref = $3)
       AND (checkout_reference IS NULL OR checkout_reference = $4)`,
    [input.orderId, user.rows[0].id, input.providerPaymentRef, input.checkoutReference],
  );
  if (result.rowCount !== 1) throw new Error('Flutterwave checkout could not be attached to this owner payment order.');
}
