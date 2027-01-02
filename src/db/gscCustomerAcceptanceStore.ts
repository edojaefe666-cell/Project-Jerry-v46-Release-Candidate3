import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { GscPostgresPool } from './gscCompetitorObservationRepository.ts';

function bounded(value: unknown, min: number, max: number, label: string): string {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new Error(label + ' is invalid.');
  }
  return value.trim();
}

export interface IssuedCustomerAcceptance {
  tokenId: string;
  token: string;
  orderId: string;
  deliveryReference: string;
  expiresAt: string;
}

/** Issues a one-time customer capability link; the raw token is never persisted. */
export async function issueGscCustomerAcceptance(input: {
  pool: GscPostgresPool; ownerUid: string; orderId: string; expiresInHours?: number; now?: number;
}): Promise<IssuedCustomerAcceptance> {
  const ownerUid = bounded(input.ownerUid, 1, 256, 'Owner UID');
  const orderId = bounded(input.orderId, 1, 80, 'Order ID');
  const hours = input.expiresInHours ?? 168;
  const now = input.now ?? Date.now();
  if (!Number.isInteger(hours) || hours < 1 || hours > 720 || !Number.isSafeInteger(now)) {
    throw new Error('Acceptance link expiry must be between 1 and 720 hours.');
  }
  const token = randomBytes(32).toString('base64url');
  const tokenId = randomUUID();
  const digest = createHash('sha256').update(token, 'utf8').digest('hex');
  const expiresAt = new Date(now + hours * 60 * 60 * 1000).toISOString();
  const client = await input.pool.connect();
  try {
    await client.query('BEGIN');
    const order = await client.query<{ status: string; deliveryReference: string }>(
      `SELECT o.status, e.details->>'deliveryReference' AS "deliveryReference"
         FROM jerry_gsc_commerce_orders o
         JOIN LATERAL (
           SELECT details FROM jerry_gsc_commerce_order_events
            WHERE owner_uid=o.owner_uid AND order_id=o.order_id AND event_type='delivered'
            ORDER BY created_at DESC, event_id DESC LIMIT 1
         ) e ON true
        WHERE o.owner_uid=$1 AND o.order_id=$2 FOR UPDATE OF o`,
      [ownerUid, orderId],
    );
    const row = order.rows[0];
    if (!row || row.status !== 'delivered' || typeof row.deliveryReference !== 'string' || row.deliveryReference.length < 8) {
      throw new Error('Only a delivered order with a persisted delivery reference can receive an acceptance link.');
    }
    await client.query(
      `UPDATE jerry_gsc_customer_acceptance_tokens SET revoked_at=now()
        WHERE owner_uid=$1 AND order_id=$2 AND consumed_at IS NULL AND revoked_at IS NULL`,
      [ownerUid, orderId],
    );
    await client.query(
      `INSERT INTO jerry_gsc_customer_acceptance_tokens
        (token_id,owner_uid,order_id,token_sha256,delivery_reference,issued_at,expires_at)
       VALUES ($1,$2,$3,$4,$5,$6::timestamptz,$7::timestamptz)`,
      [tokenId, ownerUid, orderId, digest, row.deliveryReference, new Date(now).toISOString(), expiresAt],
    );
    await client.query('COMMIT');
    return { tokenId, token, orderId, deliveryReference: row.deliveryReference, expiresAt };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Consumes a single-use customer link and atomically records delivery acceptance. */
export async function acceptGscCustomerDelivery(input: {
  pool: GscPostgresPool; token: string; accepted: boolean; note?: string; now?: number;
}): Promise<{ orderId: string; status: 'accepted'; acceptedAt: string }> {
  if (input.accepted !== true) throw new Error('Explicit customer acceptance is required.');
  const token = bounded(input.token, 32, 128, 'Acceptance token');
  const note = input.note === undefined ? '' : bounded(input.note, 0, 500, 'Acceptance note');
  const now = input.now ?? Date.now();
  if (!Number.isSafeInteger(now)) throw new Error('Acceptance timestamp is invalid.');
  const digest = createHash('sha256').update(token, 'utf8').digest('hex');
  const acceptedAt = new Date(now).toISOString();
  const client = await input.pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query<{
      tokenId: string; ownerUid: string; orderId: string; deliveryReference: string;
      expiresAt: string; consumedAt: string | null; revokedAt: string | null; status: string;
    }>(
      `SELECT t.token_id::text AS "tokenId",t.owner_uid AS "ownerUid",t.order_id AS "orderId",
              t.delivery_reference AS "deliveryReference",t.expires_at::text AS "expiresAt",
              t.consumed_at::text AS "consumedAt",t.revoked_at::text AS "revokedAt",o.status
         FROM jerry_gsc_customer_acceptance_tokens t
         JOIN jerry_gsc_commerce_orders o ON o.owner_uid=t.owner_uid AND o.order_id=t.order_id
        WHERE t.token_sha256=$1 FOR UPDATE OF t,o`,
      [digest],
    );
    const row = found.rows[0];
    if (!row || row.consumedAt || row.revokedAt || Date.parse(row.expiresAt) <= now || row.status !== 'delivered') {
      throw new Error('Acceptance link is invalid, expired, revoked, already used, or no longer eligible.');
    }
    const consumed = await client.query(
      `UPDATE jerry_gsc_customer_acceptance_tokens SET consumed_at=$2::timestamptz
        WHERE token_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>$2::timestamptz`,
      [row.tokenId, acceptedAt],
    ) as unknown as { rowCount?: number };
    if (consumed.rowCount !== 1) throw new Error('Acceptance link has already been consumed.');
    const updated = await client.query(
      `UPDATE jerry_gsc_commerce_orders SET status='accepted',updated_at=$3::timestamptz
        WHERE owner_uid=$1 AND order_id=$2 AND status='delivered'`,
      [row.ownerUid, row.orderId, acceptedAt],
    ) as unknown as { rowCount?: number };
    if (updated.rowCount !== 1) throw new Error('Delivered order changed before acceptance could be recorded.');
    await client.query(
      `INSERT INTO jerry_gsc_commerce_order_events
        (event_id,owner_uid,order_id,event_type,actor_uid,details)
       VALUES ($1,$2,$3,'accepted',$4,$5::jsonb)`,
      [randomUUID(), row.ownerUid, row.orderId, 'customer_acceptance:' + row.tokenId,
        JSON.stringify({
          customerAcceptanceReference: 'customer-acceptance:' + row.tokenId,
          deliveryReference: row.deliveryReference, acceptedAt,
          channel: 'single_use_customer_link', customerNote: note || undefined,
        })],
    );
    await client.query('COMMIT');
    return { orderId: row.orderId, status: 'accepted', acceptedAt };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
