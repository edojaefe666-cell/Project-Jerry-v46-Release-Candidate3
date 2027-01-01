import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { appendIncomeOpportunityQualificationCandidate, readIncomeOpportunityQualificationCandidates } from './incomeOpportunityQualificationStore.ts';
import { upsertIncomeOpportunity } from './incomeOpportunityStore.ts';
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
