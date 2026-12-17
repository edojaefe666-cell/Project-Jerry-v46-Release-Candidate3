import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';
import { appendSharedSecurityAuditInTransaction } from './approvalStore.ts';

export interface CreatePendingSponsorshipInput {
  /** Authenticated Firebase/Jerry UID. Never accept this from the request body. */
  ownerUid: string;
  sponsorName: string;
  amount: string;
  currencyCode: string;
  purpose: string;
  terms: Record<string, unknown>;
  evidenceObjectId: string;
  idempotencyKey: string;
}

export interface PendingSponsorship {
  id: string;
  sponsorName: string;
  amount: string;
  currencyCode: string;
  purpose: string;
  terms: Record<string, unknown>;
  evidenceObjectId: string;
  status: 'pending';
  createdAt: string;
}

export class SponsorshipIdempotencyConflictError extends Error {
  constructor() {
    super('The idempotency key has already been used with different sponsorship details.');
    this.name = 'SponsorshipIdempotencyConflictError';
  }
}

export class SponsorshipEvidenceNotFoundError extends Error {
  constructor() {
    super('The evidence object is unavailable for this owner.');
    this.name = 'SponsorshipEvidenceNotFoundError';
  }
}

function requiredText(value: string, field: string, max: number): string {
  if (typeof value !== 'string') throw new Error(`Invalid ${field}.`);
  const normalized = value.trim();
  if (!normalized || normalized.length > max) throw new Error(`Invalid ${field}.`);
  return normalized;
}

function normalizeAmount(value: string): string {
  if (typeof value !== 'string' || !/^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,4})?$/.test(value)) {
    throw new Error('Amount must be a positive decimal string with at most four fractional digits.');
  }
  const [whole, fraction = ''] = value.split('.');
  const normalized = `${whole}.${fraction.padEnd(4, '0')}`;
  if (Number(normalized) <= 0) throw new Error('Amount must be greater than zero.');
  return normalized;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function mapRow(row: Record<string, unknown>): PendingSponsorship {
  return {
    id: String(row.id),
    sponsorName: String(row.sponsor_name),
    amount: String(row.amount),
    currencyCode: String(row.currency_code),
    purpose: String(row.purpose),
    terms: row.terms_json as Record<string, unknown>,
    evidenceObjectId: String(row.evidence_object_id),
    status: 'pending',
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

async function acquireStopFence(client: PoolClient): Promise<void> {
  // The shared lease is acquired inside this transaction and its FOR SHARE
  // lock remains held through the sponsorship row and audit append.
  const result = await client.query('SELECT * FROM public.jerry_acquire_execution_lease()');
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row || row.stopped !== false) {
    throw new Error('Jerry Emergency STOP is engaged or shared execution control is unavailable.');
  }
}

export async function createPendingSponsorship(
  input: CreatePendingSponsorshipInput,
  pool: Pool = createPool(),
): Promise<{ sponsorship: PendingSponsorship; replayed: boolean }> {
  const ownerUid = requiredText(input.ownerUid, 'authenticated owner UID', 256);
  const sponsorName = requiredText(input.sponsorName, 'sponsor name', 160);
  const amount = normalizeAmount(input.amount);
  const currencyCode = requiredText(input.currencyCode, 'currency code', 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currencyCode)) throw new Error('Currency code must be a three-letter ISO code.');
  const purpose = requiredText(input.purpose, 'purpose', 1000);
  const evidenceObjectId = requiredText(input.evidenceObjectId, 'evidence object ID', 256);
  const idempotencyKey = requiredText(input.idempotencyKey, 'idempotency key', 128);
  if (!input.terms || typeof input.terms !== 'object' || Array.isArray(input.terms)) {
    throw new Error('Sponsorship terms must be a JSON object.');
  }
  const termsJson = JSON.stringify(input.terms);
  if (termsJson.length > 16000) throw new Error('Sponsorship terms exceed the allowed size.');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await acquireStopFence(client);

    const owner = await client.query('SELECT id FROM users WHERE uid=$1 LIMIT 1', [ownerUid]);
    if (!owner.rows[0]) throw new Error('Authenticated Jerry owner was not found.');
    const ownerUserId = Number(owner.rows[0].id);

    const evidence = await client.query(
      'SELECT id FROM storage_objects WHERE id=$1 AND user_id=$2 LIMIT 1',
      [evidenceObjectId, ownerUserId],
    );
    if (!evidence.rows[0]) throw new SponsorshipEvidenceNotFoundError();

    const inserted = await client.query(
      `INSERT INTO jerry_sponsorship_submissions
        (id,owner_user_id,sponsor_name,amount,currency_code,purpose,terms_json,evidence_object_id,status,idempotency_key)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,'pending',$9)
       ON CONFLICT (owner_user_id,idempotency_key) DO NOTHING
       RETURNING id,sponsor_name,amount,currency_code,purpose,terms_json,evidence_object_id,status,created_at`,
      [randomUUID(), ownerUserId, sponsorName, amount, currencyCode, purpose, termsJson, evidenceObjectId, idempotencyKey],
    );

    if (inserted.rows[0]) {
      const row = inserted.rows[0] as Record<string, unknown>;
      await appendSharedSecurityAuditInTransaction(
        client,
        ownerUid,
        ownerUid,
        'sponsorship.pending_submission.created',
        {
          sponsorshipId: row.id,
          amount: String(row.amount),
          currencyCode: row.currency_code,
          evidenceObjectId,
          status: 'pending',
        },
      );
      await client.query('COMMIT');
      return { sponsorship: mapRow(row), replayed: false };
    }

    const existing = await client.query(
      `SELECT id,sponsor_name,amount,currency_code,purpose,terms_json,evidence_object_id,status,created_at
       FROM jerry_sponsorship_submissions
       WHERE owner_user_id=$1 AND idempotency_key=$2 LIMIT 1`,
      [ownerUserId, idempotencyKey],
    );
    const row = existing.rows[0] as Record<string, unknown> | undefined;
    if (!row
      || row.sponsor_name !== sponsorName
      || String(row.amount) !== amount
      || row.currency_code !== currencyCode
      || row.purpose !== purpose
      || row.evidence_object_id !== evidenceObjectId
      || canonical(row.terms_json) !== canonical(JSON.parse(termsJson))) {
      throw new SponsorshipIdempotencyConflictError();
    }
    await client.query('COMMIT');
    return { sponsorship: mapRow(row), replayed: true };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    client.release();
  }
}

export async function listPendingSponsorships(
  ownerUidInput: string,
  pool: Pool = createPool(),
): Promise<{ items: PendingSponsorship[]; totalsByCurrency: Array<{ currencyCode: string; pendingAmount: string }> }> {
  const ownerUid = requiredText(ownerUidInput, 'authenticated owner UID', 256);
  const result = await pool.query(
    `SELECT s.id,s.sponsor_name,s.amount,s.currency_code,s.purpose,s.terms_json,
            s.evidence_object_id,s.status,s.created_at
     FROM jerry_sponsorship_submissions s
     INNER JOIN users u ON u.id=s.owner_user_id
     WHERE u.uid=$1 AND s.status='pending'
     ORDER BY s.created_at DESC,s.id DESC LIMIT 200`,
    [ownerUid],
  );
  const totals = await pool.query(
    `SELECT s.currency_code,sum(s.amount)::text AS pending_amount
     FROM jerry_sponsorship_submissions s
     INNER JOIN users u ON u.id=s.owner_user_id
     WHERE u.uid=$1 AND s.status='pending'
     GROUP BY s.currency_code ORDER BY s.currency_code`,
    [ownerUid],
  );
  return {
    items: result.rows.map((row) => mapRow(row as Record<string, unknown>)),
    totalsByCurrency: totals.rows.map((row) => ({
      currencyCode: String(row.currency_code),
      pendingAmount: String(row.pending_amount),
    })),
  };
}
