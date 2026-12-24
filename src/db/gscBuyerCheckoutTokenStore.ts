import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { GscPostgresPool } from './gscCompetitorObservationRepository.ts';

type QueryResult<Row> = { rows: Row[]; rowCount?: number | null };
type PgClient = {
  query<Row = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
  release(): void;
};

export interface GscBuyerCheckoutIssue {
  token: string;
  tokenDigest: string;
  expiresAt: string;
}

export interface GscBuyerCheckoutClaim {
  kind: 'initialize' | 'existing';
  tokenDigest: string;
  ownerUid: string;
  orderId: string;
  offerId: string;
  title: string;
  termsText: string;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  termsVersion: string;
  customerEmailHmac: string;
  ownerApprovalRef: string;
  verifiedCountry: string;
  paymentOrderId: string | null;
}

const clean = (value: unknown, max: number, field: string): string => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error(`${field} is invalid.`);
  return value.trim();
};

export function digestGscBuyerCheckoutToken(token: string): string {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('Buyer checkout token is invalid.');
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Owner-scoped buyer checkout access. Only a random token digest is persisted.
 * Claiming is atomic; provider ambiguity moves the token to needs_review and
 * blocks duplicate checkout initialization.
 */
export class PostgresGscBuyerCheckoutTokenStore {
  constructor(private readonly pool: GscPostgresPool) {
    if (!pool || typeof pool.connect !== 'function') throw new Error('A PostgreSQL pool is required.');
  }

  async issue(input: { ownerUid: string; orderId: string; actorUid: string; now?: number; lifetimeSeconds?: number }): Promise<GscBuyerCheckoutIssue> {
    const ownerUid = clean(input.ownerUid, 256, 'Owner UID');
    const orderId = clean(input.orderId, 80, 'Commerce order ID');
    const actorUid = clean(input.actorUid, 256, 'Issuing actor UID');
    const now = input.now ?? Date.now();
    const lifetimeSeconds = input.lifetimeSeconds ?? 7 * 24 * 60 * 60;
    if (!Number.isSafeInteger(now) || now < 0 || !Number.isInteger(lifetimeSeconds) || lifetimeSeconds < 300 || lifetimeSeconds > 30 * 24 * 60 * 60) {
      throw new Error('Buyer checkout token expiry is invalid.');
    }
    const token = randomBytes(32).toString('base64url');
    const tokenDigest = createHash('sha256').update(token, 'utf8').digest('hex');
    const expiresAt = new Date(now + lifetimeSeconds * 1000).toISOString();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const order = await client.query<{
        status: string; ownerApprovalRef: string | null; offerStatus: string; offerOwnerApprovalRef: string | null;
        title: string; termsText: string | null;
        amountMinorUnits: string; currency: 'USD' | 'NGN'; termsVersion: string;
        offerAmountMinorUnits: string; offerCurrency: 'USD' | 'NGN'; offerTermsVersion: string;
      }>(
        `SELECT o.status,o.owner_approval_ref AS "ownerApprovalRef",f.status AS "offerStatus",
                f.owner_approval_ref AS "offerOwnerApprovalRef",f.title,f.terms_text AS "termsText",
                o.amount_minor_units::text AS "amountMinorUnits",o.currency,o.terms_version AS "termsVersion",
                f.amount_minor_units::text AS "offerAmountMinorUnits",f.currency AS "offerCurrency",
                f.terms_version AS "offerTermsVersion"
           FROM jerry_gsc_commerce_orders o
           JOIN jerry_gsc_commerce_offers f ON f.owner_uid=o.owner_uid AND f.offer_id=o.offer_id
          WHERE o.owner_uid=$1 AND o.order_id=$2
          FOR UPDATE OF o,f`,
        [ownerUid, orderId],
      );
      const row = order.rows[0];
      if (!row || row.status !== 'proposal_approved' || !row.ownerApprovalRef || row.offerStatus !== 'approved' ||
          !row.offerOwnerApprovalRef || !row.termsText || row.termsText.trim().length < 20 ||
          row.amountMinorUnits !== row.offerAmountMinorUnits ||
          row.currency !== row.offerCurrency || row.termsVersion !== row.offerTermsVersion) {
        throw new Error('Only an owner-approved order for a currently approved offer can receive a buyer checkout link.');
      }
      const prior = await client.query<{ tokenDigest: string; status: string }>(
        `SELECT token_digest AS "tokenDigest",status
           FROM jerry_gsc_buyer_checkout_tokens
          WHERE owner_uid=$1 AND order_id=$2
            AND status IN ('issued','initializing','checkout_ready','needs_review')
          FOR UPDATE`,
        [ownerUid, orderId],
      );
      if (prior.rows.some(item => item.status !== 'issued')) {
        throw new Error('This order already has a checkout in progress, ready or under reconciliation; do not issue another buyer link.');
      }
      for (const item of prior.rows) {
        await client.query(
          `UPDATE jerry_gsc_buyer_checkout_tokens SET status='revoked',updated_at=now()
            WHERE token_digest=$1 AND status='issued'`,
          [item.tokenDigest],
        );
        await client.query(
          `INSERT INTO jerry_gsc_buyer_checkout_token_events
            (event_id,token_digest,owner_uid,order_id,actor_uid,event_type,details)
           VALUES ($1,$2,$3,$4,$5,'revoked','{}'::jsonb)`,
          [randomUUID(), item.tokenDigest, ownerUid, orderId, actorUid],
        );
      }
      await client.query(
        `INSERT INTO jerry_gsc_buyer_checkout_tokens
          (token_digest,owner_uid,order_id,status,expires_at,issued_by_uid)
         VALUES ($1,$2,$3,'issued',$4::timestamptz,$5)`,
        [tokenDigest, ownerUid, orderId, expiresAt, actorUid],
      );
      await client.query(
        `INSERT INTO jerry_gsc_buyer_checkout_token_events
          (event_id,token_digest,owner_uid,order_id,actor_uid,event_type,details)
         VALUES ($1,$2,$3,$4,$5,'issued',$6::jsonb)`,
        [randomUUID(), tokenDigest, ownerUid, orderId, actorUid, JSON.stringify({ expiresAt })],
      );
      await client.query('COMMIT');
      return { token, tokenDigest, expiresAt };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async preview(input: { token: string; expectedOwnerUid: string; now?: number }): Promise<{
    ownerUid: string; orderId: string; offerId: string; title: string; amountMinorUnits: string;
    currency: 'USD' | 'NGN'; termsVersion: string; termsText: string; expiresAt: string;
  }> {
    const tokenDigest = digestGscBuyerCheckoutToken(input.token);
    const expectedOwnerUid = clean(input.expectedOwnerUid, 256, 'Expected owner UID');
    const now = input.now ?? Date.now();
    if (!Number.isSafeInteger(now) || now < 0) throw new Error('Current time is invalid.');
    const result = await this.pool.query<{
      ownerUid: string; orderId: string; tokenStatus: string; expiresAt: string;
      orderStatus: string; offerId: string; amountMinorUnits: string; currency: 'USD' | 'NGN';
      termsVersion: string; ownerApprovalRef: string | null; offerStatus: string;
      offerOwnerApprovalRef: string | null; title: string; termsText: string | null;
      offerAmountMinorUnits: string; offerCurrency: 'USD' | 'NGN'; offerTermsVersion: string;
    }>(
      `SELECT t.owner_uid AS "ownerUid",t.order_id AS "orderId",t.status AS "tokenStatus",
              t.expires_at AS "expiresAt",o.status AS "orderStatus",o.offer_id AS "offerId",
              o.amount_minor_units::text AS "amountMinorUnits",o.currency,o.terms_version AS "termsVersion",
              o.owner_approval_ref AS "ownerApprovalRef",f.status AS "offerStatus",
              f.owner_approval_ref AS "offerOwnerApprovalRef",f.title,f.terms_text AS "termsText",
              f.amount_minor_units::text AS "offerAmountMinorUnits",f.currency AS "offerCurrency",
              f.terms_version AS "offerTermsVersion"
         FROM jerry_gsc_buyer_checkout_tokens t
         JOIN jerry_gsc_commerce_orders o ON o.owner_uid=t.owner_uid AND o.order_id=t.order_id
         JOIN jerry_gsc_commerce_offers f ON f.owner_uid=o.owner_uid AND f.offer_id=o.offer_id
        WHERE t.token_digest=$1 LIMIT 1`,
      [tokenDigest],
    );
    const row = result.rows[0];
    if (!row || row.ownerUid !== expectedOwnerUid || row.tokenStatus !== 'issued' || Date.parse(row.expiresAt) <= now ||
        row.orderStatus !== 'proposal_approved' || !row.ownerApprovalRef || row.offerStatus !== 'approved' ||
        !row.offerOwnerApprovalRef || !row.termsText || row.termsText.trim().length < 20 ||
        row.amountMinorUnits !== row.offerAmountMinorUnits || row.currency !== row.offerCurrency ||
        row.termsVersion !== row.offerTermsVersion) {
      throw new Error('Buyer checkout preview is unavailable because the link or approved offer is invalid, expired or changed.');
    }
    return {
      ownerUid: row.ownerUid, orderId: row.orderId, offerId: row.offerId, title: row.title,
      amountMinorUnits: row.amountMinorUnits, currency: row.currency, termsVersion: row.termsVersion,
      termsText: row.termsText, expiresAt: row.expiresAt,
    };
  }

  async claim(input: { token: string; expectedOwnerUid: string; customerEmailHmac: string; customerEmailSha256: string; acceptedTermsVersion: string; now?: number }): Promise<GscBuyerCheckoutClaim> {
    const tokenDigest = digestGscBuyerCheckoutToken(input.token);
    const expectedOwnerUid = clean(input.expectedOwnerUid, 256, 'Expected owner UID');
    const customerEmailHmac = clean(input.customerEmailHmac, 64, 'Customer email HMAC');
    if (!/^[a-f0-9]{64}$/.test(customerEmailHmac) || !/^[a-f0-9]{64}$/.test(input.customerEmailSha256)) throw new Error('Customer email identity digest is invalid.');
    const acceptedTermsVersion = clean(input.acceptedTermsVersion, 80, 'Accepted terms version');
    const now = input.now ?? Date.now();
    if (!Number.isSafeInteger(now) || now < 0) throw new Error('Current time is invalid.');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<{
        ownerUid: string; orderId: string; tokenStatus: string; expiresAt: string; paymentOrderId: string | null;
        orderStatus: string; offerId: string; amountMinorUnits: string; currency: 'USD' | 'NGN';
        termsVersion: string; ownerApprovalRef: string | null; offerStatus: string; customerEmailHmac: string;
        title: string; termsText: string | null; eligibleCountries: string[]; offerAmountMinorUnits: string; offerCurrency: 'USD' | 'NGN';
        offerTermsVersion: string; offerOwnerApprovalRef: string | null;
      }>(
        `SELECT t.owner_uid AS "ownerUid",t.order_id AS "orderId",t.status AS "tokenStatus",
                t.expires_at AS "expiresAt",t.payment_order_id AS "paymentOrderId",
                o.status AS "orderStatus",o.offer_id AS "offerId",
                o.amount_minor_units::text AS "amountMinorUnits",o.currency,o.terms_version AS "termsVersion",
                o.owner_approval_ref AS "ownerApprovalRef",f.status AS "offerStatus",
                f.eligible_countries AS "eligibleCountries",
                f.amount_minor_units::text AS "offerAmountMinorUnits",f.currency AS "offerCurrency",
                f.terms_version AS "offerTermsVersion",f.owner_approval_ref AS "offerOwnerApprovalRef",
                f.title,f.terms_text AS "termsText",
                c.contact_email_hmac_sha256 AS "customerEmailHmac"
           FROM jerry_gsc_buyer_checkout_tokens t
           JOIN jerry_gsc_commerce_orders o ON o.owner_uid=t.owner_uid AND o.order_id=t.order_id
           JOIN jerry_gsc_commerce_offers f ON f.owner_uid=o.owner_uid AND f.offer_id=o.offer_id
           JOIN jerry_gsc_customers c ON c.owner_uid=o.owner_uid AND c.customer_id=o.customer_id
          WHERE t.token_digest=$1
          FOR UPDATE OF t,o`,
        [tokenDigest],
      );
      const row = result.rows[0];
      if (!row || row.tokenStatus === 'revoked' || Date.parse(row.expiresAt) <= now) {
        throw new Error('Buyer checkout link is invalid, revoked or expired.');
      }
      if (row.ownerUid !== expectedOwnerUid) throw new Error('Buyer checkout token does not belong to the configured owner.');
      if (row.customerEmailHmac !== customerEmailHmac) throw new Error('Customer identity does not match this buyer checkout link.');
      if (!row.ownerApprovalRef || row.offerStatus !== 'approved' || !row.offerOwnerApprovalRef ||
          !row.termsText || row.termsText.trim().length < 20 ||
          row.offerAmountMinorUnits !== row.amountMinorUnits || row.offerCurrency !== row.currency ||
          row.offerTermsVersion !== row.termsVersion) {
        throw new Error('The approved order and current owner-approved offer price, currency and terms must match exactly.');
      }
      if (row.termsVersion !== acceptedTermsVersion) throw new Error('The customer must accept the current offer terms version.');
      if (row.tokenStatus === 'checkout_ready' && row.orderStatus === 'awaiting_payment' && row.paymentOrderId) {
        await client.query('COMMIT');
        return { kind: 'existing', tokenDigest, ownerUid: row.ownerUid, orderId: row.orderId, offerId: row.offerId,
          amountMinorUnits: row.amountMinorUnits, currency: row.currency, termsVersion: row.termsVersion, title: row.title, termsText: row.termsText,
          customerEmailHmac: row.customerEmailHmac, ownerApprovalRef: row.ownerApprovalRef, verifiedCountry: '', paymentOrderId: row.paymentOrderId };
      }
      if (row.orderStatus !== 'proposal_approved' || row.tokenStatus !== 'issued') {
        throw new Error('Buyer checkout initialization is already in progress or requires reconciliation.');
      }
      const countryRows = await client.query<{ countryCode: string; source: string; verifiedAt: string }>(
        `SELECT country_code AS "countryCode",source,verified_at AS "verifiedAt"
           FROM jerry_gsc_customer_country_evidence
          WHERE owner_uid=$1 AND customer_email_sha256=$2
            AND source IN ('verified_provider_profile','verified_billing_profile')
            AND verified_at <= to_timestamp($3 / 1000.0)
            AND verified_at >= to_timestamp($3 / 1000.0) - interval '30 days'
          ORDER BY verified_at DESC`,
        [row.ownerUid, input.customerEmailSha256, now],
      );
      const verifiedCountries = [...new Set(countryRows.rows.map(item => item.countryCode))];
      const verifiedAt = countryRows.rows[0]?.verifiedAt;
      if (verifiedCountries.length !== 1 || !verifiedAt || !Number.isFinite(Date.parse(verifiedAt)) ||
          Date.parse(verifiedAt) > now || now - Date.parse(verifiedAt) > 30 * 24 * 60 * 60 * 1000 ||
          !row.eligibleCountries.includes(verifiedCountries[0])) {
        throw new Error('Verified buyer-country evidence is missing, conflicting, stale or outside the offer allowlist.');
      }
      await client.query(
        `UPDATE jerry_gsc_buyer_checkout_tokens SET status='initializing',updated_at=now()
          WHERE token_digest=$1 AND status='issued'`,
        [tokenDigest],
      );
      await client.query(
        `INSERT INTO jerry_gsc_buyer_checkout_token_events
          (event_id,token_digest,owner_uid,order_id,actor_uid,event_type,details)
         VALUES ($1,$2,$3,$4,'buyer','checkout_claimed','{}'::jsonb)`,
        [randomUUID(), tokenDigest, row.ownerUid, row.orderId],
      );
      await client.query('COMMIT');
      return { kind: 'initialize', tokenDigest, ownerUid: row.ownerUid, orderId: row.orderId, offerId: row.offerId,
        amountMinorUnits: row.amountMinorUnits, currency: row.currency, termsVersion: row.termsVersion, title: row.title, termsText: row.termsText,
        customerEmailHmac: row.customerEmailHmac, ownerApprovalRef: row.ownerApprovalRef,
        verifiedCountry: verifiedCountries[0], paymentOrderId: null };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async markCheckoutReady(input: { tokenDigest: string; paymentOrderId: string }): Promise<void> {
    const tokenDigest = clean(input.tokenDigest, 64, 'Token digest');
    const paymentOrderId = clean(input.paymentOrderId, 128, 'Payment order ID');
    if (!/^[a-f0-9]{64}$/.test(tokenDigest)) throw new Error('Token digest is invalid.');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query(
        `UPDATE jerry_gsc_buyer_checkout_tokens
            SET status='checkout_ready',payment_order_id=$2,updated_at=now()
          WHERE token_digest=$1 AND status='initializing'
          RETURNING token_digest`,
        [tokenDigest, paymentOrderId],
      );
      if (updated.rows.length !== 1) throw new Error('Buyer checkout token was not in the initializing state.');
      const row = await client.query<{ ownerUid: string; orderId: string }>(
        'SELECT owner_uid AS "ownerUid",order_id AS "orderId" FROM jerry_gsc_buyer_checkout_tokens WHERE token_digest=$1',
        [tokenDigest],
      );
      if (!row.rows[0]) throw new Error('Buyer checkout token was not found after initialization.');
      await client.query(
        `INSERT INTO jerry_gsc_buyer_checkout_token_events
          (event_id,token_digest,owner_uid,order_id,actor_uid,event_type,details)
         VALUES ($1,$2,$3,$4,'system','checkout_ready',$5::jsonb)`,
        [randomUUID(), tokenDigest, row.rows[0].ownerUid, row.rows[0].orderId, JSON.stringify({ paymentOrderId })],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async markNeedsReview(input: { tokenDigest: string; reason: string }): Promise<void> {
    const tokenDigest = clean(input.tokenDigest, 64, 'Token digest');
    const reason = clean(input.reason, 500, 'Reconciliation reason');
    if (!/^[a-f0-9]{64}$/.test(tokenDigest)) throw new Error('Token digest is invalid.');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query(
        `UPDATE jerry_gsc_buyer_checkout_tokens SET status='needs_review',updated_at=now()
          WHERE token_digest=$1 AND status='initializing'
          RETURNING token_digest`,
        [tokenDigest],
      );
      if (updated.rows.length !== 1) throw new Error('Buyer checkout token was not in the initializing state.');
      const row = await client.query<{ ownerUid: string; orderId: string }>(
        'SELECT owner_uid AS "ownerUid",order_id AS "orderId" FROM jerry_gsc_buyer_checkout_tokens WHERE token_digest=$1',
        [tokenDigest],
      );
      if (!row.rows[0]) throw new Error('Buyer checkout token was not found after reconciliation update.');
      await client.query(
        `INSERT INTO jerry_gsc_buyer_checkout_token_events
          (event_id,token_digest,owner_uid,order_id,actor_uid,event_type,details)
         VALUES ($1,$2,$3,$4,'system','needs_review',$5::jsonb)`,
        [randomUUID(), tokenDigest, row.rows[0].ownerUid, row.rows[0].orderId, JSON.stringify({ reason })],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
