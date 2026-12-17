import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import {
  appendSharedSecurityAuditInTransaction,
  consumeSharedApprovalInTransaction,
} from './approvalStore.ts';
import { createPool } from './index.ts';
import { downloadAndVerifySponsorshipEvidence } from '../lib/sponsorshipEvidenceVerification.ts';

export class SponsorshipPledgeError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
    this.name = 'SponsorshipPledgeError';
  }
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
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, canonicalize(item)]));
  }
  return value;
}

function hash(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function termsHash(terms: Record<string, unknown>): string {
  return hash(JSON.stringify(canonicalize(terms)));
}

function buildApprovalScope(row: Record<string, any>, ownerUid: string, evidenceSha256: string) {
  if (row.currency_code !== 'USD') {
    throw new SponsorshipPledgeError(
      'Foreign-currency sponsorships must remain pending until independently verified FX support exists.',
      409,
    );
  }
  const amountUsd = Number(row.amount);
  if (!Number.isFinite(amountUsd) || amountUsd <= 0 || !Number.isSafeInteger(Math.round(amountUsd * 10_000))) {
    throw new SponsorshipPledgeError('USD amount cannot be represented safely for the existing approval system.', 409);
  }
  const terms = row.terms_json as Record<string, unknown>;
  const digest = termsHash(terms);
  const scope = {
    operation: 'sponsorship_pledge',
    submissionId: String(row.id),
    ownerUid,
    counterparty: String(row.sponsor_name),
    sponsorName: String(row.sponsor_name),
    amount: String(row.amount),
    amountUsd,
    terms,
    currencyCode: String(row.currency_code),
    purpose: String(row.purpose),
    termsHash: digest,
    evidenceObjectId: String(row.evidence_object_id),
    evidenceObjectKey: String(row.object_key),
    evidenceByteSize: Number(row.byte_size),
    evidenceSha256,
  };
  return { scope, scopeHash: hash(JSON.stringify(canonicalize(scope))), termsHash: digest, amountUsd };
}

/**
 * Converts a pending offer to a pledged commitment only after the owner has
 * approved the exact financial_commitment scope. Evidence is fetched and
 * re-hashed before BEGIN; all mutable state, STOP, approval consumption, both
 * audit records and the DB transition are then serialized in one transaction.
 */
export async function pledgeSponsorshipSubmission(
  input: { ownerUid: string; submissionId: string; approvalId: string },
  dependencies: Dependencies = {},
): Promise<{ submission: Record<string, unknown>; replayed: boolean }> {
  const ownerUid = typeof input.ownerUid === 'string' ? input.ownerUid.trim() : '';
  const submissionId = typeof input.submissionId === 'string' ? input.submissionId.trim() : '';
  const approvalId = typeof input.approvalId === 'string' ? input.approvalId.trim() : '';
  if (!ownerUid || !submissionId || !approvalId) {
    throw new SponsorshipPledgeError('Owner, submission and approval identifiers are required.', 400);
  }

  const pool = dependencies.pool ?? createPool();
  const verifyEvidence = dependencies.verifyEvidence ?? downloadAndVerifySponsorshipEvidence;
  const appendAudit = dependencies.appendAudit ?? appendSharedSecurityAuditInTransaction;
  const consumeApproval = dependencies.consumeApproval ?? consumeSharedApprovalInTransaction;
  const bucket = process.env.JERRY_STORAGE_BUCKET?.trim() || 'jerry-private-storage';

  // Preflight only: no locks are held while network storage is contacted.
  const preflight = await pool.query(
    `SELECT s.id,s.owner_user_id,s.sponsor_name,s.amount::text AS amount,s.currency_code,
            s.purpose,s.terms_json,s.evidence_object_id,s.status,s.pledge_approval_id,
            s.pledge_scope_hash,s.pledge_terms_hash,s.pledge_evidence_sha256,
            so.object_key,so.byte_size,so.content_sha256,u.uid AS owner_uid
       FROM public.jerry_sponsorship_submissions s
       JOIN public.users u ON u.id=s.owner_user_id
       JOIN public.storage_objects so
         ON so.id=s.evidence_object_id AND so.user_id=s.owner_user_id
      WHERE s.id=$1 AND u.uid=$2
      LIMIT 1`,
    [submissionId, ownerUid],
  );
  const initial = preflight.rows[0] as Record<string, any> | undefined;
  if (!initial) throw new SponsorshipPledgeError('Pending sponsorship or its owner-bound evidence was not found.', 404);

  // Exact retry is read-only. It never consumes another approval or duplicates audits.
  if (initial.status === 'pledged') {
    const expected = buildApprovalScope(initial, ownerUid, String(initial.pledge_evidence_sha256 ?? ''));
    if (initial.pledge_approval_id !== approvalId
      || initial.pledge_scope_hash !== expected.scopeHash
      || initial.pledge_terms_hash !== expected.termsHash
      || initial.pledge_evidence_sha256 !== String(initial.content_sha256)) {
      throw new SponsorshipPledgeError('Submission is already pledged under a different approval or evidence binding.', 409);
    }
    return { submission: initial, replayed: true };
  }
  if (initial.status !== 'pending') throw new SponsorshipPledgeError('Only a pending sponsorship can be pledged.', 409);

  const verified = await verifyEvidence(ownerUid, bucket, {
    id: String(initial.evidence_object_id),
    objectKey: String(initial.object_key),
    byteSize: Number(initial.byte_size),
    contentSha256: initial.content_sha256 === null ? null : String(initial.content_sha256),
  });
  const binding = buildApprovalScope(initial, ownerUid, verified.contentSha256);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Same PoolClient and transaction as approval consumption and the transition.
    await client.query('SELECT * FROM public.jerry_acquire_execution_lease()');

    const locked = await client.query(
      `SELECT s.id,s.owner_user_id,s.sponsor_name,s.amount::text AS amount,s.currency_code,
              s.purpose,s.terms_json,s.evidence_object_id,s.status,s.pledge_approval_id,
              s.pledge_scope_hash,s.pledge_terms_hash,s.pledge_evidence_sha256,
              so.object_key,so.byte_size,so.content_sha256,u.uid AS owner_uid
         FROM public.jerry_sponsorship_submissions s
         JOIN public.users u ON u.id=s.owner_user_id
         JOIN public.storage_objects so
           ON so.id=s.evidence_object_id AND so.user_id=s.owner_user_id
        WHERE s.id=$1 AND u.uid=$2
      `,
      [submissionId, ownerUid],
    );
    const row = locked.rows[0] as Record<string, any> | undefined;
    if (!row) throw new SponsorshipPledgeError('Sponsorship submission or evidence ownership changed.', 404);

    if (row.status === 'pledged') {
      const existing = buildApprovalScope(row, ownerUid, String(row.pledge_evidence_sha256 ?? ''));
      if (row.pledge_approval_id === approvalId
        && row.pledge_scope_hash === existing.scopeHash
        && row.pledge_terms_hash === existing.termsHash
        && row.pledge_evidence_sha256 === String(row.content_sha256)) {
        await client.query('COMMIT');
        return { submission: row, replayed: true };
      }
      throw new SponsorshipPledgeError('Submission was concurrently pledged under another approval.', 409);
    }
    if (row.status !== 'pending') throw new SponsorshipPledgeError('Only a pending sponsorship can be pledged.', 409);

    if (String(row.object_key) !== verified.objectKey
      || Number(row.byte_size) !== verified.byteSize
      || String(row.content_sha256 ?? '') !== verified.contentSha256
      || String(row.evidence_object_id) !== verified.objectId
      || termsHash(row.terms_json) !== binding.termsHash
      || String(row.amount) !== String(initial.amount)
      || row.sponsor_name !== initial.sponsor_name
      || row.currency_code !== initial.currency_code
      || row.purpose !== initial.purpose) {
      throw new SponsorshipPledgeError('Submission or evidence metadata changed after evidence verification.', 409);
    }

    const consumed = await consumeApproval(
      client, approvalId, 'financial_commitment', ownerUid, binding.scope,
    );
    if (!consumed || consumed.amountUsd === undefined
      || Math.abs(consumed.amountUsd - binding.amountUsd) > 0.00005) {
      throw new SponsorshipPledgeError('A fresh, approved, unreserved financial commitment with the exact USD amount and scope is required.', 409);
    }

    const auditDetails = {
      submissionId,
      approvalId,
      scopeHash: binding.scopeHash,
      termsHash: binding.termsHash,
      evidenceObjectId: verified.objectId,
      evidenceSha256: verified.contentSha256,
      amount: String(row.amount),
      currencyCode: String(row.currency_code),
      status: 'pledged',
    };
    await appendAudit(
      client, ownerUid, ownerUid, 'sponsorship.submission.pledged', auditDetails,
    );

    const transitioned = await client.query(
      `SELECT * FROM public.jerry_pledge_sponsorship_submission($1,$2,$3,$4,$5,$6,$7)`,
      [submissionId, ownerUid, approvalId, binding.scopeHash, binding.termsHash,
        verified.contentSha256, ownerUid],
    );
    if (!transitioned.rows[0]) throw new Error('Controlled sponsorship pledge transition returned no row.');

    await client.query('COMMIT');
    return { submission: transitioned.rows[0], replayed: false };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    const message = error instanceof Error ? error.message : '';
    if (/emergency stop is engaged|execution-control row is missing|shared emergency stop/i.test(message)) {
      throw new SponsorshipPledgeError('Jerry Emergency STOP blocked the sponsorship pledge.', 423);
    }
    throw error;
  } finally {
    client.release();
  }
}
