import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { appendSharedSecurityAuditInTransaction } from './approvalStore.ts';
import { createPool } from './index.ts';

export interface PendingSponsorshipInput {
  ownerUid: string;
  ownerEmail: string;
  sponsorName: unknown;
  amount: unknown;
  currencyCode: unknown;
  purpose: unknown;
  terms: unknown;
  evidenceObjectId: unknown;
  idempotencyKey: unknown;
}

export interface PendingSponsorshipRecord {
  id: string;
  sponsorName: string;
  amount: string;
  currencyCode: string;
  purpose: string;
  terms: Record<string, unknown>;
  evidenceObjectId: string;
  status: 'pending' | 'pledged';
  createdAt: string;
  pledgeApprovalId?: string;
  pledgedAt?: string;
}

export class SponsorshipSubmissionError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
    this.name = 'SponsorshipSubmissionError';
  }
}

type Dependencies = {
  pool?: Pool;
  appendAudit?: typeof appendSharedSecurityAuditInTransaction;
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new SponsorshipSubmissionError('Terms must contain JSON data only.', 400);
    }
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => {
        if (item === undefined || typeof item === 'function' || typeof item === 'symbol' || typeof item === 'bigint') {
          throw new SponsorshipSubmissionError('Terms must contain JSON data only.', 400);
        }
        return [key, canonicalize(item)];
      }));
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new SponsorshipSubmissionError('Terms must contain finite JSON numbers.', 400);
  }
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
    throw new SponsorshipSubmissionError('Terms must contain JSON data only.', 400);
  }
  return value;
}

function normalizeAmount(value: unknown): string {
  if (typeof value !== 'string' || !/^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,4})?$/.test(value)) {
    throw new SponsorshipSubmissionError('Amount must be a positive decimal string with at most four fractional digits.', 400);
  }
  const [whole, fraction = ''] = value.split('.');
  const scaled = BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0'));
  if (scaled <= 0n) throw new SponsorshipSubmissionError('Amount must be greater than zero.', 400);
  return `${whole}.${fraction.padEnd(4, '0')}`;
}

function validateInput(input: PendingSponsorshipInput) {
  if (typeof input.ownerUid !== 'string' || !input.ownerUid.trim()) {
    throw new SponsorshipSubmissionError('Authenticated owner identity is required.', 401);
  }
  const sponsorName = typeof input.sponsorName === 'string' ? input.sponsorName.trim() : '';
  const purpose = typeof input.purpose === 'string' ? input.purpose.trim() : '';
  const currencyCode = typeof input.currencyCode === 'string' ? input.currencyCode : '';
  const evidenceObjectId = typeof input.evidenceObjectId === 'string' ? input.evidenceObjectId.trim() : '';
  const idempotencyKey = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
  if (!sponsorName || sponsorName.length > 160) throw new SponsorshipSubmissionError('Sponsor name must be 1–160 characters.', 400);
  if (purpose.length < 5 || purpose.length > 1000) throw new SponsorshipSubmissionError('Purpose must be 5–1000 characters.', 400);
  if (!/^[A-Z]{3}$/.test(currencyCode)) throw new SponsorshipSubmissionError('Currency code must be three uppercase letters.', 400);
  if (!evidenceObjectId || evidenceObjectId.length > 256) throw new SponsorshipSubmissionError('A valid evidence object ID is required.', 400);
  if (!idempotencyKey || idempotencyKey.length > 128) throw new SponsorshipSubmissionError('Idempotency key must be 1–128 characters.', 400);
  if (!input.terms || typeof input.terms !== 'object' || Array.isArray(input.terms)) {
    throw new SponsorshipSubmissionError('Terms must be a JSON object.', 400);
  }
  const terms = canonicalize(input.terms) as Record<string, unknown>;
  const amount = normalizeAmount(input.amount);
  const termsJson = JSON.stringify(terms);
  if (Buffer.byteLength(termsJson, 'utf8') > 16_384) throw new SponsorshipSubmissionError('Terms must not exceed 16 KiB.', 400);
  const canonicalPayload = {
    sponsorName, amount, currencyCode, purpose, terms, evidenceObjectId,
  };
  const payloadHash = createHash('sha256').update(JSON.stringify(canonicalPayload)).digest('hex');
  return { sponsorName, amount, currencyCode, purpose, terms, evidenceObjectId, idempotencyKey, payloadHash };
}

function mapRecord(row: Record<string, any>): PendingSponsorshipRecord {
  return {
    id: String(row.id),
    sponsorName: String(row.sponsor_name),
    amount: String(row.amount),
    currencyCode: String(row.currency_code),
    purpose: String(row.purpose),
    terms: row.terms_json as Record<string, unknown>,
    evidenceObjectId: String(row.evidence_object_id),
    status: row.status === 'pledged' ? 'pledged' : 'pending',
    createdAt: new Date(row.created_at).toISOString(),
    ...(row.pledge_approval_id ? { pledgeApprovalId: String(row.pledge_approval_id) } : {}),
    ...(row.pledged_at ? { pledgedAt: new Date(row.pledged_at).toISOString() } : {}),
  };
}

/**
 * Creates only a pending offer record. Owner resolution, evidence validation,
 * the STOP lease, insert and shared audit all use the same PostgreSQL transaction.
 */
export async function createPendingSponsorshipSubmission(
  input: PendingSponsorshipInput,
  dependencies: Dependencies = {},
): Promise<{ submission: PendingSponsorshipRecord; replayed: boolean }> {
  const values = validateInput(input);
  const pool = dependencies.pool ?? createPool();
  const appendAudit = dependencies.appendAudit ?? appendSharedSecurityAuditInTransaction;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // This lock is held by this transaction until COMMIT/ROLLBACK. A concurrent
    // owner STOP must wait, so no mutation can be admitted after STOP commits.
    await client.query('SELECT * FROM public.jerry_acquire_execution_lease()');

    let user = await client.query(
      'SELECT id FROM users WHERE uid=$1 LIMIT 1',
      [input.ownerUid],
    );
    if (!user.rows[0]) {
      const email = typeof input.ownerEmail === 'string' ? input.ownerEmail.trim() : '';
      if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new SponsorshipSubmissionError('A valid account email is required to create the Jerry owner record.', 400);
      }
      user = await client.query(
        'INSERT INTO users(uid,email) VALUES($1,$2) ON CONFLICT(uid) DO NOTHING RETURNING id',
        [input.ownerUid, email],
      );
      if (!user.rows[0]) {
        user = await client.query('SELECT id FROM users WHERE uid=$1 LIMIT 1', [input.ownerUid]);
      }
    }
    const ownerUserId = Number(user.rows[0]?.id);
    if (!Number.isSafeInteger(ownerUserId) || ownerUserId <= 0) {
      throw new Error('Authenticated owner could not be resolved to a Jerry user record.');
    }

    const evidence = await client.query(
      'SELECT id FROM storage_objects WHERE id=$1 AND user_id=$2 LIMIT 1',
      [values.evidenceObjectId, ownerUserId],
    );
    if (!evidence.rows[0]) throw new SponsorshipSubmissionError('Evidence file was not found for this owner.', 404);

    const id = randomUUID();
    const inserted = await client.query(
      `INSERT INTO jerry_sponsorship_submissions
       (id,owner_user_id,sponsor_name,amount,currency_code,purpose,terms_json,evidence_object_id,status,idempotency_key,payload_hash)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,'pending',$9,$10)
       ON CONFLICT(owner_user_id,idempotency_key) DO NOTHING
       RETURNING id,sponsor_name,amount::text AS amount,currency_code,purpose,terms_json,evidence_object_id,status,created_at,payload_hash`,
      [id, ownerUserId, values.sponsorName, values.amount, values.currencyCode, values.purpose,
        JSON.stringify(values.terms), values.evidenceObjectId, values.idempotencyKey, values.payloadHash],
    );

    if (inserted.rows[0]) {
      await appendAudit(
        client, input.ownerUid, input.ownerUid, 'sponsorship.submission.pending_created',
        { submissionId: id, payloadHash: values.payloadHash, evidenceObjectId: values.evidenceObjectId,
          amount: values.amount, currencyCode: values.currencyCode },
      );
      await client.query('COMMIT');
      return { submission: mapRecord(inserted.rows[0]), replayed: false };
    }

    const existing = await client.query(
      `SELECT id,sponsor_name,amount::text AS amount,currency_code,purpose,terms_json,
              evidence_object_id,status,pledge_approval_id,pledged_at,created_at,payload_hash
         FROM jerry_sponsorship_submissions
        WHERE owner_user_id=$1 AND idempotency_key=$2 LIMIT 1`,
      [ownerUserId, values.idempotencyKey],
    );
    const row = existing.rows[0] as Record<string, any> | undefined;
    if (!row) {
      throw new SponsorshipSubmissionError('Idempotency record could not be verified.', 409);
    }
    const legacyPayloadMatches = !row.payload_hash
      && row.sponsor_name === values.sponsorName
      && String(row.amount) === values.amount
      && row.currency_code === values.currencyCode
      && row.purpose === values.purpose
      && JSON.stringify(canonicalize(row.terms_json)) === JSON.stringify(values.terms)
      && row.evidence_object_id === values.evidenceObjectId
      && row.status === 'pending';
    if (row.payload_hash
      ? row.payload_hash !== values.payloadHash
      : !legacyPayloadMatches) {
      throw new SponsorshipSubmissionError('Idempotency key was already used for a different or unverifiable request.', 409);
    }
    await client.query('COMMIT');
    return { submission: mapRecord(row), replayed: true };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    client.release();
  }
}

export async function listPendingSponsorshipSubmissions(
  ownerUid: string,
  limit = 50,
  pool: Pool = createPool(),
): Promise<PendingSponsorshipRecord[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(Number.isFinite(limit) ? limit : 50)));
  const result = await pool.query(
    `SELECT submission.id,submission.sponsor_name,submission.amount::text AS amount,
            submission.currency_code,submission.purpose,submission.terms_json,
            submission.evidence_object_id,submission.status,submission.pledge_approval_id,
            submission.pledged_at,submission.created_at
       FROM jerry_sponsorship_submissions submission
       JOIN users owner ON owner.id=submission.owner_user_id
      WHERE owner.uid=$1
      ORDER BY submission.created_at DESC
      LIMIT $2`,
    [ownerUid, safeLimit],
  );
  return result.rows.map(mapRecord);
}
