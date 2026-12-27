import { createHmac } from 'node:crypto';
import type { GscPostgresPool } from './gscCompetitorObservationRepository.ts';

type QueryResult<Row> = { rows: Row[] };
type PgClient = {
  query<Row = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
  release(): void;
};

export interface GscCustomerIdentityBinding {
  customerId: string;
  firebaseUid: string;
  linkedAt: string;
}

/** Owner-scoped immutable binding based only on a verified Firebase email claim. */
export class PostgresGscCustomerIdentityBindingStore {
  private readonly ownerUid: string;

  constructor(
    private readonly pool: GscPostgresPool,
    ownerUid: string,
    private readonly emailHmacSecret: string
  ) {
    if (!pool || typeof pool.connect !== 'function') throw new Error('A PostgreSQL pool is required.');
    if (typeof ownerUid !== 'string' || !ownerUid.trim() || ownerUid.trim().length > 256) {
      throw new Error('Authenticated owner UID is invalid.');
    }
    this.ownerUid = ownerUid.trim();
    if (typeof emailHmacSecret !== 'string' || Buffer.byteLength(emailHmacSecret, 'utf8') < 32) {
      throw new Error('A customer email HMAC secret of at least 32 bytes is required.');
    }
  }

  async bindVerifiedIdentity(firebaseUidInput: string, verifiedEmailInput: string): Promise<GscCustomerIdentityBinding> {
    const firebaseUid = typeof firebaseUidInput === 'string' ? firebaseUidInput.trim() : '';
    const email = typeof verifiedEmailInput === 'string' ? verifiedEmailInput.trim().toLowerCase() : '';
    if (!firebaseUid || firebaseUid.length > 256) throw new Error('Verified Firebase UID is invalid.');
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || email.length > 254) {
      throw new Error('Verified customer email is invalid.');
    }
    const emailHmac = createHmac('sha256', this.emailHmacSecret).update(email, 'utf8').digest('hex');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const matches = await client.query<{ customerId: string }>(
        \`SELECT customer_id AS "customerId"
           FROM jerry_gsc_customers
          WHERE owner_uid=$1 AND contact_email_hmac_sha256=$2
          FOR UPDATE\`,
        [this.ownerUid, emailHmac]
      );
      if (matches.rows.length !== 1) {
        throw new Error('Verified customer identity does not match exactly one registered customer.');
      }
      const customerId = matches.rows[0].customerId;
      const existing = await client.query<{
        customerId: string; firebaseUid: string; verifiedEmailHmac: string; linkedAt: string;
      }>(
        \`SELECT customer_id AS "customerId", firebase_uid AS "firebaseUid",
                verified_email_hmac_sha256 AS "verifiedEmailHmac", linked_at AS "linkedAt"
           FROM jerry_gsc_customer_identity_bindings
          WHERE owner_uid=$1 AND (customer_id=$2 OR firebase_uid=$3)
          FOR UPDATE\`,
        [this.ownerUid, customerId, firebaseUid]
      );
      if (existing.rows.length) {
        const prior = existing.rows[0];
        if (existing.rows.length === 1 && prior.customerId === customerId &&
            prior.firebaseUid === firebaseUid && prior.verifiedEmailHmac === emailHmac) {
          await client.query('COMMIT');
          return { customerId, firebaseUid, linkedAt: prior.linkedAt };
        }
        throw new Error('Customer identity is already bound and cannot be silently reassigned.');
      }
      const inserted = await client.query<{ linkedAt: string }>(
        \`INSERT INTO jerry_gsc_customer_identity_bindings
          (owner_uid, customer_id, firebase_uid, identity_provider, verified_email_hmac_sha256)
         VALUES ($1,$2,$3,'firebase',$4)
         RETURNING linked_at AS "linkedAt"\`,
        [this.ownerUid, customerId, firebaseUid, emailHmac]
      );
      if (!inserted.rows[0]) throw new Error('Customer identity binding could not be persisted.');
      await client.query('COMMIT');
      return { customerId, firebaseUid, linkedAt: inserted.rows[0].linkedAt };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async resolveCustomerId(firebaseUidInput: string): Promise<string | null> {
    const firebaseUid = typeof firebaseUidInput === 'string' ? firebaseUidInput.trim() : '';
    if (!firebaseUid || firebaseUid.length > 256) throw new Error('Verified Firebase UID is invalid.');
    const result = await this.pool.query<{ customerId: string }>(
      \`SELECT customer_id AS "customerId"
         FROM jerry_gsc_customer_identity_bindings
        WHERE owner_uid=$1 AND firebase_uid=$2\`,
      [this.ownerUid, firebaseUid]
    );
    if (result.rows.length > 1) throw new Error('Customer identity binding integrity check failed.');
    return result.rows[0]?.customerId ?? null;
  }
}
