import { createHmac, timingSafeEqual } from 'node:crypto';
import { resolveOwnerIdentity, type OwnerIdentityQueryable } from './ownerIdentity.ts';

export interface WorkforceRegistryQueryable extends OwnerIdentityQueryable {}

export interface RegisterOwnerAgentInput {
  agentId: string;
  agentKey: string;
  displayName: string;
  capabilityTags: string[];
}

export interface CapabilityVerificationInput {
  verificationId: string;
  agentId: string;
  capabilityId: string;
  verifierVersion: string;
  evidenceDigest: string;
  outcome: 'passed' | 'failed' | 'inconclusive';
  issuedAt: Date;
  expiresAt: Date;
}

type SignedEvidence = Omit<CapabilityVerificationInput, 'verificationId'> & {
  ownerId: number;
};

function requiredText(value: string, label: string, max = 200): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > max || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new Error(`Invalid ${label}.`);
  }
  return normalized;
}

function databaseDate(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}

function verifierSecret(secret: string): Buffer {
  if (typeof secret !== 'string' || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('Capability verifier secret must contain at least 32 bytes.');
  }
  return Buffer.from(secret, 'utf8');
}

function canonicalEvidence(evidence: SignedEvidence): string {
  return [
    evidence.ownerId,
    evidence.agentId,
    evidence.capabilityId,
    evidence.verifierVersion,
    evidence.evidenceDigest,
    evidence.outcome,
    evidence.issuedAt.toISOString(),
    evidence.expiresAt.toISOString(),
  ].join('\n');
}

function signEvidence(evidence: SignedEvidence, secret: string): string {
  return createHmac('sha256', verifierSecret(secret))
    .update(canonicalEvidence(evidence), 'utf8')
    .digest('hex');
}

function signatureMatches(evidence: SignedEvidence, signature: string, secret: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(signature)) return false;
  const expected = Buffer.from(signEvidence(evidence, secret), 'hex');
  const supplied = Buffer.from(signature, 'hex');
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

/** Register an agent in a permanently non-executable initial state. */
export async function registerOwnerScopedAgent(
  queryable: WorkforceRegistryQueryable,
  authenticatedOwnerUid: string,
  input: RegisterOwnerAgentInput,
) {
  const owner = await resolveOwnerIdentity(queryable, authenticatedOwnerUid);
  const agentId = requiredText(input.agentId, 'agent ID', 128);
  const agentKey = requiredText(input.agentKey, 'agent key', 128);
  const displayName = requiredText(input.displayName, 'agent display name', 160);
  if (!Array.isArray(input.capabilityTags) || input.capabilityTags.length > 32) {
    throw new Error('Agent capability tags must be an array of at most 32 entries.');
  }
  const tags = [...new Set(input.capabilityTags.map(tag => requiredText(tag, 'capability tag', 80)))];
  const result = await queryable.query(
    `INSERT INTO jerry_agents
       (owner_id, agent_id, agent_key, display_name, status, execution_mode, capability_tags)
     VALUES ($1, $2, $3, $4, 'paused', 'advisory', $5::jsonb)
     RETURNING owner_id, agent_id, agent_key, display_name, status, execution_mode, capability_tags`,
    [owner.userId, agentId, agentKey, displayName, JSON.stringify(tags)],
  );
  if (result.rows.length !== 1) throw new Error('Agent registration did not create exactly one record.');
  return result.rows[0];
}

/**
 * Store signed evidence from a trusted server-side verifier. This is not an
 * owner-facing endpoint and must never accept a verifier secret from a client.
 */
export async function recordOwnerCapabilityVerification(
  queryable: WorkforceRegistryQueryable,
  authenticatedOwnerUid: string,
  input: CapabilityVerificationInput,
  secret: string,
) {
  const owner = await resolveOwnerIdentity(queryable, authenticatedOwnerUid);
  const evidence: SignedEvidence = {
    ownerId: owner.userId,
    agentId: requiredText(input.agentId, 'agent ID', 128),
    capabilityId: requiredText(input.capabilityId, 'capability ID', 160),
    verifierVersion: requiredText(input.verifierVersion, 'verifier version', 80),
    evidenceDigest: requiredText(input.evidenceDigest, 'evidence digest', 64),
    outcome: input.outcome,
    issuedAt: input.issuedAt,
    expiresAt: input.expiresAt,
  };
  requiredText(input.verificationId, 'verification ID', 128);
  if (!/^[a-f0-9]{64}$/.test(evidence.evidenceDigest)) throw new Error('Evidence digest must be a SHA-256 hex digest.');
  if (!['passed', 'failed', 'inconclusive'].includes(evidence.outcome)) throw new Error('Invalid verification outcome.');
  if (!(evidence.issuedAt instanceof Date) || !(evidence.expiresAt instanceof Date) ||
      !Number.isFinite(evidence.issuedAt.getTime()) || !Number.isFinite(evidence.expiresAt.getTime()) ||
      evidence.expiresAt <= evidence.issuedAt) {
    throw new Error('Capability verification validity interval is invalid.');
  }
  const signature = signEvidence(evidence, secret);
  const result = await queryable.query(
    `INSERT INTO jerry_agent_capability_verifications
       (verification_id, owner_id, agent_id, capability_id, verifier_version,
        evidence_digest, signature, outcome, status, issued_at, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'current', $9, $10)
     RETURNING verification_id, owner_id, agent_id, capability_id, outcome, status, issued_at, expires_at`,
    [input.verificationId, owner.userId, evidence.agentId, evidence.capabilityId,
     evidence.verifierVersion, evidence.evidenceDigest, signature, evidence.outcome,
     evidence.issuedAt, evidence.expiresAt],
  );
  if (result.rows.length !== 1) throw new Error('Capability verification did not create exactly one record.');
  return result.rows[0];
}

/** Verify one exact persisted capability record against its owner-bound HMAC. */
export async function verifyOwnerCapabilityVerification(
  queryable: WorkforceRegistryQueryable,
  authenticatedOwnerUid: string,
  verificationId: string,
  secret: string,
  now = new Date(),
): Promise<boolean> {
  const owner = await resolveOwnerIdentity(queryable, authenticatedOwnerUid);
  verifierSecret(secret);
  const id = requiredText(verificationId, 'verification ID', 128);
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return false;
  const result = await queryable.query(
    `SELECT verification_id, owner_id, agent_id, capability_id, verifier_version,
            evidence_digest, outcome, status, issued_at, expires_at, revoked_at, signature
       FROM jerry_agent_capability_verifications v
      WHERE owner_id = $1 AND verification_id = $2
      LIMIT 2`,
    [owner.userId, id],
  );
  if (result.rows.length !== 1) return false;
  const row = result.rows[0];
  if (Number(row.owner_id) !== owner.userId || row.status !== 'current' ||
      row.outcome !== 'passed' || row.revoked_at !== null) return false;
  const issuedAt = databaseDate(row.issued_at);
  const expiresAt = databaseDate(row.expires_at);
  if (!Number.isFinite(issuedAt.getTime()) || !Number.isFinite(expiresAt.getTime()) ||
      issuedAt > now || expiresAt <= now || expiresAt <= issuedAt) return false;
  const evidence: SignedEvidence = {
    ownerId: owner.userId,
    agentId: String(row.agent_id),
    capabilityId: String(row.capability_id),
    verifierVersion: String(row.verifier_version),
    evidenceDigest: String(row.evidence_digest),
    outcome: 'passed',
    issuedAt,
    expiresAt,
  };
  if (!/^[a-f0-9]{64}$/.test(evidence.evidenceDigest)) return false;
  return signatureMatches(evidence, String(row.signature), secret);
}

export interface OwnerCapabilityEvidenceProjection {
  verificationId: string;
  agentId: string;
  capabilityId: string;
  verifierVersion: string;
  evidenceDigest: string;
  issuedAt: string;
  expiresAt: string;
}

/** List exact verification IDs safe to bind into a one-time activation approval. */
export async function listVerifiedOwnerCapabilityEvidence(
  queryable: WorkforceRegistryQueryable,
  authenticatedOwnerUid: string,
  agentIdInput: string,
  secret: string,
  now = new Date(),
): Promise<OwnerCapabilityEvidenceProjection[]> {
  const owner = await resolveOwnerIdentity(queryable, authenticatedOwnerUid);
  const agentId = requiredText(agentIdInput, 'agent ID', 128);
  verifierSecret(secret);
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return [];
  const result = await queryable.query(
    `SELECT v.verification_id
       FROM jerry_agent_capability_verifications v
       JOIN jerry_agents a
         ON a.owner_id=v.owner_id AND a.agent_id=v.agent_id
      WHERE v.owner_id=$1 AND v.agent_id=$2
        AND a.status <> 'disabled'
        AND v.status='current' AND v.outcome='passed'
        AND v.issued_at <= $3 AND v.expires_at > $3
        AND v.revoked_at IS NULL
      ORDER BY v.verification_id LIMIT 100`,
    [owner.userId,agentId,now],
  );
  const verified: OwnerCapabilityEvidenceProjection[] = [];
  for (const row of result.rows) {
    const verificationId = String(row.verification_id);
    if (!await verifyOwnerCapabilityVerification(queryable, authenticatedOwnerUid, verificationId, secret, now)) continue;
    const exact = await queryable.query(
      `SELECT verification_id,agent_id,capability_id,verifier_version,evidence_digest,issued_at,expires_at
         FROM jerry_agent_capability_verifications
        WHERE owner_id=$1 AND agent_id=$2 AND verification_id=$3
          AND status='current' AND outcome='passed' AND revoked_at IS NULL
          AND issued_at <= $4 AND expires_at > $4`,
      [owner.userId,agentId,verificationId,now],
    );
    if (exact.rows.length !== 1) continue;
    const evidence = exact.rows[0];
    verified.push({
      verificationId: String(evidence.verification_id),
      agentId: String(evidence.agent_id),
      capabilityId: String(evidence.capability_id),
      verifierVersion: String(evidence.verifier_version),
      evidenceDigest: String(evidence.evidence_digest),
      issuedAt: databaseDate(evidence.issued_at).toISOString(),
      expiresAt: databaseDate(evidence.expires_at).toISOString(),
    });
  }
  return verified;
}

/** Return only unexpired, owner-scoped, available-agent evidence with valid HMACs. */
export async function listVerifiedOwnerCapabilityKeys(
  queryable: WorkforceRegistryQueryable,
  authenticatedOwnerUid: string,
  secret: string,
  now = new Date(),
): Promise<Set<string>> {
  const owner = await resolveOwnerIdentity(queryable, authenticatedOwnerUid);
  verifierSecret(secret);
  const result = await queryable.query(
    `SELECT v.agent_id, v.capability_id, v.verifier_version, v.evidence_digest,
            v.outcome, v.issued_at, v.expires_at, v.signature
       FROM jerry_agent_capability_verifications v
       JOIN jerry_agents a
         ON a.owner_id = v.owner_id AND a.agent_id = v.agent_id
      WHERE v.owner_id = $1 AND a.status = 'available'
        AND v.status = 'current' AND v.outcome = 'passed'
        AND v.issued_at <= $2 AND v.expires_at > $2
        AND v.revoked_at IS NULL`,
    [owner.userId, now],
  );
  const verified = new Set<string>();
  for (const row of result.rows as Array<Record<string, unknown>>) {
    const issuedAt = new Date(String(row.issued_at));
    const expiresAt = new Date(String(row.expires_at));
    const evidence: SignedEvidence = {
      ownerId: owner.userId,
      agentId: String(row.agent_id),
      capabilityId: String(row.capability_id),
      verifierVersion: String(row.verifier_version),
      evidenceDigest: String(row.evidence_digest),
      outcome: 'passed',
      issuedAt,
      expiresAt,
    };
    if (!Number.isFinite(issuedAt.getTime()) || !Number.isFinite(expiresAt.getTime())) continue;
    if (issuedAt > now || expiresAt <= now) continue;
    if (signatureMatches(evidence, String(row.signature), secret)) {
      verified.add(`${evidence.agentId}:${evidence.capabilityId}`);
    }
  }
  return verified;
}


export interface OwnerWorkforceAgentAdminProjection {
  id: string;
  status: 'paused' | 'available' | 'disabled';
  executionMode: 'advisory' | 'execution';
  capabilityTags: string[];
  activeAuthorizationEpoch?: number;
  authorizationStopEpoch?: number;
}

export async function listOwnerWorkforceAgents(
  queryable: WorkforceRegistryQueryable,
  authenticatedOwnerUid: string,
): Promise<OwnerWorkforceAgentAdminProjection[]> {
  const owner = await resolveOwnerIdentity(queryable, authenticatedOwnerUid);
  const result = await queryable.query(
    `SELECT a.agent_id,a.status,a.execution_mode,a.capability_tags,
            g.authorization_epoch,g.stop_epoch
       FROM jerry_agents a
       LEFT JOIN jerry_workforce_activation_authorizations g
         ON g.owner_id=a.owner_id AND g.agent_id=a.agent_id AND g.revoked_at IS NULL
      WHERE a.owner_id=$1
      ORDER BY a.updated_at DESC,a.agent_id
      LIMIT 100`,
    [owner.userId],
  );
  return result.rows.map(row => {
    const raw = row.capability_tags;
    let tags: unknown = raw;
    if (typeof raw === 'string') {
      try { tags = JSON.parse(raw); } catch { tags = []; }
    }
    return {
      id: String(row.agent_id),
      status: row.status as OwnerWorkforceAgentAdminProjection['status'],
      executionMode: row.execution_mode as OwnerWorkforceAgentAdminProjection['executionMode'],
      capabilityTags: Array.isArray(tags) ? tags.filter((item): item is string => typeof item === 'string') : [],
      ...(row.authorization_epoch == null ? {} : { activeAuthorizationEpoch: Number(row.authorization_epoch) }),
      ...(row.stop_epoch == null ? {} : { authorizationStopEpoch: Number(row.stop_epoch) }),
    };
  });
}

export interface OwnerWorkforceAgentProjection {
  id: string;
  status: 'available';
  capabilityTags: string[];
  executionMode: 'advisory';
}

/** Read only the authenticated owner's available, advisory-mode agents. */
export async function listAvailableOwnerWorkforceAgents(
  queryable: WorkforceRegistryQueryable,
  authenticatedOwnerUid: string,
): Promise<OwnerWorkforceAgentProjection[]> {
  const owner = await resolveOwnerIdentity(queryable, authenticatedOwnerUid);
  const result = await queryable.query(
    `SELECT agent_id, status, capability_tags
       FROM jerry_agents
      WHERE owner_id = $1 AND status = 'available' AND execution_mode = 'advisory'
      ORDER BY updated_at DESC, agent_id
      LIMIT 100`,
    [owner.userId],
  );
  return result.rows.map(row => {
    const tags = row.capability_tags;
    const capabilityTags = Array.isArray(tags)
      ? tags.filter((tag): tag is string => typeof tag === 'string')
      : typeof tags === 'string'
        ? (() => {
            try {
              const parsed: unknown = JSON.parse(tags);
              return Array.isArray(parsed) ? parsed.filter((tag): tag is string => typeof tag === 'string') : [];
            } catch { return []; }
          })()
        : [];
    return {
      id: String(row.agent_id),
      status: 'available' as const,
      capabilityTags,
      executionMode: 'advisory' as const,
    };
  });
}
