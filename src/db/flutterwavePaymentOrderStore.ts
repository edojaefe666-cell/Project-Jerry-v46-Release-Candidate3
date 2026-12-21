import { createHmac, randomUUID } from 'node:crypto';
import { pool } from './index.ts';
import { getOrCreateUser } from './users.ts';

export interface CreateFlutterwaveOrderInput {
  ownerUid: string;
  ownerEmail: string;
  idempotencyKey: string;
  offerId: string;
  acceptedTermsVersion: string;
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
  const environment = process.env.FLUTTERWAVE_MODE;
  if (environment !== 'test' && environment !== 'live') throw new Error('Flutterwave environment must be explicitly configured as test or live.');
  const providerAccountRef = process.env.FLUTTERWAVE_ACCOUNT_REF?.trim();
  if (!providerAccountRef) throw new Error('Flutterwave merchant account reference must be explicitly configured before checkout orders can be created.');
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 256) throw new Error('A valid idempotency key is required.');
  if (!/^[0-9a-f-]{36}$/i.test(input.offerId)) throw new Error('A valid Global Sales offer ID is required.');
  if (!input.acceptedTermsVersion.trim() || input.acceptedTermsVersion.length > 80) throw new Error('Accepted offer terms version is required.');
  if (!/^[1-9][0-9]*$/.test(input.amountMinorUnits) || !Number.isSafeInteger(Number(input.amountMinorUnits))) throw new Error('Amount must be a positive safe integer in minor units.');
  if (input.currency !== 'USD' && input.currency !== 'NGN') throw new Error('Only USD or NGN is supported.');
  if (!input.customerEmail.includes('@') || input.customerEmail.length > 256) throw new Error('A valid customer email is required.');
  const customerEmailHmacSecret = process.env.JERRY_GSC_CUSTOMER_EMAIL_HMAC_SECRET?.trim() ?? '';
  if (Buffer.byteLength(customerEmailHmacSecret, 'utf8') < 32) {
    throw new Error('Secure customer email identity matching is not configured.');
  }
  const customerEmailHmac = createHmac('sha256', customerEmailHmacSecret)
    .update(input.customerEmail.trim().toLowerCase(), 'utf8').digest('hex');
  const user = await getOrCreateUser(input.ownerUid, input.ownerEmail);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const id = randomUUID();
    const inserted = await client.query<StoredFlutterwaveOrder>(
      `INSERT INTO payment_orders
        (id, user_id, idempotency_key, deliverable_reference, provider,
         provider_account_ref, amount_minor_units, currency, metadata_json, environment, status)
       VALUES ($1, $2, $3, $4, 'flutterwave',
         $5, $6::bigint, $7, $8::jsonb, $9, 'created')
       ON CONFLICT (user_id, idempotency_key) DO NOTHING
       RETURNING id, user_id AS "userId", idempotency_key AS "idempotencyKey",
         amount_minor_units::text AS "amountMinorUnits", currency, status,
         provider_payment_ref AS "providerPaymentRef", checkout_reference AS "checkoutReference"`,
      [
        id,
        user.id,
        input.idempotencyKey,
        'gsc-offer:' + input.offerId,
        providerAccountRef,
        input.amountMinorUnits,
        input.currency,
        JSON.stringify({ customerEmailHmac, offerId: input.offerId, acceptedTermsVersion: input.acceptedTermsVersion }),
        environment,
      ],
    );

    let order = inserted.rows[0];
    if (!order) {
      const existing = await client.query<StoredFlutterwaveOrder & { metadata: { customerEmailHmac?: string; offerId?: string; acceptedTermsVersion?: string }; provider: string; providerAccountRef: string | null; deliverableReference: string; environment: string }>(
        `SELECT id, user_id AS "userId", idempotency_key AS "idempotencyKey",
           amount_minor_units::text AS "amountMinorUnits", currency, status,
           provider, provider_account_ref AS "providerAccountRef",
           deliverable_reference AS "deliverableReference",
           provider_payment_ref AS "providerPaymentRef", checkout_reference AS "checkoutReference",
           metadata_json AS metadata, environment
         FROM payment_orders
         WHERE user_id = $1 AND idempotency_key = $2
         FOR UPDATE`,
        [user.id, input.idempotencyKey],
      );
      const row = existing.rows[0];
      if (!row) throw new Error('Idempotent payment order could not be recovered.');
      const expectedAccountRef = providerAccountRef;
      if (row.provider !== 'flutterwave' || row.providerAccountRef !== expectedAccountRef || row.environment !== environment) {
        throw new Error('Idempotency key is already bound to a different payment provider or provider account.');
      }
      if (
        row.amountMinorUnits !== input.amountMinorUnits ||
        row.currency !== input.currency ||
        row.metadata?.customerEmailHmac !== customerEmailHmac ||
        row.metadata?.offerId !== input.offerId ||
        row.metadata?.acceptedTermsVersion !== input.acceptedTermsVersion ||
        row.deliverableReference !== 'gsc-offer:' + input.offerId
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
       AND status = 'checkout_initializing'
       AND (provider_payment_ref IS NULL OR provider_payment_ref = $3)
       AND (checkout_reference IS NULL OR checkout_reference = $4)`,
    [input.orderId, user.rows[0].id, input.providerPaymentRef, input.checkoutReference],
  );
  if (result.rowCount !== 1) throw new Error('Flutterwave checkout could not be attached to this owner payment order.');
}

/**
 * Atomically claim the one permitted provider initialization attempt.
 * A prior initializing/review state is deliberately not retried automatically:
 * the provider may have created a session before a timeout or process crash.
 */
export async function claimFlutterwaveCheckoutInitialization(input: {
  ownerUid: string;
  orderId: string;
}): Promise<{ kind: 'initialize' | 'existing'; order: StoredFlutterwaveOrder }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query<StoredFlutterwaveOrder>(
      `SELECT p.id, p.user_id AS "userId", p.idempotency_key AS "idempotencyKey",
         p.amount_minor_units::text AS "amountMinorUnits", p.currency, p.status,
         p.provider_payment_ref AS "providerPaymentRef",
         p.checkout_reference AS "checkoutReference"
       FROM payment_orders p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = $1 AND u.uid = $2 AND p.provider = 'flutterwave'
       FOR UPDATE OF p`,
      [input.orderId, input.ownerUid],
    );
    const order = result.rows[0];
    if (!order) throw new Error('Payment order was not found for this owner.');
    if (order.status === 'checkout_pending' && order.checkoutReference && order.providerPaymentRef) {
      await client.query('COMMIT');
      return { kind: 'existing', order };
    }
    if (order.status !== 'created') {
      throw new Error('Checkout initialization is already in progress or requires provider reconciliation; automatic retry is blocked.');
    }
    const updated = await client.query(
      `UPDATE payment_orders SET status = 'checkout_initializing', updated_at = now()
       WHERE id = $1 AND status = 'created'`,
      [input.orderId],
    );
    if (updated.rowCount !== 1) throw new Error('Checkout initialization could not be claimed.');
    await client.query('COMMIT');
    return { kind: 'initialize', order: { ...order, status: 'checkout_initializing' } };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Mark ambiguous provider outcomes for manual/provider-side reconciliation. */
export async function markFlutterwaveCheckoutNeedsReview(input: {
  ownerUid: string;
  orderId: string;
}): Promise<void> {
  const result = await pool.query(
    `UPDATE payment_orders p SET status = 'checkout_review', updated_at = now()
     FROM users u
     WHERE p.user_id = u.id AND u.uid = $1 AND p.id = $2
       AND p.provider = 'flutterwave' AND p.status = 'checkout_initializing'`,
    [input.ownerUid, input.orderId],
  );
  if (result.rowCount !== 1) throw new Error('Checkout recovery state could not be recorded.');
}
