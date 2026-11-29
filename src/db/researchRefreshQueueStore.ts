import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { createPool } from './index.ts';
type Queryable = Pick<Pool, 'query'>;
const pool: Pool = createPool();
export type ResearchRefreshJobStatus = 'queued' | 'leased' | 'succeeded' | 'failed' | 'cancelled';
export interface ResearchRefreshJob { id:string; ownerUid:string; reviewId:string; topic:string; idempotencyKey:string; status:ResearchRefreshJobStatus; attemptCount:number; maxAttempts:number; availableAt:string; leaseUntil:string|null; lastError:string|null; createdAt:string; updatedAt:string; }
export interface ClaimedResearchRefreshJob extends ResearchRefreshJob { leaseToken: string; }
type JobRow = { id:string;owner_uid:string;review_id:string;topic:string;idempotency_key:string;status:ResearchRefreshJobStatus;attempt_count:number;max_attempts:number;available_at:Date|string;lease_token:string|null;lease_until:Date|string|null;last_error:string|null;created_at:Date|string;updated_at:Date|string };
function mapJob(r:JobRow):ResearchRefreshJob{return {id:r.id,ownerUid:r.owner_uid,reviewId:r.review_id,topic:r.topic,idempotencyKey:r.idempotency_key,status:r.status,attemptCount:Number(r.attempt_count),maxAttempts:Number(r.max_attempts),availableAt:new Date(r.available_at).toISOString(),leaseUntil:r.lease_until?new Date(r.lease_until).toISOString():null,lastError:r.last_error,createdAt:new Date(r.created_at).toISOString(),updatedAt:new Date(r.updated_at).toISOString()};}
function owner(v:string):string{const x=v.trim();if(!x||x.length>256)throw new Error('Research refresh queue owner is invalid.');return x;}
function jobId(v:string):string{if(!/^[0-9a-f-]{36}$/i.test(v))throw new Error('Research refresh job id is invalid.');return v;}
export async function enqueueResearchRefreshJob(i:{ownerUid:string;reviewId:string;topic:string;idempotencyKey:string;maxAttempts?:number;availableAt?:string},q:Queryable=pool):Promise<{job:ResearchRefreshJob;created:boolean}>{
 const o=owner(i.ownerUid),review=i.reviewId.trim(),topic=i.topic.trim(),key=i.idempotencyKey.trim(),max=i.maxAttempts??4,at=i.availableAt?new Date(i.availableAt):new Date();
 if(!review||review.length>160||!topic||topic.length>240||!/^research-refresh-[a-f0-9]{64}$/.test(key)||!Number.isSafeInteger(max)||max<1||max>10||Number.isNaN(at.getTime()))throw new Error('Research refresh queue job input is invalid.');
 const id=randomUUID();
 const inserted=await q.query('INSERT INTO jerry_research_refresh_jobs(id,owner_uid,review_id,topic,idempotency_key,max_attempts,available_at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(owner_uid,idempotency_key) DO NOTHING RETURNING *',[id,o,review,topic,key,max,at.toISOString()]);
 if(inserted.rows[0])return {job:mapJob(inserted.rows[0] as JobRow),created:true};
 const found=await q.query('SELECT * FROM jerry_research_refresh_jobs WHERE owner_uid=$1 AND idempotency_key=$2 LIMIT 1',[o,key]);const row=found.rows[0] as JobRow|undefined;
 if(!row||row.review_id!==review||row.topic!==topic||Number(row.max_attempts)!==max)throw new Error('Research refresh idempotency key collides with a different job payload.');
 return {job:mapJob(row),created:false};
}
export async function claimResearchRefreshJob(i:{ownerUid:string;workerEnabled:boolean;emergencyStopActive:boolean;leaseMs?:number;leaseToken?:string},q:Queryable=pool):Promise<ClaimedResearchRefreshJob|null>{
 const o=owner(i.ownerUid),ms=i.leaseMs??60000,token=i.leaseToken??randomUUID();
 if(i.workerEnabled!==true||i.emergencyStopActive!==false)throw new Error('Research refresh worker is disabled or emergency stop is active.');
 if(!Number.isSafeInteger(ms)||ms<5000||ms>300000||!/^[0-9a-f-]{36}$/i.test(token))throw new Error('Research refresh lease configuration is invalid.');
 const sql=['WITH expired AS (UPDATE jerry_research_refresh_jobs SET status=CASE WHEN attempt_count>=max_attempts THEN \'failed\' ELSE \'queued\' END, lease_token=NULL, lease_until=NULL, completed_at=CASE WHEN attempt_count>=max_attempts THEN now() ELSE NULL END, available_at=CASE WHEN attempt_count>=max_attempts THEN available_at ELSE now()+(LEAST(3600,((2 ^ GREATEST(0,attempt_count-1))*30)::double precision)*interval \'1 second\') END, last_error=COALESCE(last_error,\'Worker lease expired; safely returned to queue.\'), updated_at=now() WHERE owner_uid=$1 AND status=\'leased\' AND lease_until<=now() RETURNING id),','candidate AS (SELECT id FROM jerry_research_refresh_jobs WHERE owner_uid=$1 AND status=\'queued\' AND available_at<=now() AND attempt_count<max_attempts ORDER BY available_at,created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED)','UPDATE jerry_research_refresh_jobs j SET status=\'leased\',lease_token=$2,lease_until=now()+($3*interval \'1 millisecond\'),attempt_count=j.attempt_count+1,updated_at=now(),completed_at=NULL FROM candidate c WHERE j.id=c.id RETURNING j.*'].join(' ');
 const r=await q.query(sql,[o,token,ms]);if(!r.rows[0])return null;const row=r.rows[0] as JobRow;if(row.lease_token!==token)throw new Error('Research refresh claim did not return its exact lease token.');return {...mapJob(row),leaseToken:token};
}
export async function getResearchRefreshJobForOwner(i:{ownerUid:string;jobId:string},q:Queryable=pool):Promise<ResearchRefreshJob|null>{const r=await q.query('SELECT * FROM jerry_research_refresh_jobs WHERE owner_uid=$1 AND id=$2 LIMIT 1',[owner(i.ownerUid),jobId(i.jobId)]);return r.rows[0]?mapJob(r.rows[0] as JobRow):null;}
export async function getResearchRefreshJobLeaseStateForOwner(i:{ownerUid:string;jobId:string},q:Queryable=pool):Promise<{status:ResearchRefreshJobStatus;leaseToken:string|null}|null>{const r=await q.query('SELECT status,lease_token FROM jerry_research_refresh_jobs WHERE owner_uid=$1 AND id=$2 LIMIT 1',[owner(i.ownerUid),jobId(i.jobId)]);return r.rows[0]?{status:r.rows[0].status as ResearchRefreshJobStatus,leaseToken:r.rows[0].lease_token as string|null}:null;}
export async function renewResearchRefreshLease(i:{ownerUid:string;jobId:string;leaseToken:string;leaseMs?:number},q:Queryable=pool):Promise<boolean>{const ms=i.leaseMs??60000;if(!Number.isSafeInteger(ms)||ms<5000||ms>300000)throw new Error('Research refresh lease duration is invalid.');const r=await q.query("UPDATE jerry_research_refresh_jobs SET lease_until=now()+($4*interval '1 millisecond'),updated_at=now() WHERE owner_uid=$1 AND id=$2 AND status='leased' AND lease_token=$3 AND lease_until>now() RETURNING id",[owner(i.ownerUid),jobId(i.jobId),i.leaseToken,ms]);return r.rows.length===1;}
export async function completeResearchRefreshJob(i:{ownerUid:string;jobId:string;leaseToken:string},q:Queryable=pool):Promise<boolean>{const r=await q.query("UPDATE jerry_research_refresh_jobs SET status='succeeded',lease_token=NULL,lease_until=NULL,completed_at=now(),updated_at=now(),last_error=NULL WHERE owner_uid=$1 AND id=$2 AND status='leased' AND lease_token=$3 AND lease_until>now() RETURNING id",[owner(i.ownerUid),jobId(i.jobId),i.leaseToken]);return r.rows.length===1;}
export async function failResearchRefreshJob(i:{ownerUid:string;jobId:string;leaseToken:string;error:string;retryable:boolean;retryDelayMs?:number},q:Queryable=pool):Promise<'retry_scheduled'|'failed'|'lease_lost'>{const delay=i.retryDelayMs??30000;if(!Number.isSafeInteger(delay)||delay<1000||delay>86400000||typeof i.error!=='string'||!i.error.trim())throw new Error('Research refresh failure details are invalid.');const r=await q.query("UPDATE jerry_research_refresh_jobs SET status=CASE WHEN $4::boolean AND attempt_count<max_attempts THEN 'queued' ELSE 'failed' END,available_at=CASE WHEN $4::boolean AND attempt_count<max_attempts THEN now()+($5*interval '1 millisecond') ELSE available_at END,lease_token=NULL,lease_until=NULL,completed_at=CASE WHEN $4::boolean AND attempt_count<max_attempts THEN NULL ELSE now() END,last_error=left($6,1000),updated_at=now() WHERE owner_uid=$1 AND id=$2 AND status='leased' AND lease_token=$3 AND lease_until>now() RETURNING status",[owner(i.ownerUid),jobId(i.jobId),i.leaseToken,i.retryable,delay,i.error.trim()]);const s=r.rows[0]?.status;return s==='queued'?'retry_scheduled':s==='failed'?'failed':'lease_lost';}
export async function cancelResearchRefreshJob(i:{ownerUid:string;jobId:string},q:Queryable=pool):Promise<boolean>{const r=await q.query("UPDATE jerry_research_refresh_jobs SET status='cancelled',lease_token=NULL,lease_until=NULL,completed_at=now(),updated_at=now() WHERE owner_uid=$1 AND id=$2 AND status IN ('queued','leased') RETURNING id",[owner(i.ownerUid),jobId(i.jobId)]);return r.rows.length===1;}
export async function listResearchRefreshJobsForOwner(i:{ownerUid:string;limit?:number},q:Queryable=pool):Promise<ResearchRefreshJob[]>{const limit=i.limit??50;if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw new Error('Research refresh history limit must be from 1 to 100.');const r=await q.query('SELECT * FROM jerry_research_refresh_jobs WHERE owner_uid=$1 ORDER BY created_at DESC,id DESC LIMIT $2',[owner(i.ownerUid),limit]);return (r.rows as JobRow[]).map(mapJob);}

/** Returns only owners with currently due queued work; never exposes job payloads. */
export async function listDueResearchRefreshOwnerUids(limit = 20, q: Queryable = pool): Promise<string[]> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new Error('Research refresh worker owner batch limit must be from 1 to 100.');
  }
  const result = await q.query(
    "SELECT DISTINCT j.owner_uid FROM jerry_research_refresh_jobs j WHERE j.status='queued' AND j.available_at<=now() AND j.attempt_count<j.max_attempts AND EXISTS (SELECT 1 FROM jerry_research_refresh_authorizations a WHERE a.owner_uid=j.owner_uid AND a.job_id=j.id AND a.review_id=j.review_id AND a.status='active' AND a.expires_at>now()) ORDER BY j.owner_uid LIMIT $1",
    [limit],
  );
  return [...new Set(result.rows.map(row => row.owner_uid).filter((uid): uid is string =>
    typeof uid === 'string' && uid.trim().length > 0 && uid.length <= 256,
  ))].slice(0, limit);
}
