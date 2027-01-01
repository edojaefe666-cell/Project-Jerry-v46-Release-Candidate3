import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { createPool } from './index.ts';
import type { OpportunityTaskPlanItem } from '../lib/opportunityTaskAdapter.ts';
const pool=createPool();
async function withTransaction<T>(work:(client:PoolClient)=>Promise<T>):Promise<T>{
 const client=await pool.connect();try{await client.query('BEGIN');const value=await work(client);await client.query('COMMIT');return value;}
 catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
/** Persist preparation tasks atomically; this function never dispatches them. */
export async function persistOpportunityTaskPlan(ownerUid:string,plan:OpportunityTaskPlanItem[]):Promise<{created:number;deduplicated:number;taskIds:string[]}>{
 const uid=ownerUid.trim();if(!uid||uid.length>256)throw new Error('Authenticated owner is required.');
 if(!Array.isArray(plan)||plan.length<1||plan.length>100)throw new Error('A bounded non-empty task plan is required.');
 for(const item of plan){if(item.ownerUid!==uid)throw new Error('Task plan owner does not match authenticated owner.');
  if(item.requiresOwnerApproval!==false||item.externalSideEffect!==false)throw new Error('Preparation tasks cannot dispatch external side effects.');
  if(!/^[a-f0-9]{64}$/.test(item.idempotencyKey))throw new Error('Task idempotency key is invalid.');}
 return withTransaction(async client=>{
  const owner=await client.query('SELECT id FROM users WHERE uid=$1',[uid]);if(!owner.rowCount)throw new Error('Authenticated owner was not found.');
  const userId=owner.rows[0].id;let created=0,deduplicated=0;const taskIds:string[]=[];
  for(const item of plan){
   const inserted=await client.query(`INSERT INTO jerry_opportunity_tasks
    (id,user_id,opportunity_id,opportunity_type,action,idempotency_key,title,status,blocked_reason,source_urls_json,country_availability_json,upfront_cost_usd,requires_owner_approval,external_side_effect)
    VALUES($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,false,false)
    ON CONFLICT(user_id,idempotency_key) DO NOTHING RETURNING id::text`,
    [randomUUID(),userId,item.opportunityId,item.opportunityType,item.action,item.idempotencyKey,item.title,item.status,item.blockedReason,JSON.stringify(item.sourceUrls),JSON.stringify(item.countryAvailability),item.upfrontCostUsd]);
   let taskId:string;
   if(inserted.rowCount){created++;taskId=inserted.rows[0].id;
    await client.query(`INSERT INTO jerry_opportunity_task_events(user_id,task_id,event_type,event_json) VALUES($1,$2::uuid,'planned',$3::jsonb)`,
     [userId,taskId,JSON.stringify({action:item.action,opportunityId:item.opportunityId})]);
   }else{deduplicated++;
    const existing=await client.query('SELECT id::text,opportunity_id,action,title FROM jerry_opportunity_tasks WHERE user_id=$1 AND idempotency_key=$2',[userId,item.idempotencyKey]);
    if(!existing.rowCount||existing.rows[0].opportunity_id!==item.opportunityId||existing.rows[0].action!==item.action||existing.rows[0].title!==item.title)
     throw new Error('Idempotency key collision with a different task payload; refusing to overwrite.');
    taskId=existing.rows[0].id;
    await client.query(`INSERT INTO jerry_opportunity_task_events(user_id,task_id,event_type,event_json) VALUES($1,$2::uuid,'deduplicated',$3::jsonb)`,
     [userId,taskId,JSON.stringify({action:item.action,opportunityId:item.opportunityId})]);
   }taskIds.push(taskId);
  }return {created,deduplicated,taskIds};
 });
}
export async function listOpportunityTasks(ownerUid:string,limit=50):Promise<Array<Record<string,unknown>>>{
 if(!ownerUid.trim()||!Number.isInteger(limit)||limit<1||limit>100)throw new Error('Owner and task history limit are required.');
 const result=await pool.query(`SELECT t.id::text,t.opportunity_id,t.opportunity_type,t.action,t.title,t.status,t.blocked_reason,t.source_urls_json,t.country_availability_json,t.upfront_cost_usd::text,t.created_at,t.updated_at
 FROM jerry_opportunity_tasks t JOIN users u ON u.id=t.user_id WHERE u.uid=$1 ORDER BY t.created_at DESC LIMIT $2`,[ownerUid.trim(),limit]);
 return result.rows.map(row=>({...row,created_at:new Date(row.created_at).toISOString(),updated_at:new Date(row.updated_at).toISOString()}));
}
