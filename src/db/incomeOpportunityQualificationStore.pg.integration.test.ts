import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { appendIncomeOpportunityQualificationCandidate, readIncomeOpportunityQualificationCandidates } from './incomeOpportunityQualificationStore.ts';
import { upsertIncomeOpportunity, appendIncomeOpportunitySourceCapture, recordIncomeOpportunityOwnerReview } from './incomeOpportunityStore.ts';
import { INCOME_OPPORTUNITY_QUALIFICATION_SCHEMA_VERSION, type PersistedIncomeOpportunityQualificationCandidate } from '../lib/incomeOpportunityQualificationCandidate.ts';
const migrationPath=new URL('../../drizzle/0092_income_opportunity_qualification_candidates.sql',import.meta.url);
const enabled=process.env.JERRY_TASK_EXECUTION_TEST_DATABASE==='1';
test('PostgreSQL qualification candidates enforce owner isolation, current capture and immutability',{skip:!enabled},async()=>{
 const pool=createPool(),ownerA=`qualification-owner-a-${randomUUID()}`,ownerB=`qualification-owner-b-${randomUUID()}`,opportunityUrl='https://example.org/opportunity/qualification-integration',capturedAt='2026-12-26T10:00:00.000Z',captureId=randomUUID(),digest='a'.repeat(64);let opportunityId='';
 try{
  await pool.query('INSERT INTO users(uid,email) VALUES($1,$2),($3,$4)',[ownerA,`${ownerA}@example.invalid`,ownerB,`${ownerB}@example.invalid`]);
  await pool.query(await fs.readFile(migrationPath,'utf8'));
  const opportunity=await upsertIncomeOpportunity({uid:ownerA,channel:'paid_research_and_evaluation',sourceUrl:opportunityUrl,operatorName:'Example operator',listingTitle:'Qualification integration fixture'});opportunityId=opportunity.opportunityId;
  await pool.query(`INSERT INTO jerry_income_opportunity_source_captures(capture_id,owner_uid,opportunity_id,requested_url,final_url,content_sha256,captured_at,capture_json) VALUES($1,$2,$3,$4,$4,$5,$6,$7::jsonb)`,[captureId,ownerA,opportunityId,opportunityUrl,digest,capturedAt,JSON.stringify({sourceTrust:'unknown',claimVerification:'not_performed'})]);
  const qualification={schemaVersion:INCOME_OPPORTUNITY_QUALIFICATION_SCHEMA_VERSION,candidate:{title:'Remote evaluation project',channel:'paid_research_and_evaluation',sourceUrl:opportunityUrl,sourceTitle:'Official opportunity listing',sourceTrust:'unknown',discoveredAt:capturedAt,eligibleCountries:['Worldwide'],evidence:['The official listing describes a remote evaluation opportunity.'],payoutTermsKnown:false,applicationOrContactRequired:true},sourceCapture:{captureId,contentSha256:digest,capturedAt,finalUrl:opportunityUrl},applicantCountryEvidence:{countryCode:'NG',source:'owner_declared',ownerUid:ownerA,declaredAt:capturedAt},verification:{sourceTrust:'unknown',claims:'not_verified',status:'pending_owner_review'}} satisfies PersistedIncomeOpportunityQualificationCandidate;
  const inserted=await appendIncomeOpportunityQualificationCandidate({uid:ownerA,opportunityId,candidateIndex:0,qualification});assert.equal(inserted.inserted,true);
  const duplicate=await appendIncomeOpportunityQualificationCandidate({uid:ownerA,opportunityId,candidateIndex:0,qualification});assert.equal(duplicate.inserted,false);assert.equal(duplicate.qualificationCandidateId,inserted.qualificationCandidateId);
  const visible=await readIncomeOpportunityQualificationCandidates({uid:ownerA,opportunityId});assert.equal(visible.length,1);assert.equal(visible[0].sourceCapture.captureId,captureId);
  assert.deepEqual(await readIncomeOpportunityQualificationCandidates({uid:ownerB,opportunityId}),[],'another owner must not read this candidate');
  await assert.rejects(appendIncomeOpportunityQualificationCandidate({uid:ownerB,opportunityId,candidateIndex:1,qualification:{...qualification,applicantCountryEvidence:{...qualification.applicantCountryEvidence,ownerUid:ownerB}}}),/not found for this owner/);
  await assert.rejects(pool.query('UPDATE jerry_income_opportunity_qualification_candidates SET candidate_json=$1::jsonb WHERE qualification_candidate_id=$2',[JSON.stringify(qualification),inserted.qualificationCandidateId]),/append-only/,'qualification evidence must not be mutable');
  const newerCaptureId=randomUUID();
  await pool.query(`INSERT INTO jerry_income_opportunity_source_captures(capture_id,owner_uid,opportunity_id,requested_url,final_url,content_sha256,captured_at,capture_json) VALUES($1,$2,$3,$4,$4,$5,$6,$7::jsonb)`,[newerCaptureId,ownerA,opportunityId,opportunityUrl,'b'.repeat(64),'2026-12-26T11:00:00.000Z',JSON.stringify({sourceTrust:'unknown',claimVerification:'not_performed'})]);
  assert.deepEqual(await readIncomeOpportunityQualificationCandidates({uid:ownerA,opportunityId}),[],'older capture candidates must not appear in current snapshot');
  await assert.rejects(appendIncomeOpportunityQualificationCandidate({uid:ownerA,opportunityId,candidateIndex:1,qualification}),/latest canonical source capture/);
 }finally{
  const table=await pool.query<{exists:boolean}>("SELECT to_regclass('public.jerry_income_opportunity_qualification_candidates') IS NOT NULL AS exists");
  if(table.rows[0]?.exists){await pool.query('ALTER TABLE jerry_income_opportunity_qualification_candidates DISABLE TRIGGER USER');await pool.query('DELETE FROM jerry_income_opportunity_qualification_candidates WHERE owner_uid IN ($1,$2)',[ownerA,ownerB]);await pool.query('ALTER TABLE jerry_income_opportunity_qualification_candidates ENABLE TRIGGER USER');}
  const captures=await pool.query<{exists:boolean}>("SELECT to_regclass('public.jerry_income_opportunity_source_captures') IS NOT NULL AS exists");
  if(captures.rows[0]?.exists){await pool.query('ALTER TABLE jerry_income_opportunity_source_captures DISABLE TRIGGER USER');await pool.query('DELETE FROM jerry_income_opportunity_source_captures WHERE owner_uid IN ($1,$2)',[ownerA,ownerB]);await pool.query('ALTER TABLE jerry_income_opportunity_source_captures ENABLE TRIGGER USER');}
  await pool.query('DELETE FROM jerry_income_opportunities WHERE owner_uid IN ($1,$2)',[ownerA,ownerB]);await pool.query('DELETE FROM users WHERE uid IN ($1,$2)',[ownerA,ownerB]);
 }
});


test('PostgreSQL owner review waits for source-capture serialization and rejects a superseded capture',{skip:!enabled},async()=>{
 const pool=createPool(),owner=`review-race-owner-${randomUUID()}`,url='https://example.org/opportunity/review-race',opportunityId=randomUUID();
 const oldCaptureId=randomUUID(),newCaptureId=randomUUID(),oldDigest='c'.repeat(64),newDigest='d'.repeat(64);
 const capturedAt='2026-12-26T10:00:00.000Z',newCapturedAt='2026-12-26T11:00:00.000Z';
 const oldCandidate={category:'eligibility',excerpt:'Applicants must be eligible to apply.',startOffset:0,endOffset:40,reviewStatus:'human_verification_required',verificationStatus:'not_verified'};
 const oldCapture={sourceTrust:'unknown',claimVerification:'not_performed',claims:{sourceContentSha256:oldDigest,candidates:[oldCandidate]}};
 const client=await pool.connect();let lockHeld=false;
 try{
  await pool.query('INSERT INTO users(uid,email) VALUES($1,$2)',[owner,`${owner}@example.invalid`]);
  await pool.query(`INSERT INTO jerry_income_opportunities(opportunity_id,owner_uid,channel,canonical_url,source_url,operator_name,listing_title) VALUES($1,$2,'paid_research_and_evaluation',$3,$3,'Example operator','Review race fixture')`,[opportunityId,owner,url]);
  await pool.query(`INSERT INTO jerry_income_opportunity_source_captures(capture_id,owner_uid,opportunity_id,requested_url,final_url,content_sha256,captured_at,capture_json) VALUES($1,$2,$3,$4,$4,$5,$6,$7::jsonb)`,[oldCaptureId,owner,opportunityId,url,oldDigest,capturedAt,JSON.stringify(oldCapture)]);
  await client.query('BEGIN');
  await client.query('SELECT opportunity_id FROM jerry_income_opportunities WHERE owner_uid=$1 AND opportunity_id=$2 FOR UPDATE',[owner,opportunityId]);
  lockHeld=true;
  const review=recordIncomeOpportunityOwnerReview({uid:owner,opportunityId,captureId:oldCaptureId,sourceSha256:oldDigest,candidateIndex:0,decision:'confirmed_by_owner'});
  let waiting=false;
  for(let attempt=0;attempt<100;attempt++){
   const activity=await pool.query(`SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%SELECT opportunity_id FROM jerry_income_opportunities%' AND pid<>pg_backend_pid() LIMIT 1`);
   if(activity.rowCount){waiting=true;break;}
   await new Promise(resolve=>setTimeout(resolve,25));
  }
  assert.equal(waiting,true,'owner review must be blocked on the shared parent opportunity lock');
  await client.query(`INSERT INTO jerry_income_opportunity_source_captures(capture_id,owner_uid,opportunity_id,requested_url,final_url,content_sha256,captured_at,capture_json) VALUES($1,$2,$3,$4,$4,$5,$6,$7::jsonb)`,[newCaptureId,owner,opportunityId,url,newDigest,newCapturedAt,JSON.stringify({sourceTrust:'unknown',claimVerification:'not_performed',claims:{sourceContentSha256:newDigest,candidates:[]}})]);
  await client.query('COMMIT');lockHeld=false;
  await assert.rejects(review,/source capture is missing or stale/);
  const events=await pool.query('SELECT review_event_id FROM jerry_income_opportunity_review_events WHERE owner_uid=$1 AND opportunity_id=$2',[owner,opportunityId]);
  assert.equal(events.rowCount,0,'a stale review must not append an owner decision');
 }finally{
  if(lockHeld) await client.query('ROLLBACK').catch(()=>undefined);
  client.release();
  const reviews=await pool.query("SELECT to_regclass('public.jerry_income_opportunity_review_events') IS NOT NULL AS exists");
  if(reviews.rows[0]?.exists){await pool.query('ALTER TABLE jerry_income_opportunity_review_events DISABLE TRIGGER USER');await pool.query('DELETE FROM jerry_income_opportunity_review_events WHERE owner_uid=$1',[owner]);await pool.query('ALTER TABLE jerry_income_opportunity_review_events ENABLE TRIGGER USER');}
  const captures=await pool.query("SELECT to_regclass('public.jerry_income_opportunity_source_captures') IS NOT NULL AS exists");
  if(captures.rows[0]?.exists){await pool.query('ALTER TABLE jerry_income_opportunity_source_captures DISABLE TRIGGER USER');await pool.query('DELETE FROM jerry_income_opportunity_source_captures WHERE owner_uid=$1',[owner]);await pool.query('ALTER TABLE jerry_income_opportunity_source_captures ENABLE TRIGGER USER');}
  await pool.query('DELETE FROM jerry_income_opportunities WHERE owner_uid=$1',[owner]);
  await pool.query('DELETE FROM users WHERE uid=$1',[owner]);
 }
});
