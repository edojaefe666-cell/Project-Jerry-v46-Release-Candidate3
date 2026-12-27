import { createHash, createHmac, randomUUID } from 'node:crypto';
import { validateGscOrderTransition, type GscOrderStatus } from '../lib/gscCommerceOrderPolicy.ts';
import type { GscPostgresPool } from '../db/gscCompetitorObservationRepository.ts';

type QueryResult<Row> = { rows: Row[] };
type PgClient = {
  query<Row = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
  release(): void;
};

export interface GscCustomerInput {
  displayName: string;
  email: string;
  countryCode: string;
  consentReference: string;
}

export interface GscCustomerRecord {
  id: string;
  displayName: string;
  countryCode: string;
  createdAt: string;
}

export interface GscOrderInput {
  customerId: string;
  offerId: string;
  idempotencyKey: string;
}

export interface GscOrderRecord {
  id: string;
  status: GscOrderStatus;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  termsVersion: string;
  createdAt: string;
}

function boundedText(value: unknown, min: number, max: number, field: string): string {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new Error(`${field} is invalid.`);
  }
  return value.trim();
}

function validateOwner(ownerUid: string): string {
  return boundedText(ownerUid, 1, 256, 'Authenticated owner UID');
}

/** Owner-bound transactional persistence. Request bodies can never choose the owner UID. */
export class PostgresGscCommerceOrderRepository {
  private readonly ownerUid: string;

  constructor(
    private readonly pool: GscPostgresPool,
    ownerUid: string,
    private readonly customerEmailHmacSecret: string
  ) {
    if (!pool || typeof pool.connect !== 'function') throw new Error('A PostgreSQL pool is required.');
    this.ownerUid = validateOwner(ownerUid);
    if (typeof customerEmailHmacSecret !== 'string' || Buffer.byteLength(customerEmailHmacSecret, 'utf8') < 32) {
      throw new Error('A customer email HMAC secret of at least 32 bytes is required.');
    }
  }

  async createCustomer(input: GscCustomerInput): Promise<GscCustomerRecord> {
    const displayName = boundedText(input?.displayName, 1, 160, 'Customer display name');
    const email = boundedText(input?.email, 3, 254, 'Customer email').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Customer email is invalid.');
    const countryCode = typeof input?.countryCode === 'string' ? input.countryCode.trim() : '';
    if (!/^[A-Z]{2}$/.test(countryCode)) {
      throw new Error('Country code must be ISO alpha-2 uppercase.');
    }
    const consentReference = boundedText(input?.consentReference, 1, 256, 'Consent reference');
    const digest = createHmac('sha256', this.customerEmailHmacSecret).update(email, 'utf8').digest('hex');
    const customerId = randomUUID();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<GscCustomerRecord>(
        `INSERT INTO jerry_gsc_customers
          (owner_uid, customer_id, display_name, contact_email_hmac_sha256, country_code, consent_reference)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING customer_id AS id, display_name AS "displayName",
                   country_code AS "countryCode", created_at AS "createdAt"`,
        [this.ownerUid, customerId, displayName, digest, countryCode, consentReference]
      );
      await client.query(
        `INSERT INTO jerry_gsc_customer_events
          (event_id, owner_uid, customer_id, event_type, actor_uid, details)
         VALUES ($1,$2,$3,'created',$2,$4::jsonb)`,
        [randomUUID(), this.ownerUid, customerId, JSON.stringify({ countryCode, emailHmac: digest })]
      );
      await client.query('COMMIT');
      return result.rows[0];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async createDraftOrder(input: GscOrderInput): Promise<GscOrderRecord> {
    const customerId = boundedText(input?.customerId, 1, 80, 'Customer ID');
    const offerId = boundedText(input?.offerId, 1, 80, 'Offer ID');
    const idempotencyKey = boundedText(input?.idempotencyKey, 8, 128, 'Idempotency key');
    const requestSha256 = createHash('sha256').update(JSON.stringify({ customerId, offerId }), 'utf8').digest('hex');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [this.ownerUid + ':' + idempotencyKey]);
      const prior = await client.query<GscOrderRecord>(
        `SELECT o.order_id AS id, o.status, o.amount_minor_units::text AS "amountMinorUnits",
                o.currency, o.terms_version AS "termsVersion", o.created_at AS "createdAt",
                i.request_sha256 AS "requestSha256"
           FROM jerry_gsc_order_idempotency i
           JOIN jerry_gsc_commerce_orders o
             ON o.owner_uid=i.owner_uid AND o.order_id=i.order_id
          WHERE i.owner_uid=$1 AND i.idempotency_key=$2 FOR UPDATE`,
        [this.ownerUid, idempotencyKey]
      );
      if (prior.rows[0]) {
        if ((prior.rows[0] as GscOrderRecord & { requestSha256?: string }).requestSha256 !== requestSha256) {
          throw new Error('Idempotency key was already used for a different order request.');
        }
        await client.query('COMMIT');
        return prior.rows[0];
      }
      const offer = await client.query<{
        amountMinorUnits: string; currency: 'USD' | 'NGN'; termsVersion: string;
      }>(
        `SELECT amount_minor_units::text AS "amountMinorUnits", currency,
                terms_version AS "termsVersion"
           FROM jerry_gsc_commerce_offers
          WHERE owner_uid=$1 AND offer_id=$2 AND status='approved' FOR SHARE`,
        [this.ownerUid, offerId]
      );
      if (!offer.rows[0]) throw new Error('An owner-approved offer is required before creating an order.');
      const customer = await client.query(
        'SELECT 1 FROM jerry_gsc_customers WHERE owner_uid=$1 AND customer_id=$2',
        [this.ownerUid, customerId]
      );
      if (!customer.rows.length) throw new Error('Customer was not found in this owner account.');
      const orderId = randomUUID();
      const created = await client.query<GscOrderRecord>(
        `INSERT INTO jerry_gsc_commerce_orders
          (owner_uid, order_id, customer_id, offer_id, status, amount_minor_units, currency, terms_version)
         VALUES ($1,$2,$3,$4,'proposal_draft',$5::bigint,$6,$7)
         RETURNING order_id AS id, status, amount_minor_units::text AS "amountMinorUnits",
                   currency, terms_version AS "termsVersion", created_at AS "createdAt"`,
        [this.ownerUid, orderId, customerId, offerId, offer.rows[0].amountMinorUnits,
         offer.rows[0].currency, offer.rows[0].termsVersion]
      );
      await client.query(
        'INSERT INTO jerry_gsc_order_idempotency (owner_uid,idempotency_key,request_sha256,order_id) VALUES ($1,$2,$3,$4)',
        [this.ownerUid, idempotencyKey, requestSha256, orderId]
      );
      await client.query(
        `INSERT INTO jerry_gsc_commerce_order_events
          (event_id,owner_uid,order_id,event_type,actor_uid,details)
         VALUES ($1,$2,$3,'created',$2,$4::jsonb)`,
        [randomUUID(), this.ownerUid, orderId, JSON.stringify({ customerId, offerId })]
      );
      await client.query('COMMIT');
      return created.rows[0];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }


  async approveProposal(orderIdInput: string, actorUid: string): Promise<{ id: string; status: 'proposal_approved'; ownerApprovalRef: string }> {
    const orderId = boundedText(orderIdInput, 1, 80, 'Order ID');
    const ownerApprovalRef = randomUUID();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{ status: GscOrderStatus }>(
        'SELECT status FROM jerry_gsc_commerce_orders WHERE owner_uid=$1 AND order_id=$2 FOR UPDATE',
        [this.ownerUid, orderId]
      );
      if (!current.rows[0]) throw new Error('Order was not found in this owner account.');
      validateGscOrderTransition(current.rows[0].status, 'proposal_approved', {
        ownerUid: this.ownerUid, actorUid, ownerApprovalRef
      });
      const updated = await client.query<{ id: string; status: 'proposal_approved'; ownerApprovalRef: string }>(
        `UPDATE jerry_gsc_commerce_orders
            SET status='proposal_approved', owner_approval_ref=$3, updated_at=now()
          WHERE owner_uid=$1 AND order_id=$2
          RETURNING order_id AS id, status, owner_approval_ref AS "ownerApprovalRef"`,
        [this.ownerUid, orderId, ownerApprovalRef]
      );
      if (!updated.rows[0]) throw new Error('Order approval could not be persisted.');
      await client.query(
        `INSERT INTO jerry_gsc_commerce_order_events
          (event_id,owner_uid,order_id,event_type,actor_uid,approval_reference,details)
         VALUES ($1,$2,$3,'proposal_approved',$4,$5,$6::jsonb)`,
        [randomUUID(), this.ownerUid, orderId, actorUid, ownerApprovalRef,
          JSON.stringify({ previousStatus: current.rows[0].status, newStatus: 'proposal_approved' })]
      );
      await client.query('COMMIT');
      return updated.rows[0];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Link an approved GSC proposal to the one canonical provider payment order. */
  async linkPaymentOrder(orderIdInput: string, paymentOrderIdInput: string, actorUid: string): Promise<{
    id: string; status: 'awaiting_payment'; paymentReference: string;
  }> {
    const orderId = boundedText(orderIdInput, 1, 80, 'Commerce order ID');
    const paymentOrderId = boundedText(paymentOrderIdInput, 1, 80, 'Canonical payment order ID');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{
        status: GscOrderStatus; owner_approval_ref: string | null; payment_reference: string | null;
        offer_id: string; amount_minor_units: string; currency: 'USD' | 'NGN'; terms_version: string;
      }>(
        `SELECT status,owner_approval_ref,payment_reference,offer_id,
                amount_minor_units::text,currency,terms_version
           FROM jerry_gsc_commerce_orders
          WHERE owner_uid=$1 AND order_id=$2 FOR UPDATE`,
        [this.ownerUid, orderId]
      );
      const row = current.rows[0];
      if (!row) throw new Error('Commerce order was not found in this owner account.');
      if (row.status === 'awaiting_payment' && row.payment_reference === paymentOrderId) {
        await client.query('COMMIT');
        return { id: orderId, status: 'awaiting_payment', paymentReference: paymentOrderId };
      }
      if (row.status !== 'proposal_approved' || !row.owner_approval_ref) {
        throw new Error('Only an owner-approved proposal can be linked to a payment order.');
      }
      const payment = await client.query(
        `SELECT p.id
           FROM payment_orders p JOIN users u ON u.id=p.user_id
          WHERE u.uid=$1 AND p.id=$2 AND p.provider='flutterwave'
            AND p.amount_minor_units::text=$3 AND p.currency=$4
            AND p.deliverable_reference=$5
            AND p.metadata_json->>'offerId'=$6
            AND p.metadata_json->>'acceptedTermsVersion'=$7
            AND p.environment IN ('test','live')`,
        [this.ownerUid, paymentOrderId, row.amount_minor_units, row.currency,
         'gsc-offer:' + row.offer_id, row.offer_id, row.terms_version]
      );
      if (!payment.rows[0]) {
        throw new Error('Canonical payment order does not match the approved commerce offer, amount, currency and terms.');
      }
      validateGscOrderTransition(row.status, 'awaiting_payment', {
        ownerUid: this.ownerUid, actorUid, ownerApprovalRef: row.owner_approval_ref
      });
      const updated = await client.query<{ id: string; status: 'awaiting_payment'; paymentReference: string }>(
        `UPDATE jerry_gsc_commerce_orders
            SET status='awaiting_payment',payment_reference=$3,updated_at=now()
          WHERE owner_uid=$1 AND order_id=$2 AND status='proposal_approved'
          RETURNING order_id AS id,status,payment_reference AS "paymentReference"`,
        [this.ownerUid, orderId, paymentOrderId]
      );
      if (!updated.rows[0]) throw new Error('Commerce order could not be linked to the canonical payment order.');
      await client.query(
        `INSERT INTO jerry_gsc_commerce_order_events
          (event_id,owner_uid,order_id,event_type,actor_uid,approval_reference,details)
         VALUES ($1,$2,$3,'payment_linked',$4,$5,$6::jsonb)`,
        [randomUUID(), this.ownerUid, orderId, actorUid, row.owner_approval_ref,
         JSON.stringify({ paymentOrderId, amountMinorUnits: row.amount_minor_units, currency: row.currency })]
      );
      await client.query('COMMIT');
      return updated.rows[0];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async cancelDraftOrder(orderIdInput: string, actorUid: string, reasonInput: string): Promise<{ id: string; status: 'cancelled' }> {
    const orderId = boundedText(orderIdInput, 1, 80, 'Order ID');
    const reason = boundedText(reasonInput, 3, 240, 'Cancellation reason');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{ status: GscOrderStatus }>(
        'SELECT status FROM jerry_gsc_commerce_orders WHERE owner_uid=$1 AND order_id=$2 FOR UPDATE',
        [this.ownerUid, orderId]
      );
      if (!current.rows[0]) throw new Error('Order was not found in this owner account.');
      validateGscOrderTransition(current.rows[0].status, 'cancelled', {
        ownerUid: this.ownerUid, actorUid
      });
      const updated = await client.query<{ id: string; status: 'cancelled' }>(
        `UPDATE jerry_gsc_commerce_orders SET status='cancelled',updated_at=now()
          WHERE owner_uid=$1 AND order_id=$2
          RETURNING order_id AS id,status`,
        [this.ownerUid, orderId]
      );
      await client.query(
        `INSERT INTO jerry_gsc_commerce_order_events
          (event_id,owner_uid,order_id,event_type,actor_uid,details)
         VALUES ($1,$2,$3,'cancelled',$4,$5::jsonb)`,
        [randomUUID(), this.ownerUid, orderId, actorUid,
          JSON.stringify({ previousStatus: current.rows[0].status, reason })]
      );
      await client.query('COMMIT');
      return updated.rows[0];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }


  async startFulfillment(orderIdInput: string, actorUid: string): Promise<{ id: string; status: 'in_fulfillment' }> {
    return this.transitionWithEvidence(orderIdInput, actorUid, 'in_fulfillment', {}, 'fulfillment_started');
  }

  async markDelivered(orderIdInput: string, actorUid: string, deliveryReferenceInput: string): Promise<{ id: string; status: 'delivered' }> {
    const deliveryReference = boundedText(deliveryReferenceInput, 8, 256, 'Deliverable reference');
    return this.transitionWithEvidence(orderIdInput, actorUid, 'delivered', { deliveryReference }, 'delivered');
  }

  /**
   * Persist a customer-bound immutable artifact record and the delivered state
   * in one transaction. This does not enable customer acceptance.
   */
  async markDeliveredWithArtifact(
    orderIdInput: string,
    actorUidInput: string,
    artifactIdInput: string,
    artifactVersionInput: number,
    artifactSha256Input: string
  ): Promise<{ id: string; status: 'delivered'; deliveryId: string; deliveredAt: string }> {
    const orderId = boundedText(orderIdInput, 1, 80, 'Order ID');
    const actorUid = validateOwner(actorUidInput);
    if (actorUid !== this.ownerUid) throw new Error('Only the authenticated configured owner may change an order.');
    const artifactId = boundedText(artifactIdInput, 1, 200, 'Artifact ID');
    if (!Number.isSafeInteger(artifactVersionInput) || artifactVersionInput < 1) {
      throw new Error('Artifact version is invalid.');
    }
    const artifactSha256 = typeof artifactSha256Input === 'string' ? artifactSha256Input.trim().toLowerCase() : '';
    if (!/^[a-f0-9]{64}$/.test(artifactSha256)) throw new Error('Artifact SHA-256 digest is invalid.');

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{ status: GscOrderStatus; customer_id: string }>(
        `SELECT status, customer_id FROM jerry_gsc_commerce_orders
          WHERE owner_uid=$1 AND order_id=$2 FOR UPDATE`,
        [this.ownerUid, orderId]
      );
      const row = current.rows[0];
      if (!row) throw new Error('Order was not found in this owner account.');
      validateGscOrderTransition(row.status, 'delivered', {
        ownerUid: this.ownerUid, actorUid, deliveryReference: artifactId
      });

      const deliveryId = randomUUID();
      const deliveryEventId = randomUUID();
      const updated = await client.query<{ id: string; status: 'delivered' }>(
        `UPDATE jerry_gsc_commerce_orders SET status='delivered',updated_at=now()
          WHERE owner_uid=$1 AND order_id=$2 AND status='in_fulfillment'
          RETURNING order_id AS id,status`,
        [this.ownerUid, orderId]
      );
      if (!updated.rows[0]) throw new Error('Order delivery state could not be persisted.');
      await client.query(
        `INSERT INTO jerry_gsc_commerce_order_events
          (event_id,owner_uid,order_id,event_type,actor_uid,details)
         VALUES ($1,$2,$3,'delivered',$4,$5::jsonb)`,
        [deliveryEventId, this.ownerUid, orderId, actorUid,
          JSON.stringify({ deliveryId, artifactId, artifactVersion: artifactVersionInput, artifactSha256 })]
      );
      const artifact = await client.query<{ deliveredAt: string }>(
        `INSERT INTO jerry_gsc_order_delivery_artifacts
          (delivery_id,owner_uid,order_id,customer_id,artifact_id,artifact_version,
           artifact_sha256,delivery_event_id,delivered_by_uid)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING delivered_at AS "deliveredAt"`,
        [deliveryId, this.ownerUid, orderId, row.customer_id, artifactId,
          artifactVersionInput, artifactSha256, deliveryEventId, actorUid]
      );
      if (!artifact.rows[0]) throw new Error('Immutable delivery artifact evidence could not be persisted.');
      await client.query('COMMIT');
      return { id: updated.rows[0].id, status: 'delivered', deliveryId, deliveredAt: artifact.rows[0].deliveredAt };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async acceptDelivery(_orderIdInput: string, _actorUid: string, _acceptanceReferenceInput: string): Promise<{ id: string; status: 'accepted' }> {
    // Fail closed: a reference supplied by the owner is not proof of customer acceptance.
    // Re-enable only with a verified customer identity, authenticated action and immutable artifact binding.
    throw new Error('Customer-authenticated delivery acceptance is not available; the order remains delivered.');
  }

  private transitionWithEvidence(
    orderIdInput: string,
    actorUid: string,
    next: 'in_fulfillment',
    evidence: {},
    eventType: 'fulfillment_started'
  ): Promise<{ id: string; status: 'in_fulfillment' }>;
  private transitionWithEvidence(
    orderIdInput: string,
    actorUid: string,
    next: 'delivered',
    evidence: { deliveryReference: string },
    eventType: 'delivered'
  ): Promise<{ id: string; status: 'delivered' }>;
  private transitionWithEvidence(
    orderIdInput: string,
    actorUid: string,
    next: 'accepted',
    evidence: { customerAcceptanceReference: string },
    eventType: 'accepted'
  ): Promise<{ id: string; status: 'accepted' }>;
  private async transitionWithEvidence(
    orderIdInput: string,
    actorUid: string,
    next: 'in_fulfillment' | 'delivered' | 'accepted',
    evidence: { deliveryReference?: string; customerAcceptanceReference?: string },
    eventType: 'fulfillment_started' | 'delivered' | 'accepted'
  ): Promise<{ id: string; status: 'in_fulfillment' | 'delivered' | 'accepted' }> {
    const orderId = boundedText(orderIdInput, 1, 80, 'Order ID');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{ status: GscOrderStatus }>(
        'SELECT status FROM jerry_gsc_commerce_orders WHERE owner_uid=$1 AND order_id=$2 FOR UPDATE',
        [this.ownerUid, orderId]
      );
      if (!current.rows[0]) throw new Error('Order was not found in this owner account.');
      validateGscOrderTransition(current.rows[0].status, next, {
        ownerUid: this.ownerUid,
        actorUid,
        deliveryReference: evidence.deliveryReference,
        customerAcceptanceReference: evidence.customerAcceptanceReference
      });
      const updated = await client.query<{ id: string; status: 'in_fulfillment' | 'delivered' | 'accepted' }>(
        `UPDATE jerry_gsc_commerce_orders SET status=$3,updated_at=now()
          WHERE owner_uid=$1 AND order_id=$2 RETURNING order_id AS id,status`,
        [this.ownerUid, orderId, next]
      );
      if (!updated.rows[0]) throw new Error('Order lifecycle update could not be persisted.');
      await client.query(
        `INSERT INTO jerry_gsc_commerce_order_events
          (event_id,owner_uid,order_id,event_type,actor_uid,details)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
        [randomUUID(), this.ownerUid, orderId, eventType, actorUid, JSON.stringify({
          previousStatus: current.rows[0].status, newStatus: next, ...evidence
        })]
      );
      await client.query('COMMIT');
      return updated.rows[0];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listCustomers(limit = 100): Promise<GscCustomerRecord[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('Limit must be between 1 and 200.');
    const result = await this.pool.query<GscCustomerRecord>(
      `SELECT customer_id AS id, display_name AS "displayName",
              country_code AS "countryCode", created_at AS "createdAt"
         FROM jerry_gsc_customers WHERE owner_uid=$1
        ORDER BY created_at DESC, customer_id LIMIT $2`,
      [this.ownerUid, limit]
    );
    return result.rows;
  }

  /** Customer reads are scoped to the owner and customer resolved from the authenticated identity binding. */
  async listCustomerOrders(customerIdInput: string, limit = 100): Promise<GscOrderRecord[]> {
    const customerId = boundedText(customerIdInput, 1, 80, 'Bound customer ID');
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('Limit must be between 1 and 200.');
    const result = await this.pool.query<GscOrderRecord>(
      `SELECT order_id AS id, status, amount_minor_units::text AS "amountMinorUnits",
              currency, terms_version AS "termsVersion", created_at AS "createdAt"
         FROM jerry_gsc_commerce_orders
        WHERE owner_uid=$1 AND customer_id=$2
        ORDER BY created_at DESC, order_id LIMIT $3`,
      [this.ownerUid, customerId, limit]
    );
    return result.rows;
  }

  /** Returns null for orders outside this authenticated customer's owner-scoped account. */
  async getCustomerOrder(customerIdInput: string, orderIdInput: string): Promise<GscOrderRecord | null> {
    const customerId = boundedText(customerIdInput, 1, 80, 'Bound customer ID');
    const orderId = boundedText(orderIdInput, 1, 80, 'Order ID');
    const result = await this.pool.query<GscOrderRecord>(
      `SELECT order_id AS id, status, amount_minor_units::text AS "amountMinorUnits",
              currency, terms_version AS "termsVersion", created_at AS "createdAt"
         FROM jerry_gsc_commerce_orders
        WHERE owner_uid=$1 AND customer_id=$2 AND order_id=$3
        LIMIT 1`,
      [this.ownerUid, customerId, orderId]
    );
    return result.rows[0] ?? null;
  }

  async listOrders(limit = 100): Promise<GscOrderRecord[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('Limit must be between 1 and 200.');
    const result = await this.pool.query<GscOrderRecord>(
      `SELECT order_id AS id, status, amount_minor_units::text AS "amountMinorUnits",
              currency, terms_version AS "termsVersion", created_at AS "createdAt"
         FROM jerry_gsc_commerce_orders WHERE owner_uid=$1
        ORDER BY created_at DESC, order_id LIMIT $2`,
      [this.ownerUid, limit]
    );
    return result.rows;
  }
}
