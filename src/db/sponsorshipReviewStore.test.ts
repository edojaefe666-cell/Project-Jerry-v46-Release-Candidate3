import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  createSponsorshipProposalVersion,
  appendSponsorshipReviewEvent,
  listSponsorshipReviewHistory,
  recordVerifiedSponsorshipSettlement,
} from './sponsorshipReviewStore.ts';

test('sponsorship proposal persistence rejects invalid input before database access', async () => {
  await assert.rejects(createSponsorshipProposalVersion({
    uid: '', opportunityId: randomUUID(), proposalText: 'Draft', sourceCheckedAt: new Date().toISOString(),
  }), /Authenticated owner/);
  await assert.rejects(createSponsorshipProposalVersion({
    uid: 'owner', opportunityId: randomUUID(), proposalText: ' ', sourceCheckedAt: new Date().toISOString(),
  }), /Proposal text/);
  await assert.rejects(createSponsorshipProposalVersion({
    uid: 'owner', opportunityId: randomUUID(), proposalText: 'Draft', sourceCheckedAt: 'invalid',
  }), /timestamp/);
  await assert.rejects(appendSponsorshipReviewEvent({
    uid: 'owner', opportunityId: randomUUID(), eventType: 'not-a-real-event' as never,
  }), /Unsupported/);
});

test('sponsorship proposal versions and review history are owner-scoped and append-only', {
  skip: process.env.JERRY_SPONSORSHIP_REVIEW_TEST_DATABASE !== '1'
    ? 'Set JERRY_SPONSORSHIP_REVIEW_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Sponsorship review integration requires a disposable test database.');
  const { createPool } = await import('./index.ts');
  const { getOrCreateUser } = await import('./users.ts');
  const pool = createPool();
  const uid = 'sponsorship-review-test-' + randomUUID();
  const user = await getOrCreateUser(uid, uid + '@example.invalid');
  const opportunityId = randomUUID();
  await pool.query(
    `INSERT INTO sponsorship_opportunities
      (id,user_id,idempotency_key,sponsor_name,program_name,source_url,opportunity_type,status)
     VALUES($1,$2,$3,'Review Test Sponsor','Review Test Program','https://sponsor.example/program','grant','discovered')`,
    [opportunityId,user.id,'review-' + opportunityId],
  );
  const api = await import('./sponsorshipReviewStore.ts');
  const first = await api.createSponsorshipProposalVersion({
    uid,opportunityId,proposalText:'Non-binding draft for owner review.',sourceCheckedAt:new Date().toISOString(),
    fitScore:80,evidence:{ officialSource:true },
  });
  const second = await api.createSponsorshipProposalVersion({
    uid,opportunityId,proposalText:'Revised non-binding draft for owner review.',sourceCheckedAt:new Date().toISOString(),
  });
  assert.equal(first.version,1);
  assert.equal(second.version,2);
  assert.notEqual(first.sha256,second.sha256);
  const eventId = await api.appendSponsorshipReviewEvent({
    uid,opportunityId,eventType:'owner_rejected',proposalVersion:2,details:{ reason:'Test decision' },
  });
  assert.ok(eventId);
  const history = await api.listSponsorshipReviewHistory(uid,opportunityId);
  assert.equal(history.length,3);

  assert.equal((await api.listSponsorshipReviewHistory('different-owner',opportunityId)).length,0);
  const settlementExpected = {
    ownerUid: uid, providerAccountRef: 'test-merchant-account',
    settlementReference: 'settlement-' + opportunityId,
    amountMinorUnits: '25000', currency: 'USD',
  };
  const settlementSource = {
    fetchSettlement: async (reference: string) => ({
      providerAccountRef: 'test-merchant-account', settlementReference: reference,
      status: 'settled' as const, amountMinorUnits: '25000', currency: 'USD',
      settledAt: new Date().toISOString(), providerEvidenceReference: 'provider-test-proof-' + opportunityId,
    }),
  };
  const receipt = await recordVerifiedSponsorshipSettlement({
    opportunityId, expected: settlementExpected, source: settlementSource,
  });
  const replay = await recordVerifiedSponsorshipSettlement({
    opportunityId, expected: settlementExpected, source: settlementSource,
  });
  assert.equal(receipt.replayed, false);
  assert.equal(replay.replayed, true);
  assert.equal(replay.eventId, receipt.eventId);
  const withReceipt = await api.listSponsorshipReviewHistory(uid,opportunityId);
  assert.equal(withReceipt.length,4);
  const receiptEvent = withReceipt.find(event => event.event_type === 'funds_received');
  assert.ok(receiptEvent);
  const receiptDetails = receiptEvent.details_json as { financialEvidence: { ledgerStatus: string; journalStatus: string; reconciliationStatus: string } };
  assert.equal(receiptDetails.financialEvidence.ledgerStatus,'not_posted');
  assert.equal(receiptDetails.financialEvidence.journalStatus,'not_posted');
  assert.equal(receiptDetails.financialEvidence.reconciliationStatus,'not_reconciled');
  await assert.rejects(
    pool.query('UPDATE jerry_sponsorship_proposal_versions SET proposal_text=$1 WHERE user_id=$2 AND opportunity_id=$3', ['tamper',user.id,opportunityId]),
    /append-only/,
  );
  await assert.rejects(
    pool.query('DELETE FROM jerry_sponsorship_review_events WHERE user_id=$1 AND opportunity_id=$2', [user.id,opportunityId]),
    /append-only/,
  );
});
