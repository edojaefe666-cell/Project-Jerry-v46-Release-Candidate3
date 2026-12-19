import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAirdropReceiptJournal, buildSponsorshipReceiptJournal } from './opportunityJournalPolicy.ts';

const hash = 'a'.repeat(64);

test('sponsorship pledges and awards never create cash journal lines', () => {
  for (const status of ['discovered','qualified','prepared','owner_approved','submitted','awarded','pledged']) {
    assert.throws(() => buildSponsorshipReceiptJournal({
      ownerUid:'owner', opportunityId:'grant-1', status, amountMinorUnits:'10000', currency:'USD',
      receiptEvidenceSha256:hash, settlementReference:'settlement-1',
      settlementEvidenceSha256:hash, settlementVerifiedAt:new Date().toISOString(), ownerApprovalId:'approval-1',
    }), /cannot be posted as cash/);
  }
});

test('sponsorship cash posting requires independent settlement evidence and owner approval', () => {
  const base = { ownerUid:'owner', opportunityId:'grant-1', status:'settled', amountMinorUnits:'12500', currency:'USD',
    receiptEvidenceSha256:hash, settlementReference:'settlement-1', settlementEvidenceSha256:hash,
    settlementVerifiedAt:new Date().toISOString(), ownerApprovalId:'approval-1' };
  assert.throws(() => buildSponsorshipReceiptJournal({...base, settlementEvidenceSha256:null}), /settlement evidence/);
  assert.throws(() => buildSponsorshipReceiptJournal({...base, ownerApprovalId:null}), /Owner approval/);
  const posting = buildSponsorshipReceiptJournal(base);
  assert.equal(posting.lines[0].asset, 'USD');
  assert.equal(posting.lines[0].debitUnits, '12500');
  assert.equal(posting.lines[1].creditUnits, '12500');
  assert.equal(posting.idempotencyKey, buildSponsorshipReceiptJournal(base).idempotencyKey);
});

test('airdrop discovery, eligibility and submitted claims never create journal assets', () => {
  for (const status of ['discovered','source_verified','eligible','owner_review','owner_authorized','claim_pending','submitted_by_owner','received_pending_verification']) {
    assert.throws(() => buildAirdropReceiptJournal({
      ownerUid:'owner', claimId:'claim-1', status, tokenContract:'0xabc', networkId:'eip155:1',
      transactionHash:'0x123', tokenAmountAtomicUnits:'1000000', tokenDecimals:6, confirmations:12,
      finalityVerifiedAt:new Date().toISOString(), tokenEvidenceSha256:hash, ownerApprovalId:'approval-2',
    }), /unverified or merely eligible/);
  }
});

test('airdrop receipt requires finality and owner authorization, and posts token units outside cash', () => {
  const base = { ownerUid:'owner', claimId:'claim-1', status:'onchain_verified', tokenContract:'0xAbC',
    networkId:'eip155:1', transactionHash:'0x123', tokenAmountAtomicUnits:'1000000', tokenDecimals:6,
    confirmations:12, finalityVerifiedAt:new Date().toISOString(), tokenEvidenceSha256:hash, ownerApprovalId:'approval-2' };
  assert.throws(() => buildAirdropReceiptJournal({...base, confirmations:5}), /finality evidence/);
  assert.throws(() => buildAirdropReceiptJournal({...base, ownerApprovalId:null}), /Owner authorization/);
  const posting = buildAirdropReceiptJournal(base);
  assert.match(posting.lines[0].asset, /^TKN_[A-F0-9]{16}$/);
  assert.equal(posting.lines[0].debitUnits, '1000000');
  assert.equal(posting.lines[1].creditUnits, '1000000');
  assert.notEqual(posting.lines[0].asset, 'USD');
  assert.notEqual(posting.lines[0].asset, 'BTC');
  assert.equal(posting.idempotencyKey, buildAirdropReceiptJournal(base).idempotencyKey);
});
