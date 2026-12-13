import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import {
  INTEGRATION_CREDENTIAL_PROVIDERS,
  type EncryptedIntegrationCredential,
  type IntegrationCredentialContext,
  type IntegrationCredentialProvider,
} from '../lib/integrationCredentialCrypto.ts';

type QueryResult = { rows: any[]; rowCount?: number | null };
type QueryClient = { query: (sql: string, params?: unknown[]) => Promise<QueryResult>; release: () => void };
type Queryable = { query: (sql: string, params?: unknown[]) => Promise<QueryResult>; connect?: () => Promise<QueryClient> };
const pool = createPool();

export type IntegrationCredentialStatus = 'pending' | 'connected' | 'revoked' | 'error';
export interface IntegrationCredentialRecord {
  ownerUid: string;
  integrationId: string;
  provider: IntegrationCredentialProvider;
  envelope: EncryptedIntegrationCredential;
  grantedScopes: string[];
  status: IntegrationCredentialStatus;
  expiresAt: string | null;
  connectedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function validateIdentity(context: IntegrationCredentialContext): void {
  if (!context || typeof context.ownerUid !== 'string' || !context.ownerUid.trim() ||
      context.ownerUid.length > 160 ||
      !INTEGRATION_CREDENTIAL_PROVIDERS.includes(context.provider) ||
      typeof context.integrationId !== 'string' ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(context.integrationId)) {
    throw new Error('Authenticated owner and valid integration identity are required.');
  }
}

function validateEnvelope(envelope: EncryptedIntegrationCredential): void {
  if (!envelope || envelope.schemaVersion !== 1 || envelope.algorithm !== 'A256GCM' ||
      !Number.isSafeInteger(envelope.keyVersion) || envelope.keyVersion < 1 ||
      typeof envelope.iv !== 'string' || typeof envelope.ciphertext !== 'string') {
    throw new Error('A valid encrypted credential envelope is required.');
  }
}

function validateScopes(scopes: readonly string[]): string[] {
  if (!Array.isArray(scopes) || scopes.length > 40 ||
      scopes.some(scope => typeof scope !== 'string' || !scope.trim() || scope.length > 500)) {
    throw new Error('Provider scopes are invalid.');
  }
  const normalized = [...new Set(scopes.map(scope => scope.trim()))];
  if (normalized.length !== scopes.length) throw new Error('Duplicate provider scopes are not allowed.');
  return normalized;
}

function toRecord(row: any): IntegrationCredentialRecord {
  return {
    ownerUid: row.owner_uid,
    integrationId: row.integration_id,
    provider: row.provider,
    envelope: {
      schemaVersion: row.schema_version,
      algorithm: row.algorithm,
      keyVersion: row.key_version,
      iv: row.iv,
      ciphertext: row.ciphertext,
    },
    grantedScopes: row.granted_scopes ?? [],
    status: row.status,
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
    connectedAt: row.connected_at ? new Date(row.connected_at).toISOString() : null,
    revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

async function inTransaction<T>(database: Queryable, work: (client: QueryClient) => Promise<T>): Promise<T> {
  if (!database.connect) throw new Error('Transactional PostgreSQL storage is required.');
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    client.release();
  }
}

/** Persist only ciphertext. Owner UID must come from verified authentication, never request body. */
export async function saveConnectedIntegrationCredential(input: {
  authenticatedOwnerUid: string;
  integrationId: string;
  provider: IntegrationCredentialProvider;
  envelope: EncryptedIntegrationCredential;
  grantedScopes: readonly string[];
  expiresAt?: string | null;
  database?: Queryable;
}): Promise<IntegrationCredentialRecord> {
  const context = {
    ownerUid: input.authenticatedOwnerUid?.trim(),
    integrationId: input.integrationId,
    provider: input.provider,
  } as IntegrationCredentialContext;
  validateIdentity(context);
  validateEnvelope(input.envelope);
  const scopes = validateScopes(input.grantedScopes);
  const expiresAt = input.expiresAt ?? null;
  if (expiresAt !== null && (!Number.isFinite(Date.parse(expiresAt)))) {
    throw new Error('Credential expiry timestamp is invalid.');
  }
  const database = input.database ?? pool;
  return inTransaction(database, async client => {
    const result = await client.query(
      `INSERT INTO jerry_integration_credentials
        (owner_uid,integration_id,provider,schema_version,algorithm,key_version,iv,ciphertext,
         granted_scopes,status,expires_at,connected_at,revoked_at,created_at,updated_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'connected',$10::timestamptz,now(),NULL,now(),now())
       ON CONFLICT(owner_uid,integration_id) DO UPDATE SET
         provider=EXCLUDED.provider,schema_version=EXCLUDED.schema_version,
         algorithm=EXCLUDED.algorithm,key_version=EXCLUDED.key_version,iv=EXCLUDED.iv,
         ciphertext=EXCLUDED.ciphertext,granted_scopes=EXCLUDED.granted_scopes,
         status='connected',expires_at=EXCLUDED.expires_at,connected_at=now(),
         revoked_at=NULL,updated_at=now()
       WHERE jerry_integration_credentials.provider=EXCLUDED.provider
       RETURNING *`,
      [context.ownerUid, context.integrationId, context.provider, input.envelope.schemaVersion,
        input.envelope.algorithm, input.envelope.keyVersion, input.envelope.iv,
        input.envelope.ciphertext, scopes, expiresAt],
    );
    if (!result.rows[0]) throw new Error('Integration identity conflicts with an existing provider record.');
    await client.query(
      `INSERT INTO jerry_integration_credential_audit
        (audit_id,owner_uid,integration_id,provider,event_type,metadata)
       VALUES($1::uuid,$2,$3,$4,'credential_connected',$5::jsonb)`,
      [randomUUID(), context.ownerUid, context.integrationId, context.provider,
        JSON.stringify({ scopeCount: scopes.length, keyVersion: input.envelope.keyVersion })],
    );
    return toRecord(result.rows[0]);
  });
}

/** Returns connected ciphertext only; callers must decrypt with the exact owner context. */
export async function getConnectedIntegrationCredential(input: {
  authenticatedOwnerUid: string;
  integrationId: string;
  database?: Queryable;
}): Promise<IntegrationCredentialRecord | null> {
  const ownerUid = input.authenticatedOwnerUid?.trim();
  if (!ownerUid || ownerUid.length > 160 ||
      typeof input.integrationId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(input.integrationId)) return null;
  const database = input.database ?? pool;
  const result = await database.query(
    `SELECT * FROM jerry_integration_credentials
      WHERE owner_uid=$1 AND integration_id=$2 AND status='connected'
        AND (expires_at IS NULL OR expires_at > now())
      LIMIT 1`,
    [ownerUid, input.integrationId],
  );
  if (!result.rows[0]) return null;
  const record = toRecord(result.rows[0]);
  await database.query(
    `INSERT INTO jerry_integration_credential_audit
      (audit_id,owner_uid,integration_id,provider,event_type,metadata)
     VALUES($1::uuid,$2,$3,$4,'credential_read','{}'::jsonb)`,
    [randomUUID(), ownerUid, record.integrationId, record.provider],
  );
  return record;
}

/** Revocation is owner-scoped and audited in the same database transaction. */
export async function revokeIntegrationCredential(input: {
  authenticatedOwnerUid: string;
  integrationId: string;
  database?: Queryable;
}): Promise<boolean> {
  const ownerUid = input.authenticatedOwnerUid?.trim();
  if (!ownerUid || ownerUid.length > 160 ||
      typeof input.integrationId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(input.integrationId)) return false;
  const database = input.database ?? pool;
  return inTransaction(database, async client => {
    const result = await client.query(
      `UPDATE jerry_integration_credentials SET status='revoked',revoked_at=now(),updated_at=now()
        WHERE owner_uid=$1 AND integration_id=$2 AND status='connected'
        RETURNING provider,integration_id`,
      [ownerUid, input.integrationId],
    );
    const row = result.rows[0];
    if (!row) return false;
    await client.query(
      `INSERT INTO jerry_integration_credential_audit
        (audit_id,owner_uid,integration_id,provider,event_type,metadata)
       VALUES($1::uuid,$2,$3,$4,'credential_revoked','{}'::jsonb)`,
      [randomUUID(), ownerUid, row.integration_id, row.provider],
    );
    return true;
  });
}
