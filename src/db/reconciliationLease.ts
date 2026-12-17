import { createPool } from './index.ts';

export interface ReconciliationLease {
  leaseKey: string;
  instanceId: string;
  renew: () => Promise<boolean>;
  release: () => Promise<boolean>;
}

interface QueryResultLike {
  rowCount: number | null;
  rows: Array<Record<string, unknown>>;
}
interface LeaseQueryable {
  query(text: string, values?: unknown[]): Promise<QueryResultLike>;
}

const LEASE_TTL_MIN_SECONDS = 30;
const LEASE_TTL_MAX_SECONDS = 3600;
const pool = createPool();

export function getConfiguredBitcoinReconciliationOwnerUid(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const uid = env.JERRY_OWNER_UID?.trim();
  return uid || undefined;
}

function validateLeaseInput(ownerUid: string, instanceId: string, ttlSeconds: number): void {
  if (!ownerUid.trim() || ownerUid.length > 256) {
    throw new Error('Configured Jerry owner UID is missing or invalid; reconciliation lease denied.');
  }
  if (!instanceId.trim() || instanceId.length > 256) {
    throw new Error('Reconciliation worker instance ID is missing or invalid.');
  }
  if (!Number.isSafeInteger(ttlSeconds) ||
      ttlSeconds < LEASE_TTL_MIN_SECONDS ||
      ttlSeconds > LEASE_TTL_MAX_SECONDS) {
    throw new Error('Reconciliation lease TTL must be between 30 and 3600 seconds.');
  }
}

/**
 * One lease per configured owner, never one sweep per database tenant.
 * PostgreSQL time is authoritative for expiry and acquisition races.
 */
export async function acquireConfiguredBitcoinReconciliationLease(
  instanceId: string,
  ttlSeconds = 120,
  queryable: LeaseQueryable = pool,
  env: Record<string, string | undefined> = process.env,
): Promise<ReconciliationLease | undefined> {
  const ownerUid = getConfiguredBitcoinReconciliationOwnerUid(env);
  if (!ownerUid) return undefined;
  validateLeaseInput(ownerUid, instanceId, ttlSeconds);

  const leaseKey = `bitcoin-reconciliation:${ownerUid}`;
  const acquired = await queryable.query(
    `INSERT INTO reconciliation_leases (lease_key, owner, expires_at)
     VALUES ($1, $2, now() + ($3::integer * interval '1 second'))
     ON CONFLICT (lease_key) DO UPDATE
       SET owner = EXCLUDED.owner, expires_at = EXCLUDED.expires_at
       WHERE reconciliation_leases.expires_at <= now()
          OR reconciliation_leases.owner = EXCLUDED.owner
     RETURNING lease_key`,
    [leaseKey, instanceId, ttlSeconds],
  );
  if (!acquired.rowCount) return undefined;

  let released = false;
  return {
    leaseKey,
    instanceId,
    renew: async () => {
      if (released) return false;
      const renewed = await queryable.query(
        `UPDATE reconciliation_leases
            SET expires_at = now() + ($3::integer * interval '1 second')
          WHERE lease_key = $1 AND owner = $2 AND expires_at > now()
          RETURNING lease_key`,
        [leaseKey, instanceId, ttlSeconds],
      );
      if (!renewed.rowCount) released = true;
      return Boolean(renewed.rowCount);
    },
    release: async () => {
      if (released) return false;
      released = true;
      const deleted = await queryable.query(
        'DELETE FROM reconciliation_leases WHERE lease_key = $1 AND owner = $2 RETURNING lease_key',
        [leaseKey, instanceId],
      );
      return Boolean(deleted.rowCount);
    },
  };
}
