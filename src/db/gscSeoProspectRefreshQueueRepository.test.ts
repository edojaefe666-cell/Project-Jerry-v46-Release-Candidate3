import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgresGscSeoProspectRefreshQueue } from './gscSeoProspectRefreshQueueRepository.ts';

function fakePool(handler?: (sql:string,values?:unknown[])=>unknown[]) {
  const calls:{sql:string;values?:unknown[]}[]=[];
  const client={
    async query<Row=Record<string,unknown>>(sql:string,values?:unknown[]) {
      calls.push({sql,values});
      const rows=(handler?.(sql,values) ?? []) as Row[];
      return {rows,rowCount:rows.length};
    },
    release() {}
  };
  return {pool:{async connect(){return client;}},calls};
}
const base={prospectId:'prospect-1',approvalId:'approval_123456',canonicalUrl:'https://example.com/pricing',idempotencyKey:'refresh-key-0001'};

test('enqueue is owner-scoped, stores a request hash and emits an audit event',async()=>{
  const h=fakePool(sql=>sql.includes('RETURNING job_id,status')?[{job_id:'job-1',status:'queued'}]:[]);
  const q=new PostgresGscSeoProspectRefreshQueue(h.pool,'owner-1');
  const result=await q.enqueue(base);
  assert.equal(result.status,'queued');
  assert.equal(result.created,true);
  assert.match(result.jobId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  const insert=h.calls.find(x=>/INSERT INTO jerry_gsc_seo_prospect_refresh_jobs/.test(x.sql));
  const audit=h.calls.find(x=>/INSERT INTO jerry_gsc_seo_prospect_refresh_events/.test(x.sql));
  assert.ok(insert);
  assert.ok(audit);
  assert.equal(insert.values?.[0],result.jobId);
  assert.match(insert.sql,/owner_uid.*idempotency_key.*request_hash/s);
  assert.equal(insert.values?.[1],'owner-1');
  assert.equal(audit.values?.[2],result.jobId);
});

test('enqueue returns existing job for same key and request but rejects changed request hash',async()=>{
  let existing:{job_id:string;status:string;request_hash:string}|null=null;
  const h=fakePool((sql,values)=>{
    if (sql.includes('INSERT INTO jerry_gsc_seo_prospect_refresh_jobs')) {
      if (existing) return [];
      existing={job_id:String(values?.[0]),status:'queued',request_hash:String(values?.[6])};
      return [{job_id:existing.job_id,status:existing.status}];
    }
    if (sql.includes('SELECT job_id,status,request_hash')) return existing?[existing]:[];
    return [];
  });
  const q=new PostgresGscSeoProspectRefreshQueue(h.pool,'owner-1');
  const created=await q.enqueue(base);
  assert.equal(created.created,true);
  const replay=await q.enqueue(base);
  assert.deepEqual(replay,{jobId:created.jobId,status:'queued',created:false});
  await assert.rejects(
    ()=>q.enqueue({...base,canonicalUrl:'https://example.com/other'}),
    /IDEMPOTENCY_CONFLICT/
  );
});

test('claim uses owner-scoped SKIP LOCKED selection and increments bounded attempts',async()=>{
  const row={job_id:'job-1',owner_uid:'owner-1',prospect_id:'prospect-1',approval_id:'approval_123456',
    canonical_url:base.canonicalUrl,request_hash:'a'.repeat(64),attempt_count:1,max_attempts:3,lease_owner:'worker-1'};
  const h=fakePool(sql=>sql.includes('RETURNING *')?[row]:sql.includes('SELECT * FROM jerry_gsc_seo_prospect_refresh_jobs')?[{...row,status:'queued'}]:[]);
  const q=new PostgresGscSeoProspectRefreshQueue(h.pool,'owner-1');
  const claimed=await q.claimNext('worker-1');
  assert.equal(claimed?.jobId,'job-1');
  assert.equal(claimed?.attemptCount,1);
  assert.ok(h.calls.some(x=>/FOR UPDATE SKIP LOCKED/.test(x.sql)));
  assert.ok(h.calls.every(x=>!x.values || !x.values.includes('other-owner')));
});

test('heartbeat and retry transitions are fenced by owner, worker, attempt and lease',async()=>{
  const h=fakePool(sql=>sql.includes('RETURNING job_id')?[{job_id:'job-1'}]:sql.includes('SELECT attempt_count,max_attempts')?[{attempt_count:1,max_attempts:3}]:[]);
  const q=new PostgresGscSeoProspectRefreshQueue(h.pool,'owner-1');
  const item={jobId:'job-1',ownerUid:'owner-1',prospectId:'prospect-1',approvalId:'approval_123456',
    canonicalUrl:base.canonicalUrl,requestHash:'a'.repeat(64),attemptCount:1,maxAttempts:3,leaseOwner:'worker-1'};
  assert.equal(await q.heartbeat(item),true);
  assert.equal(await q.fail(item,new Error('temporary network failure')),'retry_wait');
  const retryUpdate=h.calls.find(x=>/available_at=now\(\)/.test(x.sql));
  assert.ok(retryUpdate);
  assert.equal(retryUpdate.values?.[0],5);
  const retryEvent=h.calls.find(x=>/event_type,details/.test(x.sql) && x.values?.[2]==='job-1');
  assert.ok(retryEvent);
  assert.match(String(retryEvent.values?.[3]),/"delaySeconds":5/);
  assert.ok(h.calls.some(x=>/attempt_count=\$4 AND lease_expires_at>now\(\)/.test(x.sql)));
});

test('completion refuses evidence that does not match independently read-back prospect',async()=>{
  const h=fakePool(sql=>sql.includes('SELECT attempt_count FROM')?[{attempt_count:1}]:sql.includes('SELECT requested_url,retrieved_url')?[{requested_url:base.canonicalUrl,retrieved_url:base.canonicalUrl,http_status:200,observed_at:'2026-12-21T12:00:00.000Z',bytes_received:64,content_sha256:'a'.repeat(64),extracted_summary:'Pricing and plans for growing teams.',redirects_followed:0,verification_status:'verified'}]:[]);
  const q=new PostgresGscSeoProspectRefreshQueue(h.pool,'owner-1');
  const item={jobId:'job-1',ownerUid:'owner-1',prospectId:'prospect-1',approvalId:'approval_123456',
    canonicalUrl:base.canonicalUrl,requestHash:'a'.repeat(64),attemptCount:1,maxAttempts:3,leaseOwner:'worker-1'};
  const evidence={requestedUrl:base.canonicalUrl,retrievedUrl:base.canonicalUrl,httpStatus:200 as const,
    observedAt:'2026-12-21T12:00:00.000Z',bytesReceived:64,contentSha256:'a'.repeat(64),
    extractedSummary:'Pricing and plans for growing teams.',redirectsFollowed:0};
  const verified={id:'prospect-1',sourceType:'public_web',sourceReference:'https://example.com/other',
    sourceObservedAt:evidence.observedAt,evidenceSummary:'a'.repeat(64),stage:'researched',
    contactPermissionStatus:'unknown',suppressed:false};
  await assert.rejects(()=>q.complete(item,evidence,verified),/RETRIEVAL_EVIDENCE_VERIFICATION_FAILED/);
  assert.equal(h.calls.length,0);
});

test('invalid URLs, idempotency keys and retry limits fail before database access',async()=>{
  const h=fakePool();
  const q=new PostgresGscSeoProspectRefreshQueue(h.pool,'owner-1');
  await assert.rejects(()=>q.enqueue({...base,canonicalUrl:'http://example.com'}));
  await assert.rejects(()=>q.enqueue({...base,idempotencyKey:'x'}));
  await assert.rejects(()=>q.enqueue({...base,maxAttempts:9}));
  assert.equal(h.calls.length,0);
});

test('completion atomically stores verified evidence and marks the job complete',async()=>{
  const hash='a'.repeat(64);
  const summary='Pricing and plans for growing teams.';
  const evidence={requestedUrl:base.canonicalUrl,retrievedUrl:base.canonicalUrl,httpStatus:200 as const,
    observedAt:'2026-12-21T12:00:00.000Z',bytesReceived:64,contentSha256:hash,
    extractedSummary:summary,redirectsFollowed:0};
  const stored={requested_url:evidence.requestedUrl,retrieved_url:evidence.retrievedUrl,http_status:200,
    observed_at:evidence.observedAt,bytes_received:evidence.bytesReceived,content_sha256:hash,
    extracted_summary:summary,redirects_followed:0,verification_status:'verified'};
  const h=fakePool(sql=>sql.includes('SELECT attempt_count FROM')?[{attempt_count:1}]:
    sql.includes('SELECT requested_url,retrieved_url')?[stored]:[]);
  const q=new PostgresGscSeoProspectRefreshQueue(h.pool,'owner-1');
  const item={jobId:'job-1',ownerUid:'owner-1',prospectId:'prospect-1',approvalId:'approval_123456',
    canonicalUrl:base.canonicalUrl,requestHash:'a'.repeat(64),attemptCount:1,maxAttempts:3,leaseOwner:'worker-1'};
  const verified={id:'prospect-1',sourceType:'public_web',sourceReference:base.canonicalUrl,
    sourceObservedAt:evidence.observedAt,evidenceSummary:`SHA-256 ${hash}. Extracted page text: ${summary}`,
    stage:'researched',contactPermissionStatus:'unknown',suppressed:false};
  await q.complete(item,evidence,verified);
  assert.ok(h.calls.some(x=>/INSERT INTO jerry_gsc_seo_prospect_retrieval_evidence/.test(x.sql)));
  assert.ok(h.calls.some(x=>/SELECT requested_url,retrieved_url/.test(x.sql)));
  assert.ok(h.calls.some(x=>/SET status='completed'/.test(x.sql)));
  assert.ok(h.calls.some(x=>/event_type,details/.test(x.sql)));
});

test('terminal failure after retry limit is audited and does not schedule another retry',async()=>{
  const h=fakePool(sql=>sql.includes('SELECT attempt_count,max_attempts')?[{attempt_count:3,max_attempts:3}]:[]);
  const q=new PostgresGscSeoProspectRefreshQueue(h.pool,'owner-1');
  const item={jobId:'job-1',ownerUid:'owner-1',prospectId:'prospect-1',approvalId:'approval_123456',
    canonicalUrl:base.canonicalUrl,requestHash:'a'.repeat(64),attemptCount:3,maxAttempts:3,leaseOwner:'worker-1'};
  assert.equal(await q.fail(item,new Error('network timeout')),'failed');
  assert.ok(h.calls.some(x=>/SET status='failed'/.test(x.sql)));
  assert.ok(h.calls.some(x=>/event_type,details/.test(x.sql)));
});

test('completion rolls back if the durable evidence row differs from the retrieved evidence',async()=>{
  const h=fakePool(sql=>sql.includes('SELECT attempt_count FROM')?[{attempt_count:1}]:sql.includes('SELECT requested_url,retrieved_url')?[{
    requested_url:base.canonicalUrl,retrieved_url:base.canonicalUrl,http_status:200,
    observed_at:'2026-12-21T12:00:00.000Z',bytes_received:64,content_sha256:'f'.repeat(64),
    extracted_summary:'Pricing and plans for growing teams.',redirects_followed:0,verification_status:'verified'
  }]:[]);
  const q=new PostgresGscSeoProspectRefreshQueue(h.pool,'owner-1');
  const item={jobId:'job-1',ownerUid:'owner-1',prospectId:'prospect-1',approvalId:'approval_123456',
    canonicalUrl:base.canonicalUrl,requestHash:'a'.repeat(64),attemptCount:1,maxAttempts:3,leaseOwner:'worker-1'};
  const summary='Pricing and plans for growing teams.';
  const hash='a'.repeat(64);
  const evidence={requestedUrl:base.canonicalUrl,retrievedUrl:base.canonicalUrl,httpStatus:200 as const,
    observedAt:'2026-12-21T12:00:00.000Z',bytesReceived:64,contentSha256:hash,
    extractedSummary:summary,redirectsFollowed:0};
  const verified={id:'prospect-1',sourceType:'public_web',sourceReference:base.canonicalUrl,
    sourceObservedAt:evidence.observedAt,evidenceSummary:`SHA-256 ${hash}. Extracted page text: ${summary}`,
    stage:'researched',contactPermissionStatus:'unknown',suppressed:false};
  await assert.rejects(()=>q.complete(item,evidence,verified),/DURABLE_EVIDENCE_READBACK_FAILED/);
  assert.ok(h.calls.some(x=>x.sql==='ROLLBACK'));
  assert.ok(!h.calls.some(x=>/SET status='completed'/.test(x.sql)));
});

test('expired final lease is moved to failed and receives an immutable failure event',async()=>{
  const h=fakePool(sql=>sql.includes('RETURNING job_id,attempt_count')?[{job_id:'expired-job',attempt_count:3}]:[]);
  const q=new PostgresGscSeoProspectRefreshQueue(h.pool,'owner-1');
  assert.equal(await q.claimNext('worker-2'),null);
  assert.ok(h.calls.some(x=>/status='failed'.*lease_owner=NULL/s.test(x.sql)));
  assert.ok(h.calls.some(x=>/event_type,details/.test(x.sql) && x.values?.[2]==='expired-job'));
});
