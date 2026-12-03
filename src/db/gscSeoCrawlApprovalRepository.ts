import type {
  GscSeoCrawlApprovalClaim,
  GscSeoCrawlApprovalStore
} from '../lib/gscSeoCrawlAuthorization.ts';

type QueryResult<Row> = { rows: Row[] };
type Queryable = {
  query<Row = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
};

export type GscSeoCrawlApprovalPool = Queryable;

export interface CreateGscSeoCrawlApprovalInput {
  approvalId: string;
  canonicalUrl: string;
  approvedAt: number;
  expiresAt: number;
  maxRequests: number;
}

function requireOwnerUid(value: string): string {
  const uid = typeof value === 'string' ? value.trim() : '';
  if (!uid || uid.length > 256) throw new Error('A valid authenticated owner UID is required.');
  return uid;
}

function requireCanonicalHttpsUrl(value: string): string {
  if (typeof value !== 'string' || value.length > 2048) {
    throw new Error('A valid canonical HTTPS URL is required.');
  }
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
      url.href !== value || !url.hostname || url.port && url.port !== '443') {
    throw new Error('Crawl approval requires a normalized HTTPS URL without credentials or fragment.');
  }
  return url.href;
}

function requireTimestamp(value: number, label: string): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid ${label} timestamp.`);
  return new Date(value).toISOString();
}

/**
 * Durable owner-scoped approval ledger. Request consumption is one conditional
 * UPDATE statement, so concurrent requests cannot exceed the approved quota.
 */
export class PostgresGscSeoCrawlApprovalStore implements GscSeoCrawlApprovalStore {
  private readonly ownerUid: string;

  constructor(private readonly pool: GscSeoCrawlApprovalPool, ownerUid: string) {
    if (!pool || typeof pool.query !== 'function') throw new Error('A PostgreSQL pool is required.');
    this.ownerUid = requireOwnerUid(ownerUid);
  }

  async create(input: CreateGscSeoCrawlApprovalInput): Promise<void> {
    if (!input || typeof input.approvalId !== 'string' ||
        !/^[a-zA-Z0-9_-]{8,128}$/.test(input.approvalId)) {
      throw new Error('A valid crawl approval ID is required.');
    }
    const canonicalUrl = requireCanonicalHttpsUrl(input.canonicalUrl);
    const approvedAt = requireTimestamp(input.approvedAt, 'approval');
    const expiresAt = requireTimestamp(input.expiresAt, 'expiry');
    if (Date.parse(expiresAt) <= Date.parse(approvedAt)) {
      throw new Error('Crawl approval expiry must be after approval time.');
    }
    if (!Number.isInteger(input.maxRequests) || input.maxRequests < 1 || input.maxRequests > 100) {
      throw new Error('Crawl approval quota must be between 1 and 100 requests.');
    }

    await this.pool.query(
      `INSERT INTO jerry_gsc_seo_crawl_approvals
         (owner_uid, approval_id, canonical_url, status, approved_by_uid,
          approved_at, expires_at, max_requests, requests_used)
       VALUES ($1,$2,$3,'active',$1,$4,$5,$6,0)`,
      [this.ownerUid, input.approvalId, canonicalUrl, approvedAt, expiresAt, input.maxRequests]
    );
  }

  async list(): Promise<Array<{
    approvalId: string;
    canonicalUrl: string;
    status: string;
    approvedAt: string;
    expiresAt: string;
    maxRequests: number;
    requestsUsed: number;
    revokedAt: string | null;
  }>> {
    const result = await this.pool.query<{
      approval_id: string; canonical_url: string; status: string;
      approved_at: Date | string; expires_at: Date | string;
      max_requests: number; requests_used: number; revoked_at: Date | string | null;
    }>(
      `SELECT approval_id, canonical_url, status, approved_at, expires_at,
              max_requests, requests_used, revoked_at
         FROM jerry_gsc_seo_crawl_approvals
        WHERE owner_uid=$1
        ORDER BY created_at DESC, approval_id DESC
        LIMIT 100`,
      [this.ownerUid]
    );
    return result.rows.map(row => ({
      approvalId: row.approval_id,
      canonicalUrl: row.canonical_url,
      status: row.status,
      approvedAt: new Date(String(row.approved_at)).toISOString(),
      expiresAt: new Date(String(row.expires_at)).toISOString(),
      maxRequests: row.max_requests,
      requestsUsed: row.requests_used,
      revokedAt: row.revoked_at ? new Date(String(row.revoked_at)).toISOString() : null
    }));
  }

  async revoke(approvalId: string, now: number): Promise<boolean> {
    if (typeof approvalId !== 'string' || !approvalId.trim()) {
      throw new Error('A crawl approval ID is required.');
    }
    const revokedAt = requireTimestamp(now, 'revocation');
    const result = await this.pool.query<{ approval_id: string }>(
      `UPDATE jerry_gsc_seo_crawl_approvals
          SET status='revoked', revoked_at=$3
        WHERE owner_uid=$1 AND approval_id=$2 AND status='active'
        RETURNING approval_id`,
      [this.ownerUid, approvalId, revokedAt]
    );
    return result.rows.length === 1;
  }

  async consumeApprovedRequest(claim: GscSeoCrawlApprovalClaim): Promise<boolean> {
    if (!claim || claim.ownerUid !== this.ownerUid) return false;
    const canonicalUrl = requireCanonicalHttpsUrl(claim.canonicalUrl);
    const now = requireTimestamp(claim.now, 'request');
    const result = await this.pool.query<{ approval_id: string }>(
      `UPDATE jerry_gsc_seo_crawl_approvals
          SET requests_used = requests_used + 1
        WHERE owner_uid=$1
          AND approval_id=$2
          AND approved_by_uid=$1
          AND canonical_url=$3
          AND status='active'
          AND approved_at <= $4
          AND expires_at > $4
          AND requests_used < max_requests
        RETURNING approval_id`,
      [this.ownerUid, claim.approvalId, canonicalUrl, now]
    );
    return result.rows.length === 1;
  }
}
