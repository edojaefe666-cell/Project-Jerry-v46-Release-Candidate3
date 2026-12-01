import { createPool } from './index.ts';
import {
  createDomainVerificationChallenge,
  verifyDomainTxtProof,
  type DomainVerificationChallenge,
  type DomainVerificationInstructions,
} from '../lib/digitalDominanceDomainVerification.ts';

type QueryResult = { rows: any[]; rowCount?: number | null };
type QueryClient = { query: (sql: string, params?: unknown[]) => Promise<QueryResult>; release: () => void };
type Queryable = { query: (sql: string, params?: unknown[]) => Promise<QueryResult>; connect?: () => Promise<QueryClient> };
const pool = createPool();
export interface StoredDomainChallenge extends DomainVerificationChallenge {
  propertyId: string;
}
export interface CreatedDomainChallenge {
  challenge: StoredDomainChallenge;
  instructions: DomainVerificationInstructions;
}

/** Owner UID must be derived from the verified Firebase token by the route. */
export async function createStoredDomainVerificationChallenge(input: {
  authenticatedOwnerUid: string;
  propertyId: string;
  domain: string;
  now?: number;
  database?: Queryable;
}): Promise<CreatedDomainChallenge> {
  const ownerUid = input.authenticatedOwnerUid?.trim();
  const propertyId = input.propertyId?.trim();
  if (!ownerUid || ownerUid.length > 160) throw new Error('Authenticated owner identity is required.');
  if (!propertyId || propertyId.length > 180 || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(propertyId)) {
    throw new Error('A valid owner-scoped property ID is required.');
  }
  const database = input.database ?? pool;
  const generated = createDomainVerificationChallenge({ ownerUid, domain: input.domain, now: input.now });
  const challenge: StoredDomainChallenge = { ...generated.challenge, propertyId };
  await database.query(
    `INSERT INTO jerry_domain_verification_challenges
      (challenge_id, owner_uid, property_id, domain, record_name, token_sha256, created_at, expires_at)
     VALUES ($1::uuid,$2,$3,$4,$5,$6,$7::timestamptz,$8::timestamptz)`,
    [challenge.challengeId, ownerUid, propertyId, challenge.domain, challenge.recordName,
      challenge.tokenSha256, challenge.createdAt, challenge.expiresAt],
  );
  return { challenge, instructions: generated.instructions };
}

/**
 * observedTxtRecords must come from a trusted DNS resolver, not request input.
 * The challenge is locked, checked and consumed atomically with the verified
 * property upsert; a replay or cross-owner/property attempt cannot succeed.
 */
export async function getPendingDomainChallengeForProperty(input: {
  authenticatedOwnerUid: string;
  propertyId: string;
  challengeId: string;
  database?: Queryable;
}): Promise<StoredDomainChallenge | null> {
  const ownerUid = input.authenticatedOwnerUid?.trim();
  const propertyId = input.propertyId?.trim();
  if (!ownerUid || !propertyId || !/^[0-9a-f-]{36}$/i.test(input.challengeId)) return null;
  const database = input.database ?? pool;
  const result = await database.query(
    `SELECT challenge_id::text, owner_uid, property_id, domain, record_name,
            token_sha256, created_at, expires_at
       FROM jerry_domain_verification_challenges
      WHERE challenge_id = $1::uuid AND owner_uid = $2 AND property_id = $3
        AND consumed_at IS NULL AND expires_at > now()
      LIMIT 1`,
    [input.challengeId, ownerUid, propertyId],
  );
  const row = result.rows[0];
  return row ? {
    challengeId: row.challenge_id,
    ownerUid: row.owner_uid,
    propertyId: row.property_id,
    domain: row.domain,
    recordName: row.record_name,
    tokenSha256: String(row.token_sha256).trim(),
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
  } : null;
}

export async function verifyAndConsumeStoredDomainChallenge(input: {
  authenticatedOwnerUid: string;
  propertyId: string;
  challengeId: string;
  observedTxtRecords: readonly string[];
  now?: number;
  database?: Queryable;
}): Promise<{ verified: boolean; domain?: string }> {
  const ownerUid = input.authenticatedOwnerUid?.trim();
  const propertyId = input.propertyId?.trim();
  if (!ownerUid || !propertyId || !/^[0-9a-f-]{36}$/i.test(input.challengeId)) return { verified: false };
  const database = input.database ?? pool;
  if (!database.connect) throw new Error('A transactional PostgreSQL connection is required.');
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT challenge_id::text, owner_uid, property_id, domain, record_name,
              token_sha256, created_at, expires_at, consumed_at
         FROM jerry_domain_verification_challenges
        WHERE challenge_id = $1::uuid AND owner_uid = $2 AND property_id = $3
        FOR UPDATE`,
      [input.challengeId, ownerUid, propertyId],
    );
    const row = result.rows[0];
    if (!row || row.consumed_at) {
      await client.query('ROLLBACK');
      return { verified: false };
    }
    const challenge: DomainVerificationChallenge = {
      challengeId: row.challenge_id,
      ownerUid: row.owner_uid,
      domain: row.domain,
      recordName: row.record_name,
      tokenSha256: String(row.token_sha256).trim(),
      createdAt: new Date(row.created_at).toISOString(),
      expiresAt: new Date(row.expires_at).toISOString(),
    };
    if (!verifyDomainTxtProof(challenge, input.observedTxtRecords, input.now ?? Date.now())) {
      await client.query('ROLLBACK');
      return { verified: false };
    }
    const consumed = await client.query(
      `UPDATE jerry_domain_verification_challenges
          SET consumed_at = now()
        WHERE challenge_id = $1::uuid AND owner_uid = $2 AND property_id = $3
          AND consumed_at IS NULL AND expires_at > now()
        RETURNING challenge_id`,
      [input.challengeId, ownerUid, propertyId],
    );
    if (!consumed.rowCount) {
      await client.query('ROLLBACK');
      return { verified: false };
    }
    await client.query(
      `INSERT INTO jerry_verified_domains(owner_uid, property_id, domain, verified_at)
       VALUES($1,$2,$3,now())
       ON CONFLICT(owner_uid, property_id) DO UPDATE
         SET domain = EXCLUDED.domain, verified_at = now()`,
      [ownerUid, propertyId, challenge.domain],
    );
    await client.query('COMMIT');
    return { verified: true, domain: challenge.domain };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* retain original error */ }
    throw error;
  } finally {
    client.release();
  }
}

export async function getVerifiedDomainForProperty(input: {
  authenticatedOwnerUid: string;
  propertyId: string;
  database?: Queryable;
}): Promise<{ domain: string; verifiedAt: string } | null> {
  const ownerUid = input.authenticatedOwnerUid?.trim();
  const propertyId = input.propertyId?.trim();
  if (!ownerUid || !propertyId) return null;
  const database = input.database ?? pool;
  const result = await database.query(
    `SELECT domain, verified_at FROM jerry_verified_domains
      WHERE owner_uid = $1 AND property_id = $2 LIMIT 1`,
    [ownerUid, propertyId],
  );
  const row = result.rows[0];
  return row ? { domain: row.domain, verifiedAt: new Date(row.verified_at).toISOString() } : null;
}
