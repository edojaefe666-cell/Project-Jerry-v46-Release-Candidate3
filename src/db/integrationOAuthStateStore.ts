import { createPool } from './index.ts';
import {
  encryptIntegrationCredential, decryptIntegrationCredential,
  type IntegrationCredentialContext, type EncryptedIntegrationCredential,
} from '../lib/integrationCredentialCrypto.ts';
import { createHash } from 'node:crypto';
import { OAUTH_READ_ONLY_SCOPES, sha256Hex, validateOAuthRedirectUri, type OAuthPkceMaterial } from '../lib/integrationOAuthState.ts';

type QueryResult = { rows: any[]; rowCount?: number | null };
type QueryClient = { query: (sql: string, params?: unknown[]) => Promise<QueryResult>; release: () => void };
type Queryable = { query: (sql: string, params?: unknown[]) => Promise<QueryResult>; connect?: () => Promise<QueryClient> };
const pool = createPool();

function validateMaterial(material: OAuthPkceMaterial): void {
  const canonicalRedirectUri = validateOAuthRedirectUri(material.redirectUri);
  if (canonicalRedirectUri !== material.redirectUri) throw new Error('OAuth redirect URI must be canonical.');
  const allowed = OAUTH_READ_ONLY_SCOPES[material.context.provider];
  const expectedChallenge = typeof material.codeVerifier === 'string'
    ? createHash('sha256').update(material.codeVerifier, 'ascii').digest('base64url') : '';
  if (!allowed || typeof material.state !== 'string' || material.state.length < 32 ||
      typeof material.nonce !== 'string' || material.nonce.length < 32 ||
      typeof material.codeVerifier !== 'string' || !/^[A-Za-z0-9_-]{43,128}$/.test(material.codeVerifier) ||
      material.stateSha256 !== sha256Hex(material.state) || material.nonceSha256 !== sha256Hex(material.nonce) ||
      material.codeChallenge !== expectedChallenge || !material.scopes.length || material.scopes.some(scope => !allowed.includes(scope)) ||
      new Set(material.scopes).size !== material.scopes.length ||
      !/^[a-f0-9]{64}$/.test(material.stateSha256) ||
      !/^[a-f0-9]{64}$/.test(material.nonceSha256) ||
      !Number.isFinite(Date.parse(material.createdAt)) || !Number.isFinite(Date.parse(material.expiresAt)) ||
      Date.parse(material.expiresAt) <= Date.parse(material.createdAt) ||
      Date.parse(material.expiresAt) - Date.parse(material.createdAt) > 15 * 60_000) {
    throw new Error('OAuth transaction material failed validation.');
  }
}

/** Stores only state/nonce hashes and an encrypted PKCE verifier. */
export async function persistOAuthState(input: {
  material: OAuthPkceMaterial;
  authenticatedOwnerUid: string;
  database?: Queryable;
}): Promise<void> {
  const material = input.material;
  const authenticatedOwnerUid = input.authenticatedOwnerUid?.trim();
  if (!authenticatedOwnerUid || authenticatedOwnerUid !== material.context.ownerUid) {
    throw new Error('OAuth state owner must match the authenticated owner.');
  }
  validateMaterial(material);
  const verifierEnvelope = encryptIntegrationCredential(material.context, material.codeVerifier);
  const database = input.database ?? pool;
  await database.query(
    `INSERT INTO jerry_integration_oauth_states
      (state_sha256,owner_uid,integration_id,provider,redirect_uri,requested_scopes,nonce_sha256,
       verifier_schema_version,verifier_algorithm,verifier_key_version,verifier_iv,verifier_ciphertext,
       created_at,expires_at,consumed_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::timestamptz,$14::timestamptz,NULL)`,
    [material.stateSha256, material.context.ownerUid, material.context.integrationId,
      material.context.provider, material.redirectUri, material.scopes, material.nonceSha256,
      verifierEnvelope.schemaVersion, verifierEnvelope.algorithm, verifierEnvelope.keyVersion,
      verifierEnvelope.iv, verifierEnvelope.ciphertext, material.createdAt, material.expiresAt],
  );
}

export interface ConsumedOAuthState {
  context: IntegrationCredentialContext;
  redirectUri: string;
  scopes: string[];
  nonceSha256: string;
  codeVerifier: string;
  expiresAt: string;
}

/** Atomically consumes an owner/provider/integration-bound state exactly once. */
export async function consumeOAuthState(input: {
  rawState: string;
  authenticatedOwnerUid: string;
  context: Omit<IntegrationCredentialContext, 'ownerUid'>;
  exactRedirectUri: string;
  now?: number;
  database?: Queryable;
}): Promise<ConsumedOAuthState | null> {
  if (typeof input.rawState !== 'string' || input.rawState.length < 32 || input.rawState.length > 256) return null;
  const ownerUid = input.authenticatedOwnerUid?.trim();
  if (!ownerUid || ownerUid.length > 160) return null;
  const database = input.database ?? pool;
  if (!database.connect) throw new Error('Transactional PostgreSQL storage is required for OAuth state consumption.');
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const stateHash = createHash('sha256').update(input.rawState, 'utf8').digest('hex');
    const result = await client.query(
      `SELECT * FROM jerry_integration_oauth_states
        WHERE state_sha256=$1 AND owner_uid=$2 AND integration_id=$3 AND provider=$4
        FOR UPDATE`,
      [stateHash, ownerUid, input.context.integrationId, input.context.provider],
    );
    const row = result.rows[0];
    const now = input.now ?? Date.now();
    if (!row || row.consumed_at || new Date(row.expires_at).getTime() <= now ||
        row.redirect_uri !== input.exactRedirectUri) {
      await client.query('ROLLBACK');
      return null;
    }
    const consumed = await client.query(
      `UPDATE jerry_integration_oauth_states SET consumed_at=now()
        WHERE state_sha256=$1 AND owner_uid=$2 AND consumed_at IS NULL AND expires_at > $3::timestamptz
        RETURNING state_sha256`,
      [stateHash, ownerUid, new Date(now).toISOString()],
    );
    if (!consumed.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    const context: IntegrationCredentialContext = {
      ownerUid, integrationId: row.integration_id, provider: row.provider,
    };
    const envelope: EncryptedIntegrationCredential = {
      schemaVersion: row.verifier_schema_version, algorithm: row.verifier_algorithm,
      keyVersion: row.verifier_key_version, iv: row.verifier_iv, ciphertext: row.verifier_ciphertext,
    };
    const codeVerifier = decryptIntegrationCredential(context, envelope);
    await client.query('COMMIT');
    return {
      context, redirectUri: row.redirect_uri, scopes: row.requested_scopes,
      nonceSha256: String(row.nonce_sha256).trim(), codeVerifier,
      expiresAt: new Date(row.expires_at).toISOString(),
    };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  } finally {
    client.release();
  }
}
