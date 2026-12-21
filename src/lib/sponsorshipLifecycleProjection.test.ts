import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSponsorshipLifecycleProjection } from './sponsorshipLifecycleProjection.ts';

const proposal = [{ proposal_version: 1 }];
const event = (event_type: string, details_json: Record<string, unknown> = {}, proposal_version: number | null = null) => ({
  event_id: event_type, event_type, proposal_version, created_at: '2026-12-21T12:00:00.000Z', details_json,
});

test('classifies a saved proposal as pending owner review, not submitted or earned', () => {
  const result = buildSponsorshipLifecycleProjection([event('proposal_drafted')], proposal);
  assert.equal(result.opportunityStatus, 'proposal_drafted');
  assert.equal(result.latestProposalDecision, 'pending');
  assert.equal(result.submissionRecorded, false);
  assert.equal(result.settledReceiptCount, 0);
  assert.deepEqual(result.postedRevenueMinorUnits, {});
  assert.equal(result.submissionAuthorized, false);
  assert.ok(result.blockers.some(item => item.includes('no owner approval')));
});

test('tracks owner approval, submission and award as distinct milestones', () => {
  const result = buildSponsorshipLifecycleProjection([
    event('proposal_drafted', {}, 1),
    event('owner_approved', {}, 1),
    event('submitted', {}, 1),
    event('award_verified', {}, 1),
  ], proposal);
  assert.equal(result.opportunityStatus, 'award_recorded');
  assert.equal(result.latestProposalDecision, 'approved');
  assert.equal(result.submissionRecorded, true);
  assert.equal(result.awardRecorded, true);
  assert.equal(result.receiptRecorded, false);
  assert.equal(result.externalSubmissionPerformed, false);
});

test('does not count an unsupported funds-received event as settled cash or revenue', () => {
  const result = buildSponsorshipLifecycleProjection([
    event('funds_received', { amount: 50000, currency: 'USD' }),
  ], []);
  assert.equal(result.opportunityStatus, 'receipt_recorded_unverified');
  assert.equal(result.receiptClassification, 'unverified_receipt_record');
  assert.equal(result.settledReceiptCount, 0);
  assert.deepEqual(result.settledCashByCurrency, {});
  assert.deepEqual(result.postedRevenueMinorUnits, {});
  assert.ok(result.blockers.some(item => item.includes('excluded from reconciled cash totals')));
});

test('counts only posted, settled and reconciled financial ledger evidence', () => {
  const valid = {
    financialEvidence: {
      ledgerStatus: 'posted', journalStatus: 'posted', journalEntryId: 'journal-123',
      settlementStatus: 'settled', reconciliationStatus: 'reconciled',
      ledgerTransactionId: 'ledger-123', settlementReference: 'provider-settlement-456',
      reconciledAt: '2026-12-21T12:30:00.000Z', amountMinorUnits: 125000, currency: 'USD',
    },
  };
  const result = buildSponsorshipLifecycleProjection([event('funds_received', valid)], []);
  assert.equal(result.opportunityStatus, 'settled_cash_reconciled');
  assert.equal(result.receiptClassification, 'settled_and_reconciled');
  assert.equal(result.settledReceiptCount, 1);
  assert.deepEqual(result.settledCashByCurrency, { USD: '125000' });
  assert.deepEqual(result.postedRevenueMinorUnits, {}, 'settled cash remains deferred income until a separate revenue-recognition posting exists.');
});

test('rejects incomplete, malformed and unsafe settlement evidence', () => {
  const events = [
    event('funds_received', { financialEvidence: {
      ledgerStatus: 'posted', journalStatus: 'posted', journalEntryId: 'journal-x', settlementStatus: 'settled', reconciliationStatus: 'pending',
      ledgerTransactionId: 'x', settlementReference: 'y', reconciledAt: '2026-12-21T12:00:00Z',
      amountMinorUnits: 100, currency: 'USD',
    } }),
    event('funds_received', { financialEvidence: {
      ledgerStatus: 'posted', journalStatus: 'posted', journalEntryId: 'journal-y', settlementStatus: 'settled', reconciliationStatus: 'reconciled',
      ledgerTransactionId: 'x', settlementReference: 'y', reconciledAt: '2026-12-21T12:00:00Z',
      amountMinorUnits: Number.MAX_SAFE_INTEGER + 1, currency: 'USD',
    } }),
  ];
  const result = buildSponsorshipLifecycleProjection(events, []);
  assert.equal(result.settledReceiptCount, 0);
  assert.deepEqual(result.postedRevenueMinorUnits, {});
  assert.equal(result.receiptClassification, 'unverified_receipt_record');
});

test('keeps latest proposal decision scoped to the latest proposal version', () => {
  const result = buildSponsorshipLifecycleProjection([
    event('owner_approved', {}, 1),
    event('proposal_drafted', {}, 2),
  ], [{ proposal_version: 2 }, { proposal_version: 1 }]);
  assert.equal(result.latestProposalVersion, 2);
  assert.equal(result.latestProposalDecision, 'pending');
  assert.equal(result.opportunityStatus, 'proposal_drafted');
});

test('does not double count a ledger transaction repeated in the receipt event history', () => {
  const financialEvidence = {
    ledgerStatus: 'posted', journalStatus: 'posted', journalEntryId: 'journal-dup',
    settlementStatus: 'settled', reconciliationStatus: 'reconciled',
    ledgerTransactionId: 'ledger-duplicate', settlementReference: 'settlement-duplicate',
    reconciledAt: '2026-12-21T12:30:00.000Z', amountMinorUnits: 9000, currency: 'USD',
  };
  const result = buildSponsorshipLifecycleProjection([
    event('funds_received', { financialEvidence }),
    event('funds_received', { financialEvidence }),
  ], []);
  assert.equal(result.settledReceiptCount, 1);
  assert.deepEqual(result.settledCashByCurrency, { USD: '9000' });
  assert.deepEqual(result.postedRevenueMinorUnits, {}, 'duplicate reconciled receipts do not imply recognized revenue.');
});
