import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  upsertIncomeOpportunity, appendIncomeOpportunitySourceCapture,
  recordIncomeOpportunityOwnerReview,
} from './incomeOpportunityStore.ts';

test('income opportunity persistence rejects unauthenticated or malformed records before database access', async () => {
  await assert.rejects(upsertIncomeOpportunity({
    uid:'',channel:'freelance_marketplace',sourceUrl:'https://example.org/job',
    operatorName:'Buyer',listingTitle:'Contract',
  }), /Authenticated owner/);
  await assert.rejects(upsertIncomeOpportunity({
    uid:'owner',channel:'unknown' as never,sourceUrl:'https://example.org/job',
    operatorName:'Buyer',listingTitle:'Contract',
  }), /Unsupported/);
  await assert.rejects(upsertIncomeOpportunity({
    uid:'owner',channel:'freelance_marketplace',sourceUrl:'http://example.org/job',
    operatorName:'Buyer',listingTitle:'Contract',
  }), /HTTPS/);
  await assert.rejects(upsertIncomeOpportunity({
    uid:'owner',channel:'freelance_marketplace',sourceUrl:'https://user:pass@example.org/job',
    operatorName:'Buyer',listingTitle:'Contract',
  }), /HTTPS/);
  await assert.rejects(upsertIncomeOpportunity({
    uid:'owner',channel:'freelance_marketplace',sourceUrl:'https://example.org/job',
    operatorName:' ',listingTitle:'Contract',
  }), /Operator name/);
});

test('source capture and owner review require exact persisted evidence and valid identities', async () => {
  const uid='owner';
  const opportunityId=randomUUID();
  const capture = {
    status:'allowlisted_source_and_listing_text_matched',
    requestedUrl:'https://example.org/job',finalUrl:'https://example.org/job',hostname:'example.org',
    operatorNameMatch:true,listingTitleMatch:true,pageTitle:'Contract',contentType:'text/html',
    fetchedAt:new Date().toISOString(),contentSha256:'a'.repeat(64),redirects:0,
    trustBoundary:'owner_configured_domain_allowlist_and_pinned_tls_capture',
    sourceTrust:'unknown',claimVerification:'not_performed',
    claims:{sourceContentSha256:'b'.repeat(64),candidates:[]},
  } as never;
  await assert.rejects(appendIncomeOpportunitySourceCapture({
    uid,opportunityId,capture,
  }), /unverified official-source capture/);
  await assert.rejects(recordIncomeOpportunityOwnerReview({
    uid,opportunityId,captureId:randomUUID(),sourceSha256:'invalid',
    candidateIndex:0,decision:'confirmed_by_owner',
  }), /digest/);
  await assert.rejects(recordIncomeOpportunityOwnerReview({
    uid,opportunityId,captureId:randomUUID(),sourceSha256:'a'.repeat(64),
    candidateIndex:-1,decision:'confirmed_by_owner',
  }), /candidate index/);
  await assert.rejects(recordIncomeOpportunityOwnerReview({
    uid,opportunityId,captureId:randomUUID(),sourceSha256:'a'.repeat(64),
    candidateIndex:0,decision:'automatic' as never,
  }), /Unsupported owner decision/);
  await assert.rejects(recordIncomeOpportunityOwnerReview({
    uid,opportunityId,captureId:randomUUID(),sourceSha256:'a'.repeat(64),
    candidateIndex:0,decision:'confirmed_by_owner',note:'x'.repeat(2001),
  }), /2,000/);
});
