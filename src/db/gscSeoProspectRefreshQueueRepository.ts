import { createHash, randomUUID } from 'node:crypto';
import {
  DURABLE_TASK_WORKER_LEASE_MS,
  durableTaskCanRetry,
  durableTaskRetryDelaySeconds,
} from './durableTaskWorkerPolicy.ts';

type Result<Row> = { rows: Row[]; rowCount?: number | null };
type Client = {
  query<Row = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<Result<Row>>;
  release(): void;
};
export type GscSeoRefreshQueuePool = { connect(): Promise<Client> };

export interface EnqueueGscSeoRefreshInput {
  prospectId: string;
  approvalId: string;
  canonicalUrl: string;
  idempotencyKey: string;
  maxAttempts?: number;
}
export interface ClaimedGscSeoRefreshJob {
  jobId: string;
  ownerUid: string;
  prospectId: string;
  approvalId: string;
  canonicalUrl: string;
  requestHash: string;
  attemptCount: number;
  maxAttempts: number;
  leaseOwner: string;
}
export interface GscSeoRetrievalEvidence {
  requestedUrl: string;
  retrievedUrl: string;
  httpStatus: 200;
  observedAt: string;
  bytesReceived: number;
  contentSha256: string;
  extractedSummary: string;
  redirectsFollowed: number;
}
export interface VerifiedGscProspect {
  id: string;
  sourceType: string;
  sourceReference: string;
  sourceObservedAt: string;
  evidenceSummary: string;
  stage: string;
  contactPermissionStatus: string;
  suppressed: boolean;
}
function required(value: unknown, name: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(`Invalid ${name}.`);
  }
  return value.trim();
}
function canonicalHttps(value: string): string {
  const url = new URL(required(value,'canonical URL',2048));
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || (url.port && url.port !== '443')) {
    throw new Error('Refresh queue accepts normalized public HTTPS URLs only.');
  }
  return url.href;
}
async function tx<T>(pool: GscSeoRefreshQueuePool, work: (client: Client) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
function job(row: Record<string, unknown>): ClaimedGscSeoRefreshJob {
  return {
    jobId: String(row.job_id), ownerUid: String(row.owner_uid), prospectId: String(row.prospect_id),
    approvalId: String(row.approval_id), canonicalUrl: String(row.canonical_url),
    requestHash: String(row.request_hash), attemptCount: Number(row.attempt_count),
    maxAttempts: Number(row.max_attempts), leaseOwner: String(row.lease_owner)
  };
}

/** Durable queue: owner-bound, idempotent enqueue, SKIP LOCKED claims and lease fencing. */
export class PostgresGscSeoProspectRefreshQueue {
  private readonly ownerUid: string;
  constructor(private readonly pool: GscSeoRefreshQueuePool, ownerUid: string) {
    this.ownerUid = required(ownerUid,'owner UID',256);
    if (!pool || typeof pool.connect !== 'function') throw new Error('A PostgreSQL pool is required.');
  }

  async enqueue(input: EnqueueGscSeoRefreshInput): Promise<{ jobId: string; status: string; created: boolean }> {
    const prospectId = required(input.prospectId,'prospect ID',80);
    const approvalId = required(input.approvalId,'approval ID',128);
    const canonicalUrl = canonicalHttps(input.canonicalUrl);
    const idempotencyKey = required(input.idempotencyKey,'idempotency key',160);
    if (idempotencyKey.length < 8) throw new Error('Idempotency key must contain at least 8 characters.');
    const maxAttempts = input.maxAttempts ?? 3;
    if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) throw new Error('Maximum attempts must be between 1 and 5.');
    const requestHash = createHash('sha256').update(JSON.stringify({ownerUid:this.ownerUid,prospectId,approvalId,canonicalUrl,maxAttempts})).digest('hex');
    return tx(this.pool, async client => {
      const id = randomUUID();
      const inserted = await client.query<{job_id:string;status:string}>(
        `INSERT INTO jerry_gsc_seo_prospect_refresh_jobs
          (job_id,owner_uid,prospect_id,approval_id,canonical_url,idempotency_key,request_hash,max_attempts)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT(owner_uid,idempotency_key) DO NOTHING RETURNING job_id,status`,
        [id,this.ownerUid,prospectId,approvalId,canonicalUrl,idempotencyKey,requestHash,maxAttempts]);
      if (inserted.rows.length) {
        await client.query(
          `INSERT INTO jerry_gsc_seo_prospect_refresh_events(event_id,owner_uid,job_id,event_type,details)
           VALUES($1,$2,$3,'enqueued',$4::jsonb)`,
          [randomUUID(),this.ownerUid,id,JSON.stringify({prospectId,canonicalUrl,requestHash})]);
        return {jobId:id,status:'queued',created:true};
      }
      const existing = await client.query<{job_id:string;status:string;request_hash:string}>(
        'SELECT job_id,status,request_hash FROM jerry_gsc_seo_prospect_refresh_jobs WHERE owner_uid=$1 AND idempotency_key=$2 FOR UPDATE',
        [this.ownerUid,idempotencyKey]);
      if (!existing.rows[0] || existing.rows[0].request_hash !== requestHash) {
        throw new Error('IDEMPOTENCY_CONFLICT: key already belongs to a different refresh request.');
      }
      return {jobId:existing.rows[0].job_id,status:existing.rows[0].status,created:false};
    });
  }

  async claimNext(workerIdInput: string, leaseMs = DURABLE_TASK_WORKER_LEASE_MS): Promise<ClaimedGscSeoRefreshJob | null> {
    const workerId = required(workerIdInput,'worker identity',160);
    if (!Number.isInteger(leaseMs) || leaseMs < 5_000 || leaseMs > 120_000) throw new Error('Lease must be between 5 and 120 seconds.');
    return tx(this.pool, async client => {
      const exhausted=await client.query<{job_id:string;attempt_count:number}>(
        `UPDATE jerry_gsc_seo_prospect_refresh_jobs
            SET status='failed',lease_owner=NULL,lease_expires_at=NULL,last_error='lease_expired_after_retry_limit',
                updated_at=now()
          WHERE owner_uid=$1 AND status='claimed' AND lease_expires_at<=now() AND attempt_count>=max_attempts
          RETURNING job_id,attempt_count`,
        [this.ownerUid]);
      for (const row of exhausted.rows) {
        await client.query(
          `INSERT INTO jerry_gsc_seo_prospect_refresh_events(event_id,owner_uid,job_id,event_type,details)
           VALUES($1,$2,$3,'failed',$4::jsonb)`,
          [randomUUID(),this.ownerUid,row.job_id,JSON.stringify({
            reason:'lease_expired_after_retry_limit',attemptCount:Number(row.attempt_count)
          })]);
      }
      const selected = await client.query<Record<string,unknown>>(
        `SELECT * FROM jerry_gsc_seo_prospect_refresh_jobs
          WHERE owner_uid=$1 AND attempt_count<max_attempts
            AND ((status IN ('queued','retry_wait') AND available_at<=now())
              OR (status='claimed' AND lease_expires_at<=now()))
          ORDER BY available_at,created_at LIMIT 1 FOR UPDATE SKIP LOCKED`,
        [this.ownerUid]);
      if (!selected.rows[0]) return null;
      const row = selected.rows[0];
      const reclaimed = row.status === 'claimed';
      const updated = await client.query<Record<string,unknown>>(
        `UPDATE jerry_gsc_seo_prospect_refresh_jobs
            SET status='claimed',lease_owner=$1,lease_expires_at=now()+($2::int*interval '1 millisecond'),
                attempt_count=attempt_count+1,updated_at=now()
          WHERE owner_uid=$3 AND job_id=$4
          RETURNING *`,
        [workerId,leaseMs,this.ownerUid,row.job_id]);
      const claimed = job(updated.rows[0]);
      await client.query(
        `INSERT INTO jerry_gsc_seo_prospect_refresh_events(event_id,owner_uid,job_id,event_type,details)
         VALUES($1,$2,$3,'claimed',$4::jsonb)`,
        [randomUUID(),this.ownerUid,claimed.jobId,JSON.stringify({workerId,attemptCount:claimed.attemptCount,reclaimed})]);
      return claimed;
    });
  }

  async heartbeat(item: ClaimedGscSeoRefreshJob, leaseMs = DURABLE_TASK_WORKER_LEASE_MS): Promise<boolean> {
    if (item.ownerUid !== this.ownerUid || !Number.isInteger(leaseMs) || leaseMs < 5_000 || leaseMs > 120_000) return false;
    return tx(this.pool, async client => {
      const updated = await client.query(
        `UPDATE jerry_gsc_seo_prospect_refresh_jobs
            SET lease_expires_at=now()+($1::int*interval '1 millisecond'),updated_at=now()
          WHERE owner_uid=$2 AND job_id=$3 AND status='claimed' AND lease_owner=$4
            AND attempt_count=$5 AND lease_expires_at>now() RETURNING job_id`,
        [leaseMs,this.ownerUid,item.jobId,item.leaseOwner,item.attemptCount]);
      return updated.rows.length === 1;
    });
  }

  /** Evidence is committed only after a separate repository read verifies the persisted prospect. */
  async complete(item: ClaimedGscSeoRefreshJob, evidence: GscSeoRetrievalEvidence, verified: VerifiedGscProspect): Promise<void> {
    let retrievedUrl: URL | null = null;
    try { retrievedUrl = new URL(evidence.retrievedUrl); } catch { /* invalid URL fails closed below */ }
    const requestedUrl = new URL(item.canonicalUrl);
    const observedAt = typeof evidence.observedAt === 'string' && Number.isFinite(Date.parse(evidence.observedAt))
      ? new Date(evidence.observedAt).toISOString() : '';
    if (item.ownerUid !== this.ownerUid || verified.id !== item.prospectId ||
        verified.sourceType !== 'public_web' || verified.sourceReference !== item.canonicalUrl ||
        verified.stage !== 'researched' || verified.suppressed ||
        !evidence || evidence.requestedUrl !== item.canonicalUrl || evidence.httpStatus !== 200 ||
        !retrievedUrl || retrievedUrl.protocol !== 'https:' || retrievedUrl.username || retrievedUrl.password ||
        retrievedUrl.hash || retrievedUrl.hostname !== requestedUrl.hostname ||
        (retrievedUrl.port && retrievedUrl.port !== '443') || retrievedUrl.href !== evidence.retrievedUrl ||
        !/^[a-f0-9]{64}$/.test(evidence.contentSha256) ||
        !Number.isSafeInteger(evidence.bytesReceived) || evidence.bytesReceived < 1 ||
        evidence.bytesReceived > 1_048_576 ||
        !Number.isSafeInteger(evidence.redirectsFollowed) || evidence.redirectsFollowed < 0 || evidence.redirectsFollowed > 3 ||
        typeof evidence.extractedSummary !== 'string' || evidence.extractedSummary.trim().length < 12 || evidence.extractedSummary.length > 1800 ||
        !observedAt || observedAt !== evidence.observedAt ||
        new Date(verified.sourceObservedAt).toISOString() !== evidence.observedAt ||
        !verified.evidenceSummary.includes(evidence.contentSha256) ||
        !verified.evidenceSummary.includes(evidence.extractedSummary)) {
      throw new Error('RETRIEVAL_EVIDENCE_VERIFICATION_FAILED: persisted prospect does not match retrieved evidence.');
    }
    await tx(this.pool, async client => {
      const locked = await client.query<Record<string,unknown>>(
        `SELECT attempt_count FROM jerry_gsc_seo_prospect_refresh_jobs
          WHERE owner_uid=$1 AND job_id=$2 AND status='claimed' AND lease_owner=$3
            AND attempt_count=$4 AND lease_expires_at>now() FOR UPDATE`,
        [this.ownerUid,item.jobId,item.leaseOwner,item.attemptCount]);
      if (!locked.rows[0]) throw new Error('REFRESH_LEASE_LOST: cannot complete an expired or reassigned job.');
      await client.query(
        `INSERT INTO jerry_gsc_seo_prospect_retrieval_evidence
          (evidence_id,owner_uid,prospect_id,job_id,attempt_number,requested_url,retrieved_url,http_status,
           observed_at,bytes_received,content_sha256,extracted_summary,redirects_followed,verification_status,verified_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,200,$8,$9,$10,$11,$12,'verified',now())`,
        [randomUUID(),this.ownerUid,item.prospectId,item.jobId,item.attemptCount,evidence.requestedUrl,
         evidence.retrievedUrl,evidence.observedAt,evidence.bytesReceived,evidence.contentSha256,
         evidence.extractedSummary,evidence.redirectsFollowed]);
      const stored = await client.query<Record<string,unknown>>(
        `SELECT requested_url,retrieved_url,http_status,observed_at,bytes_received,content_sha256,
                extracted_summary,redirects_followed,verification_status
           FROM jerry_gsc_seo_prospect_retrieval_evidence
          WHERE owner_uid=$1 AND job_id=$2 AND attempt_number=$3 FOR SHARE`,
        [this.ownerUid,item.jobId,item.attemptCount]);
      const storedRow=stored.rows[0];
      if (!storedRow ||
          storedRow.requested_url!==evidence.requestedUrl ||
          storedRow.retrieved_url!==evidence.retrievedUrl ||
          Number(storedRow.http_status)!==200 ||
          new Date(String(storedRow.observed_at)).toISOString()!==evidence.observedAt ||
          Number(storedRow.bytes_received)!==evidence.bytesReceived ||
          String(storedRow.content_sha256).trim()!==evidence.contentSha256 ||
          storedRow.extracted_summary!==evidence.extractedSummary ||
          Number(storedRow.redirects_followed)!==evidence.redirectsFollowed ||
          storedRow.verification_status!=='verified') {
        throw new Error('DURABLE_EVIDENCE_READBACK_FAILED: persisted retrieval evidence does not match the verified crawl result.');
      }
      await client.query(
        `UPDATE jerry_gsc_seo_prospect_refresh_jobs SET status='completed',lease_owner=NULL,
          lease_expires_at=NULL,completed_at=now(),updated_at=now(),last_error=NULL
          WHERE owner_uid=$1 AND job_id=$2`,[this.ownerUid,item.jobId]);
      await client.query(
        `INSERT INTO jerry_gsc_seo_prospect_refresh_events(event_id,owner_uid,job_id,event_type,details)
         VALUES($1,$2,$3,'verified',$4::jsonb),($5,$2,$3,'retrieved',$6::jsonb)`,
        [randomUUID(),this.ownerUid,item.jobId,JSON.stringify({attempt:item.attemptCount,contentSha256:evidence.contentSha256}),
         randomUUID(),JSON.stringify({httpStatus:200,bytesReceived:evidence.bytesReceived})]);
    });
  }

  async block(item: ClaimedGscSeoRefreshJob, reason: string): Promise<boolean> {
    if (item.ownerUid !== this.ownerUid) return false;
    const message=required(reason,'block reason',500);
    return tx(this.pool, async client => {
      const updated=await client.query(
        `UPDATE jerry_gsc_seo_prospect_refresh_jobs SET status='blocked',lease_owner=NULL,
          lease_expires_at=NULL,last_error=$1,updated_at=now()
          WHERE owner_uid=$2 AND job_id=$3 AND status='claimed' AND lease_owner=$4
            AND attempt_count=$5 AND lease_expires_at>now() RETURNING job_id`,
        [message,this.ownerUid,item.jobId,item.leaseOwner,item.attemptCount]);
      if (!updated.rows.length) return false;
      await client.query(
        `INSERT INTO jerry_gsc_seo_prospect_refresh_events(event_id,owner_uid,job_id,event_type,details)
         VALUES($1,$2,$3,'blocked',$4::jsonb)`,
        [randomUUID(),this.ownerUid,item.jobId,JSON.stringify({attempt:item.attemptCount,reason:message})]);
      return true;
    });
  }

  async fail(item: ClaimedGscSeoRefreshJob, error: unknown, retryable = true): Promise<'retry_wait'|'failed'|'stale'> {
    if (item.ownerUid !== this.ownerUid) return 'stale';
    const message=(error instanceof Error?error.message:String(error)).replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,1000);
    return tx(this.pool, async client => {
      const locked=await client.query<Record<string,unknown>>(
        `SELECT attempt_count,max_attempts FROM jerry_gsc_seo_prospect_refresh_jobs
          WHERE owner_uid=$1 AND job_id=$2 AND status='claimed' AND lease_owner=$3
            AND attempt_count=$4 AND lease_expires_at>now() FOR UPDATE`,
        [this.ownerUid,item.jobId,item.leaseOwner,item.attemptCount]);
      if (!locked.rows[0]) return 'stale';
      const row=locked.rows[0];
      const attemptCount=Number(row.attempt_count);
      const maxAttempts=Number(row.max_attempts);
      const canRetry=durableTaskCanRetry(retryable,attemptCount,maxAttempts);
      if (canRetry) {
        const delay=durableTaskRetryDelaySeconds(attemptCount);
        await client.query(
          `UPDATE jerry_gsc_seo_prospect_refresh_jobs SET status='retry_wait',available_at=now()+($1::int*interval '1 second'),
             lease_owner=NULL,lease_expires_at=NULL,last_error=$2,updated_at=now()
            WHERE owner_uid=$3 AND job_id=$4`,[delay,message,this.ownerUid,item.jobId]);
        await client.query(
          `INSERT INTO jerry_gsc_seo_prospect_refresh_events(event_id,owner_uid,job_id,event_type,details)
           VALUES($1,$2,$3,'retry_scheduled',$4::jsonb)`,
          [randomUUID(),this.ownerUid,item.jobId,JSON.stringify({attempt:item.attemptCount,delaySeconds:delay,error:message})]);
        return 'retry_wait';
      }
      await client.query(
        `UPDATE jerry_gsc_seo_prospect_refresh_jobs SET status='failed',lease_owner=NULL,lease_expires_at=NULL,
          last_error=$1,updated_at=now() WHERE owner_uid=$2 AND job_id=$3`,[message,this.ownerUid,item.jobId]);
      await client.query(
        `INSERT INTO jerry_gsc_seo_prospect_refresh_events(event_id,owner_uid,job_id,event_type,details)
         VALUES($1,$2,$3,'failed',$4::jsonb)`,
        [randomUUID(),this.ownerUid,item.jobId,JSON.stringify({attempt:item.attemptCount,error:message})]);
      return 'failed';
    });
  }
}
