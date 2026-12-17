import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  appendSharedSecurityAuditInTransaction,
  consumeSharedApprovalInTransaction,
} from './approvalStore.ts';
import { createPool } from './index.ts';
import { SponsorshipSubmissionError } from './sponsorshipSubmissionStore.ts';
import {
  downloadAndVerifySponsorshipEvidence,
  type VerifiedSponsorshipEvidence,
} from '../lib/sponsorshipEvidenceVerification.ts';

type SubmissionRow = {
  id: string;
  owner_user_id: number;
  sponsor_name: string;
  amount: string;
  currency_code: string;
  purpose: string;
  terms_json: Record<string, unknown>;
  evidence_object_id: string;
  status: 'pending' | 'pledged';
  created_at: Date | string;
  pledge_approval_id: string | null;
  pledge_scope_hash: string | null;
  pledge_terms_hash: string | null;
  pledge_evidence_sha256: string | null;
  pledged_by_uid: string | null;
  pledged_at: Date | string | null;
};

type EvidenceRow = {
  id: string;
  object_key: string;
  byte_size: number;
  content_sha256: string | null;
};

export interface PledgedSponsorshipRecord {
  id: string;
  sponsorName: string;
  amount: string;
  currencyCode: string;
  purpose: string;
  terms: Record<string, unknown>;
  evidenceObjectId: string;
  status: 'pledged';
  approvalId: string;
  scopeHash: string;
  termsHash: string;
  evidenceSha256: string;
  pledgedByUid: string;
  pledgedAt: string;
}

type Dependencies = {
  pool?: Pool;
  verifyEvidence?: typeof downloadAndVerifySponsorshipEvidence;
  appendAudit?: typeof appendSharedSecurityAuditInTransaction;
  consumeApproval?: typeof consumeSharedApprovalInTransaction;
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new SponsorshipSubmissionError('Stored sponsorship terms are not valid JSON data.', 409);
    }
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, canonicalize(item)]));
  }
  return value;
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function termsDigest(terms: Record<string, unknown>): string {
  return sha256(JSON.stringify(canonicalize(terms)));
}

function buildApprovalScope(
  row: SubmissionRow,
  ownerUid: string,
  termsHash: string,
  evidenceSha256: string,
): Record<string, unknown> {
  return {
    operation: 'sponsorship_pledge',
    submissionId: row.id,
    ownerUid,
    counterparty: row.sponsor_name,
    sponsorName: row.sponsor_name,
    amount: row.amount,
    currencyCode: row.currency_code,
    purpose: row.purpose,
    termsHash,
    evidenceObjectId: row.evidence_object_id,
    evidenceSha256,
  };
}

function scopeDigest(scope: Record<string, unknown>): string {
  return sha256(JSON.stringify(canonicalize(scope)));
}

function mapPledged(row: SubmissionRow): PledgedSponsorshipRecord {
  if (!row.pledge_approval_id || !row.pledge_scope_hash || !row.pledge_terms_hash
      || !row.pledge_evidence_sha256 || !row.pledged_by_uid || !row.pledged_at) {
    throw new Error('Pledged sponsorship row is missing immutable approval bindings.');
  }
  return {
    id: row.id,
    sponsorName: row.sponsor_name,
    amount: row.amount,
    currencyCode: row.currency_code,
    purpose: row.purpose,
    terms: row.terms_json,
    evidenceObjectId: row.evidence_object_id,
    status: 'pledged',
    approvalId: row.pledge_approval_id,
    scopeHash: row.pledge_scope_hash,
    termsHash: row.pledge_terms_hash,
    evidenceSha256: row.pledge_evidence_sha256,
    pledgedByUid: row.pledged_by_uid,
    pledgedAt: new Date(row.pledged_at).toISOString(),
  };
}

function isExactReplay(
  row: SubmissionRow,
  ownerUid: string,
  approvalId: string,
): boolean {
  if (row.status !== 'pledged') return false;
  const termsHash = termsDigest(row.terms_json);
  const evidenceHash = row.pledge_evidence_sha256;
  if (!evidenceHash) return false;
  const expectedScopeHash = scopeDigest(buildApprovalScope(row, ownerUid, termsHash, evidenceHash));
  return row.pledge_approval_id === approvalId
    && row.pledge_scope_hash === expectedScopeHash
    && row.pledge_terms_hash === termsHash
    && row.pledged_by_uid === ownerUid;
}

async function readOwnedSubmission(
  pool: Pool,
  ownerUid: string,
  submissionId: string,
): Promise<{ submission: SubmissionRow; evidence: EvidenceRow | null }> {
  const result = await pool.query(
    `SELECT s.id,s.owner_user_id,s.sponsor_name,s.amount::text AS amount,
            s.currency_code,s.purpose,s.terms_json,s.evidence_object_id,s.status,s.created_at,
            s.pledge_approval_id,s.pledge_scope_hash,s.pledge_terms_hash,
            s.pledge_evidence_sha256,s.pledged_by_uid,s.pledged_at,
            so.id AS storage_id,so.object_key,so.byte_size,so.content_sha256
       FROM public.jerry_sponsorship_submissions s
       JOIN public.users u ON u.id=s.owner_user_id
       LEFT JOIN public.storage_objects so
         ON so.id=s.evidence_object_id AND so.user_id=s.owner_user_id
      WHERE s.id=$1 AND u.uid=$2
      LIMIT 1`,
    [submissionId, ownerUid],
  );
  if (!result.rows[0]) throw new SponsorshipSubmissionError('Sponsorship submission was not found for this owner.', 404);
  const row = result.rows[0];
  return {
    submission: row as SubmissionRow,
    evidence: row.storage_id ? {
      id: String(row.storage_id),
      object_key: String(row.object_key),
      byte_size: Number(row.byte_size),
      content_sha256: row.content_sha256 === null ? null : String(row.content_sha256),
    } : null,
  };
}

async function readEvidenceOnClient(
  client: PoolClient,
  evidenceObjectId: string,
  ownerUserId: number,
): Promise<EvidenceRow | null> {
  const result = await client.query(
    `SELECT id,object_key,byte_size,content_sha256
       FROM public.storage_objects
      WHERE id=$1 AND user_id=$2
      LIMIT 1`,
    [evidenceObjectId, ownerUserId],
  );
  return result.rows[0] ? {
    id: String(result.rows[0].id),
    object_key: String(result.rows[0].object_key),
    byte_size: Number(result.rows[0].byte_size),
    content_sha256: result.rows[0].content_sha256 === null
      ? null : String(result.rows[0].content_sha256),
  } : null;
}

function evidenceMetadata(row: EvidenceRow) {
  return {
    id: row.id,
    objectKey: row.object_key,
    byteSize: row.byte_size,
    contentSha256: row.content_sha256,
  };
}

/**
 * Returns the exact scope to use with Jerry's existing financial_commitment
 * approval workflow. This is a read-only preview; it does not create or approve
 * an authorization and does not accept any sponsorship obligation.
 */
export async function getSponsorshipPledgeApprovalScope(
  ownerUid: string,
  submissionId: string,
  pool: Pool = createPool(),
): Promise<{ action: 'financial_commitment'; amountUsd: number; summary: string; scope: Record<string, unknown> }> {
  if (typeof ownerUid !== 'string' || !ownerUid.trim()) {
    throw new SponsorshipSubmissionError('Authenticated owner identity is required.', 401);
  }
  if (typeof submissionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(submissionId)) {
    throw new SponsorshipSubmissionError('A valid sponsorship submission ID is required.', 400);
  }
  const { submission, evidence } = await readOwnedSubmission(pool, ownerUid, submissionId);
  if (submission.status !== 'pending') {
    throw new SponsorshipSubmissionError('Only a pending submission can request a pledge approval preview.', 409);
  }
  if (submission.currency_code !== 'USD') {
    throw new SponsorshipSubmissionError('Foreign-currency pledges remain pending until verified FX support is implemented.', 409);
  }
  if (!evidence || typeof evidence.content_sha256 !== 'string'
      || !/^[0-9a-f]{64}$/.test(evidence.content_sha256)) {
    throw new SponsorshipSubmissionError('Evidence has no verified upload digest; re-upload is required.', 409);
  }
  const amountUsd = Number(submission.amount);
  if (!Number.isFinite(amountUsd) || amountUsd <= 0
      || !Number.isSafeInteger(amountUsd * 10_000)) {
    throw new SponsorshipSubmissionError('The exact USD amount cannot be represented safely by the existing approval system.', 409);
  }
  const termsHash = termsDigest(submission.terms_json);
  const scope = buildApprovalScope(submission, ownerUid, termsHash, evidence.content_sha256);
  return {
    action: 'financial_commitment',
    amountUsd,
    summary: `Sponsorship pledge: ${submission.sponsor_name} — USD ${submission.amount}`,
    scope,
  };
}

/**
 * Converts one pending offer into a pledged commitment only after the existing
 * owner-approved financial_commitment is consumed. Evidence is downloaded and
 * re-hashed before opening the DB transaction; immutable metadata is then
 * revalidated under the transaction's shared STOP lease.
 */
export async function pledgeSponsorshipSubmission(
  ownerUid: string,
  submissionId: string,
  approvalId: string,
  dependencies: Dependencies = {},
): Promise<{ submission: PledgedSponsorshipRecord; replayed: boolean }> {
  if (typeof ownerUid !== 'string' || !ownerUid.trim()) {
    throw new SponsorshipSubmissionError('Authenticated owner identity is required.', 401);
  }
  if (typeof submissionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(submissionId)) {
    throw new SponsorshipSubmissionError('A valid sponsorship submission ID is required.', 400);
  }
  if (typeof approvalId !== 'string' || !approvalId.trim() || approvalId.length > 128) {
    throw new SponsorshipSubmissionError('A valid existing approval ID is required.', 400);
  }

  const pool = dependencies.pool ?? createPool();
  const verifyEvidence = dependencies.verifyEvidence ?? downloadAndVerifySponsorshipEvidence;
  const appendAudit = dependencies.appendAudit ?? appendSharedSecurityAuditInTransaction;
  const consumeApproval = dependencies.consumeApproval ?? consumeSharedApprovalInTransaction;

  // External storage I/O is deliberately outside the DB transaction and STOP lock.
  const preflight = await readOwnedSubmission(pool, ownerUid, submissionId);
  if (preflight.submission.status === 'pledged') {
    if (isExactReplay(preflight.submission, ownerUid, approvalId)) {
      return { submission: mapPledged(preflight.submission), replayed: true };
    }
    throw new SponsorshipSubmissionError('Sponsorship submission is already pledged under a different approval or scope.', 409);
  }
  if (preflight.submission.status !== 'pending') {
    throw new SponsorshipSubmissionError('Only a pending sponsorship submission can be pledged.', 409);
  }
  if (preflight.submission.currency_code !== 'USD') {
    throw new SponsorshipSubmissionError('Foreign-currency pledges remain pending until verified FX support is implemented.', 409);
  }
  if (!preflight.evidence) {
    throw new SponsorshipSubmissionError('Owner-bound evidence metadata is missing; re-upload the evidence.', 409);
  }

  let verifiedEvidence: VerifiedSponsorshipEvidence;
  try {
    verifiedEvidence = await verifyEvidence(
      ownerUid,
      process.env.JERRY_STORAGE_BUCKET?.trim() || 'jerry-private-storage',
      evidenceMetadata(preflight.evidence),
    );
  } catch {
    throw new SponsorshipSubmissionError('Evidence could not be independently re-downloaded and verified; re-upload it before pledging.', 409);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // The shared row lock remains held through approval consumption, both audit
    // appends and the restricted database transition.
    await client.query('SELECT * FROM public.jerry_acquire_execution_lease()');

    const locked = await client.query(
      `SELECT s.id,s.owner_user_id,s.sponsor_name,s.amount::text AS amount,
              s.currency_code,s.purpose,s.terms_json,s.evidence_object_id,s.status,s.created_at,
              s.pledge_approval_id,s.pledge_scope_hash,s.pledge_terms_hash,
              s.pledge_evidence_sha256,s.pledged_by_uid,s.pledged_at
         FROM public.jerry_sponsorship_submissions s
         JOIN public.users u ON u.id=s.owner_user_id
        WHERE s.id=$1 AND u.uid=$2
        FOR UPDATE OF s`,
      [submissionId, ownerUid],
    );
    const row = locked.rows[0] as SubmissionRow | undefined;
    if (!row) throw new SponsorshipSubmissionError('Sponsorship submission was not found for this owner.', 404);
    if (row.status === 'pledged') {
      if (isExactReplay(row, ownerUid, approvalId)) {
        await client.query('COMMIT');
        return { submission: mapPledged(row), replayed: true };
      }
      throw new SponsorshipSubmissionError('Sponsorship submission was already pledged under a different approval or scope.', 409);
    }
    if (row.status !== 'pending' || row.currency_code !== 'USD') {
      throw new SponsorshipSubmissionError('Sponsorship submission is not eligible for a USD pledge.', 409);
    }
    if (row.owner_user_id !== preflight.submission.owner_user_id
        || row.sponsor_name !== preflight.submission.sponsor_name
        || row.amount !== preflight.submission.amount
        || row.currency_code !== preflight.submission.currency_code
        || row.purpose !== preflight.submission.purpose
        || row.evidence_object_id !== preflight.submission.evidence_object_id
        || JSON.stringify(canonicalize(row.terms_json)) !== JSON.stringify(canonicalize(preflight.submission.terms_json))) {
      throw new SponsorshipSubmissionError('Sponsorship terms changed while evidence was being verified; retry from the current record.', 409);
    }

    const evidence = await readEvidenceOnClient(client, row.evidence_object_id, row.owner_user_id);
    if (!evidence
        || evidence.id !== verifiedEvidence.objectId
        || evidence.object_key !== verifiedEvidence.objectKey
        || evidence.byte_size !== verifiedEvidence.byteSize
        || evidence.content_sha256 !== verifiedEvidence.contentSha256) {
      throw new SponsorshipSubmissionError('Evidence metadata changed during verification; no pledge was recorded.', 409);
    }

    const termsHash = termsDigest(row.terms_json);
    const scope = buildApprovalScope(row, ownerUid, termsHash, verifiedEvidence.contentSha256);
    const scopeHash = scopeDigest(scope);
    const consumed = await consumeApproval(
      client, approvalId, 'financial_commitment', ownerUid, scope,
    );
    if (!consumed) {
      throw new SponsorshipSubmissionError('No fresh, unconsumed owner approval matches these exact sponsorship terms.', 409);
    }

    await appendAudit(
      client, ownerUid, ownerUid, 'sponsorship.submission.pledged',
      {
        submissionId: row.id,
        approvalId,
        scopeHash,
        termsHash,
        evidenceSha256: verifiedEvidence.contentSha256,
        amount: row.amount,
        currencyCode: row.currency_code,
        sponsorName: row.sponsor_name,
      },
    );

    const transitioned = await client.query(
      `SELECT * FROM public.jerry_pledge_sponsorship_submission($1,$2,$3,$4,$5,$6,$7)`,
      [row.id, ownerUid, approvalId, scopeHash, termsHash,
        verifiedEvidence.contentSha256, ownerUid],
    );
    const pledged = transitioned.rows[0] as SubmissionRow | undefined;
    if (!pledged) throw new Error('The controlled pledge transition returned no row.');
    await client.query('COMMIT');
    return { submission: mapPledged(pledged), replayed: false };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  } finally {
    client.release();
  }
}
