import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { createPool } from './index.ts';
type Queryable = { query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }> };
const pool:Pool=createPool();
export interface ResearchRefreshAuthorizationScope {
 ownerUid:string; jobId:string; reviewId:string; topic:string;
 maxCostMicros:number; maxOperations:number; allowedProviderIds:string[];
 expiresAt:string;
}
export interface ConsumedResearchRefreshAuthorization extends ResearchRefreshAuthorizationScope {
 id:string; consumedAt:string;
}
function owner(value:string):string{const v=value.trim();if(!v||v.length>256)throw new Error('Authorization owner is invalid.');return v;}
function uuid(value:string):string{if(!/^[0-9a-f-]{36}$/i.test(value))throw new Error('Authorization job ID is invalid.');return value;}
function topicHash(topic:string):string{return createHash('sha256').update(topic.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()).digest('hex');}
function validate(input:ResearchRefreshAuthorizationScope):void{
 if(!input.reviewId.trim()||input.reviewId.length>160||!input.topic.trim()||input.topic.length>240||
 !Number.isSafeInteger(input.maxCostMicros)||input.maxCostMicros<0||input.maxCostMicros>1_000_000_000_000||
 !Number.isSafeInteger(input.maxOperations)||input.maxOperations<3||input.maxOperations>20||
 !Array.isArray(input.allowedProviderIds)||input.allowedProviderIds.length<1||input.allowedProviderIds.length>10||
 input.allowedProviderIds.some(x=>typeof x!=='string'||! /^[a-z0-9][a-z0-9._:-]{0,79}$/i.test(x))||
 new Set(input.allowedProviderIds).size!==input.allowedProviderIds.length)throw new Error('Research refresh authorization scope is invalid.');
 const expiry=new Date(input.expiresAt);
 if(Number.isNaN(expiry.getTime())||expiry.getTime()<=Date.now()||expiry.getTime()>Date.now()+24*60*60*1000)throw new Error('Authorization expiry must be within the next 24 hours.');
}
export async function createResearchRefreshAuthorization(input:ResearchRefreshAuthorizationScope,q:Queryable=pool):Promise<{id:string;createdAt:string}>{
 const o=owner(input.ownerUid);uuid(input.jobId);validate(input);
 const id=randomUUID();
 const result=await q.query(`INSERT INTO jerry_research_refresh_authorizations
 (id,owner_uid,job_id,review_id,topic_sha256,max_cost_micros,max_operations,allowed_provider_ids,expires_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
 ON CONFLICT(owner_uid,job_id) DO UPDATE SET
 id=EXCLUDED.id,review_id=EXCLUDED.review_id,topic_sha256=EXCLUDED.topic_sha256,
 max_cost_micros=EXCLUDED.max_cost_micros,max_operations=EXCLUDED.max_operations,
 allowed_provider_ids=EXCLUDED.allowed_provider_ids,expires_at=EXCLUDED.expires_at,
 status='active',reserved_cost_micros=0,reserved_operations=0,
 consumed_at=NULL,revoked_at=NULL,created_at=now()
 WHERE jerry_research_refresh_authorizations.status IN ('revoked','consumed')
 OR (jerry_research_refresh_authorizations.status='active' AND jerry_research_refresh_authorizations.expires_at<=now())
 RETURNING id,created_at`,
 [id,o,input.jobId,input.reviewId,topicHash(input.topic),input.maxCostMicros,input.maxOperations,
 JSON.stringify([...input.allowedProviderIds].sort()),new Date(input.expiresAt).toISOString()]);
 if(!result.rows[0])throw new Error('An authorization already exists for this owner and refresh job; revoke it before replacing.');
 return {id:String(result.rows[0].id),createdAt:new Date(result.rows[0].created_at).toISOString()};
}
/** Atomic one-time consumption, bound to exact owner, job, review and normalized topic. */
export async function consumeResearchRefreshAuthorization(input:{ownerUid:string;jobId:string;reviewId:string;topic:string},q:Queryable=pool):Promise<ConsumedResearchRefreshAuthorization|null>{
 const result=await q.query(`UPDATE jerry_research_refresh_authorizations
 SET status='consumed',consumed_at=COALESCE(consumed_at,now())
 WHERE owner_uid=$1 AND job_id=$2 AND review_id=$3 AND topic_sha256=$4
 AND status IN ('active','consumed') AND expires_at>now()
 RETURNING id,owner_uid,job_id,review_id,max_cost_micros,max_operations,allowed_provider_ids,expires_at,consumed_at`,
 [owner(input.ownerUid),uuid(input.jobId),input.reviewId,topicHash(input.topic)]);
 const row=result.rows[0];if(!row)return null;
 const allowed=row.allowed_provider_ids as unknown;
 if(!Array.isArray(allowed)||allowed.some(x=>typeof x!=='string'))throw new Error('Stored provider authorization scope is malformed.');
 return {id:String(row.id),ownerUid:String(row.owner_uid),jobId:String(row.job_id),reviewId:String(row.review_id),
 topic:input.topic,maxCostMicros:Number(row.max_cost_micros),maxOperations:Number(row.max_operations),
 allowedProviderIds:allowed as string[],expiresAt:new Date(row.expires_at).toISOString(),
 consumedAt:new Date(row.consumed_at).toISOString()};
}
export async function revokeResearchRefreshAuthorization(input:{ownerUid:string;jobId:string},q:Queryable=pool):Promise<boolean>{
 const result=await q.query(`UPDATE jerry_research_refresh_authorizations SET status='revoked',revoked_at=now()
 WHERE owner_uid=$1 AND job_id=$2 AND status IN ('active','consumed') RETURNING id`,[owner(input.ownerUid),uuid(input.jobId)]);
 return result.rows.length===1;
}

/**
 * Reserve one provider operation before making its external call. The caller
 * must supply a conservative cost estimate in USD micros; zero is valid only
 * for a genuinely no-charge provider operation. Reservation is atomic and
 * rejects providers or costs outside the consumed owner grant.
 */
export async function reserveAuthorizedResearchRefreshOperation(input:{
 authorizationId:string;ownerUid:string;jobId:string;providerId:string;estimatedCostMicros:number;
},q:Queryable=pool):Promise<{reservedCostMicros:number;reservedOperations:number}|null>{
 if(!/^[0-9a-f-]{36}$/i.test(input.authorizationId)||! /^[a-z0-9][a-z0-9._:-]{0,79}$/i.test(input.providerId)||
 !Number.isSafeInteger(input.estimatedCostMicros)||input.estimatedCostMicros<0||input.estimatedCostMicros>1_000_000_000_000)
 throw new Error('Provider operation reservation is invalid.');
 const result=await q.query(`UPDATE jerry_research_refresh_authorizations
 SET reserved_cost_micros=reserved_cost_micros+$5,reserved_operations=reserved_operations+1
 WHERE id=$1 AND owner_uid=$2 AND job_id=$3 AND status='consumed' AND expires_at>now()
 AND allowed_provider_ids ? $4
 AND reserved_operations<max_operations
 AND reserved_cost_micros <= max_cost_micros-$5
 RETURNING reserved_cost_micros,reserved_operations`,
 [input.authorizationId,owner(input.ownerUid),uuid(input.jobId),input.providerId,input.estimatedCostMicros]);
 const row=result.rows[0];return row?{reservedCostMicros:Number(row.reserved_cost_micros),reservedOperations:Number(row.reserved_operations)}:null;
}

/**
 * Lock the queued job while creating its grant. This closes the race where a
 * worker could claim a job between a separate status read and grant insertion.
 */
export async function createAuthorizationForQueuedResearchRefreshJob(input:Omit<ResearchRefreshAuthorizationScope,'reviewId'|'topic'>,database:Pool=pool):Promise<{
 id:string;createdAt:string;job:{id:string;reviewId:string;topic:string};
}>{
 const client=await database.connect();
 try{
  await client.query('BEGIN');
  const selected=await client.query(`SELECT id,review_id,topic,status FROM jerry_research_refresh_jobs
   WHERE owner_uid=$1 AND id=$2 FOR UPDATE`,[owner(input.ownerUid),uuid(input.jobId)]);
  const job=selected.rows[0];
  if(!job)throw new Error('Research refresh job was not found in this owner workspace.');
  if(job.status!=='queued')throw new Error('Only a queued research refresh job can receive authorization.');
  const authorization=await createResearchRefreshAuthorization({...input,reviewId:String(job.review_id),topic:String(job.topic)},client);
  await client.query('COMMIT');
  return { ...authorization, job:{id:String(job.id),reviewId:String(job.review_id),topic:String(job.topic)} };
 }catch(error){
  await client.query('ROLLBACK').catch(()=>undefined);
  throw error;
 }finally{client.release();}
}
