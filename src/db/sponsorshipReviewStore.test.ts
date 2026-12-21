import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  createSponsorshipProposalVersion,
  appendSponsorshipReviewEvent,
  listSponsorshipReviewHistory,
  recordVerifiedSponsorshipSettlement,
  createSponsorshipRevenueRecognitionReview,
  listSponsorshipRevenueRecognitionReviews,
  recordVerifiedSponsorshipFulfilment,
  recordVerifiedSponsorshipAgreement,
  buildSponsorshipRecognitionReviewFromPersistedEvidence,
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
  }), /Only manual owner-review events/);
  await assert.rejects(appendSponsorshipReviewEvent({
    uid:'owner',opportunityId:randomUUID(),eventType:'fulfilment_verified',
  }), /Only manual owner-review events/);
  await assert.rejects(appendSponsorshipReviewEvent({
    uid:'owner',opportunityId:randomUUID(),eventType:'funds_received',
  }), /Only manual owner-review events/);
  await assert.rejects(createSponsorshipRevenueRecognitionReview({
    uid:'',opportunityId:randomUUID(),agreementReference:'agreement',currency:'USD',
    deferredBalanceMinorUnits:'100',decisionStatus:'blocked',blockers:[],evidenceSnapshot:{},
  }), /Authenticated owner/);
  await assert.rejects(createSponsorshipRevenueRecognitionReview({
    uid:'owner',opportunityId:randomUUID(),agreementReference:'agreement',currency:'usd',
    deferredBalanceMinorUnits:'100',decisionStatus:'blocked',blockers:[],evidenceSnapshot:{},
  }), /ISO currency/);
  await assert.rejects(createSponsorshipRevenueRecognitionReview({
    uid:'owner',opportunityId:randomUUID(),agreementReference:'agreement',currency:'USD',
    deferredBalanceMinorUnits:'-1',decisionStatus:'blocked',blockers:[],evidenceSnapshot:{},
  }), /BIGINT amount/);
  await assert.rejects(createSponsorshipRevenueRecognitionReview({
    uid:'owner',opportunityId:randomUUID(),agreementReference:'agreement',currency:'USD',
    deferredBalanceMinorUnits:'100',proposedRecognitionMinorUnits:'101',
    decisionStatus:'eligible_for_owner_review',blockers:[],evidenceSnapshot:{},
  }), /positive proposed amount within the deferred balance/);
  await assert.rejects(createSponsorshipRevenueRecognitionReview({
    uid:'owner',opportunityId:randomUUID(),agreementReference:'agreement',currency:'USD',
    deferredBalanceMinorUnits:'100',proposedRecognitionMinorUnits:'50',
    decisionStatus:'eligible_for_owner_review',blockers:['verification_missing'],evidenceSnapshot:{},
  }), /no blockers/);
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
  const agreementClaim = {
    agreementReference:'agreement-reference-test',expectedSponsorIdentity:'Example Sponsor',
    expectedCurrency:'USD',expectedMaximumAmountMinorUnits:'25000',
  };
  const agreementAdapter = {
    adapterId:'test-server-agreement-adapter',
    verifyExecutedAgreement:async()=>({
      executed:true as const,counterpartyIdentity:'Example Sponsor',currency:'USD',
      maximumAmountMinorUnits:'25000',documentSha256:'b'.repeat(64),
      verifierIdentity:'test-agreement-verifier',providerProofReference:'agreement-proof-test',
      verifiedAt:'2026-12-20T12:00:00.000Z',canonicalEvidence:{signature:'verified',agreement:'test-fixture'},
    }),
  };
  const agreement = await recordVerifiedSponsorshipAgreement({
    uid,opportunityId,claim:agreementClaim,adapter:agreementAdapter,
  });
  const agreementReplay = await recordVerifiedSponsorshipAgreement({
    uid,opportunityId,claim:agreementClaim,adapter:agreementAdapter,
  });
  assert.equal(agreement.replayed,false);
  assert.equal(agreementReplay.replayed,true);
  assert.equal(agreementReplay.eventId,agreement.eventId);
  assert.equal(agreement.evidence.independentlyVerified,true);
  const agreementHistory = await api.listSponsorshipReviewHistory(uid,opportunityId);
  const agreementEvent = agreementHistory.find(event=>event.event_type==='agreement_verified');
  assert.ok(agreementEvent);
  const agreementDetails=agreementEvent.details_json as {
    agreementEvidence:{agreementFingerprintSha256:string;independentlyVerified:boolean};
    revenueRecognitionAuthorized:boolean;journalPostingAuthorized:boolean;
  };
  assert.equal(agreementDetails.agreementEvidence.agreementFingerprintSha256,agreement.evidence.agreementFingerprintSha256);
  assert.equal(agreementDetails.agreementEvidence.independentlyVerified,true);
  assert.equal(agreementDetails.revenueRecognitionAuthorized,false);
  assert.equal(agreementDetails.journalPostingAuthorized,false);
  const fulfilmentClaim = {
    obligationId:'milestone-db-test',agreementReference:'agreement-reference-test',
    contractClauseReference:'clause-1',allocatedAmountMinorUnits:'5000',currency:'USD',
    status:'satisfied' as const,recognitionBasis:'objective_milestone_evidence' as const,
    evidenceReference:'provider-event-db-test',evidencePayload:{forgedClientClaim:true},
    evidencedAt:new Date(Date.now()-60_000).toISOString(),
  };
  const trustedAdapter = {
    adapterId:'test-server-adapter',
    verifyFulfilment:async () => ({
      providerVerified:true as const,verifierIdentity:'test-verifier',
      providerProofReference:'test-provider-proof',verifiedAt:'2026-12-20T12:00:00.000Z',
      canonicalEvidence:{providerEvent:'verified-db-test',state:'accepted'},
    }),
  };
  const fulfilment = await recordVerifiedSponsorshipFulfilment({
    uid,opportunityId,claim:fulfilmentClaim,adapter:trustedAdapter,
  });
  const fulfilmentReplay = await recordVerifiedSponsorshipFulfilment({
    uid,opportunityId,claim:fulfilmentClaim,adapter:trustedAdapter,
  });
  assert.equal(fulfilment.replayed,false);
  assert.equal(fulfilmentReplay.replayed,true);
  assert.equal(fulfilmentReplay.eventId,fulfilment.eventId);
  assert.equal(fulfilment.evidence.independentlyVerified,true);
  const fulfilmentHistory = await api.listSponsorshipReviewHistory(uid,opportunityId);
  const fulfilmentEvent = fulfilmentHistory.find(event => event.event_type === 'fulfilment_verified');
  assert.ok(fulfilmentEvent);
  const fulfilmentDetails = fulfilmentEvent.details_json as {
    fulfilmentEvidence:{ evidenceSha256:string; independentlyVerified:boolean };
    agreementFingerprintSha256:string; agreementVerification:string;
    agreementVerification:string; revenueRecognitionAuthorized:boolean; journalPostingAuthorized:boolean;
  };
  assert.equal(fulfilmentDetails.fulfilmentEvidence.evidenceSha256,fulfilment.evidence.evidenceSha256);
  assert.equal(fulfilmentDetails.fulfilmentEvidence.independentlyVerified,true);
  assert.equal(fulfilmentDetails.agreementFingerprintSha256,agreement.evidence.agreementFingerprintSha256);
  assert.equal(fulfilmentDetails.agreementVerification,'verified_and_bound');
  assert.equal(fulfilmentDetails.agreementVerification,'not_performed');
  assert.equal(fulfilmentDetails.revenueRecognitionAuthorized,false);
  assert.equal(fulfilmentDetails.journalPostingAuthorized,false);
  const persistedRecognition = await buildSponsorshipRecognitionReviewFromPersistedEvidence({
    uid,opportunityId,agreementReference:'agreement-reference-test',
  });
  assert.equal(persistedRecognition.decisionStatus,'blocked');
  assert.ok(persistedRecognition.blockers.includes('posted_deferred_receipt_missing'));
  assert.ok(persistedRecognition.blockers.includes('independent_settlement_reconciliation_not_persisted'));
  assert.equal(persistedRecognition.replayed,false);
  const persistedRecognitionReplay = await buildSponsorshipRecognitionReviewFromPersistedEvidence({
    uid,opportunityId,agreementReference:'agreement-reference-test',
  });
  assert.equal(persistedRecognitionReplay.replayed,true);
  assert.equal(persistedRecognitionReplay.reviewId,persistedRecognition.reviewId);
  const persistedReviews=await listSponsorshipRevenueRecognitionReviews(uid,opportunityId);
  const persistedSnapshot=persistedReviews.find(review=>review.review_id===persistedRecognition.reviewId);
  assert.ok(persistedSnapshot);
  assert.equal(persistedSnapshot.evidence_trust_status,'persisted_server_records_unreconciled');
  assert.equal(persistedSnapshot.journal_posting_authorized,false);
  const recognitionInput = {
    uid,opportunityId,agreementReference:'agreement-reference-test',
    currency:'USD',deferredBalanceMinorUnits:'25000',proposedRecognitionMinorUnits:'10000',
    decisionStatus:'eligible_for_owner_review' as const,blockers:[],
    evidenceSnapshot:{agreementVerified:true,independentlyVerified:true,source:'caller-supplied-test'},
  };
  const recognitionReview = await createSponsorshipRevenueRecognitionReview(recognitionInput);
  const recognitionReplay = await createSponsorshipRevenueRecognitionReview(recognitionInput);
  assert.equal(recognitionReview.replayed,false);
  assert.equal(recognitionReplay.replayed,true);
  assert.equal(recognitionReplay.reviewId,recognitionReview.reviewId);
  const changedAgreementReview = await createSponsorshipRevenueRecognitionReview({
    ...recognitionInput, agreementReference:'different-agreement-reference',
  });
  assert.equal(changedAgreementReview.replayed,false);
  assert.notEqual(changedAgreementReview.evidenceSnapshotSha256,recognitionReview.evidenceSnapshotSha256);
  const recognitionRows = await listSponsorshipRevenueRecognitionReviews(uid,opportunityId);
  assert.equal(recognitionRows.length,2);
  assert.equal(recognitionRows[0].evidence_trust_status,'caller_supplied_unverified');
  assert.equal(recognitionRows[0].journal_posting_authorized,false);
  assert.equal((await listSponsorshipRevenueRecognitionReviews('different-owner',opportunityId)).length,0);
  await assert.rejects(
    pool.query('UPDATE jerry_sponsorship_revenue_recognition_reviews SET journal_posting_authorized=true WHERE review_id=$1',[recognitionReview.reviewId]),
    /append-only|check constraint/i,
  );
  await assert.rejects(
    pool.query('DELETE FROM jerry_sponsorship_revenue_recognition_reviews WHERE review_id=$1',[recognitionReview.reviewId]),
    /append-only/,
  );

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

  const bankResult={
    authenticated:true as const,bankAccountRef:'test-bank-account',
    transactionReference:'bank-txn-'+opportunityId,amountMinorUnits:'25000',currency:'USD',
    bookedAt:new Date().toISOString(),statementEvidenceReference:'bank-statement-proof-'+opportunityId,
    verifierIdentity:'test-bank-verifier',providerProofReference:'bank-feed-proof-'+opportunityId,
    canonicalEvidence:{transaction:'bank-txn-'+opportunityId,status:'posted'},
  };
  const bankAdapter={
    adapterId:'test-bank-feed-adapter',
    verifyBankTransaction:async()=>bankResult,
  };
  const bankReconciliation=await api.recordVerifiedSponsorshipBankReconciliation({
    uid,opportunityId,settlementEventId:receipt.eventId,
    bankAccountRef:'test-bank-account',transactionReference:'bank-txn-'+opportunityId,
    expectation:{expectedBankAccountRef:'test-bank-account'},adapter:bankAdapter,
  });
  const bankReconciliationReplay=await api.recordVerifiedSponsorshipBankReconciliation({
    uid,opportunityId,settlementEventId:receipt.eventId,
    bankAccountRef:'test-bank-account',transactionReference:'bank-txn-'+opportunityId,
    expectation:{expectedBankAccountRef:'test-bank-account'},adapter:bankAdapter,
  });
  assert.equal(bankReconciliation.replayed,false);
  assert.equal(bankReconciliationReplay.replayed,true);
  assert.equal(bankReconciliationReplay.eventId,bankReconciliation.eventId);
  const reconciledHistory=await api.listSponsorshipReviewHistory(uid,opportunityId);
  const reconciliationEvent=reconciledHistory.find(event=>event.event_type==='settlement_reconciled');
  assert.ok(reconciliationEvent);
  const reconciliationDetails=reconciliationEvent.details_json as {
    reconciliationStatus:string;bankEvidence:{verificationMethod:string;transactionReference:string};
    journalPostingAuthorized:boolean;revenueRecognitionAuthorized:boolean;
  };
  assert.equal(reconciliationDetails.reconciliationStatus,'matched');
  assert.equal(reconciliationDetails.bankEvidence.verificationMethod,'authenticated_bank_feed');
  assert.equal(reconciliationDetails.bankEvidence.transactionReference,'bank-txn-'+opportunityId);
  assert.equal(reconciliationDetails.journalPostingAuthorized,false);
  assert.equal(reconciliationDetails.revenueRecognitionAuthorized,false);

  // The posting path uses the existing shared execution lease and commits its
  // immutable receipt-to-journal link in the same PostgreSQL transaction.
  const { updateSharedExecutionControl } = await import('./executionControl.ts');
  await updateSharedExecutionControl({
    stopped: false, actorUid: uid,
    reason: 'Disposable sponsorship journal-link integration fixture enabled execution',
  });
  try {
    const posted = await api.postVerifiedSponsorshipReceiptToJournal({
      uid, opportunityId, receiptEventId: receipt.eventId,
    });
    const replayed = await api.postVerifiedSponsorshipReceiptToJournal({
      uid, opportunityId, receiptEventId: receipt.eventId,
    });
    assert.equal(replayed.journalEntryId, posted.journalEntryId);
    assert.equal(replayed.replayed, true);
    const links = await api.listSponsorshipReceiptJournalLinks(uid, opportunityId);
    assert.equal(links.length, 1);
    assert.equal(links[0].receipt_event_id, receipt.eventId);
    assert.equal(links[0].journal_entry_id, posted.journalEntryId);
    assert.equal(links[0].amount_minor_units, '25000');
    assert.equal(String(links[0].currency).trim(), 'USD');
    assert.equal(links[0].evidence_sha256, receipt.evidenceSha256);
    assert.equal((await api.listSponsorshipReceiptJournalLinks('different-owner', opportunityId)).length, 0);
    const afterReconciliation=await buildSponsorshipRecognitionReviewFromPersistedEvidence({
      uid,opportunityId,agreementReference:'agreement-reference-test',
    });
    assert.equal(afterReconciliation.decisionStatus,'eligible_for_owner_review');
    assert.deepEqual(afterReconciliation.blockers,[]);
    const finalReviews=await api.listSponsorshipRevenueRecognitionReviews(uid,opportunityId);
    const finalSnapshot=finalReviews.find(review=>review.review_id===afterReconciliation.reviewId);
    assert.ok(finalSnapshot);
    assert.equal(finalSnapshot.evidence_trust_status,'persisted_server_verified');
    assert.equal(finalSnapshot.journal_posting_authorized,false);
  } finally {
    await updateSharedExecutionControl({
      stopped: true, actorUid: uid,
      reason: 'Disposable sponsorship journal-link integration fixture restored execution stop',
    });
  }
  await assert.rejects(
    pool.query('UPDATE jerry_sponsorship_proposal_versions SET proposal_text=$1 WHERE user_id=$2 AND opportunity_id=$3', ['tamper',user.id,opportunityId]),
    /append-only/,
  );
  await assert.rejects(
    pool.query('DELETE FROM jerry_sponsorship_review_events WHERE user_id=$1 AND opportunity_id=$2', [user.id,opportunityId]),
    /append-only/,
  );
});
