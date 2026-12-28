import test from 'node:test';
import assert from 'node:assert/strict';
import { createSalesFollowUpDraft, createSalesFollowUpDraftFromProspect } from './salesFollowUpDraft.ts';

const base = {
  businessName: 'Northstar Bookkeeping',
  recipientName: 'Alex',
  buyerProblem: 'manual client intake and follow-up consume staff time',
  evidenceSummary: 'The company website describes a small team and a contact form.',
  contactPermissionStatus: 'unknown' as const,
  suppressed: false,
};

test('creates a factual reviewable draft but never authorizes sending', () => {
  const result = createSalesFollowUpDraft(base);
  assert.equal(result.status, 'draft_ready');
  assert.match(result.subject ?? '', /Northstar Bookkeeping/);
  assert.match(result.body ?? '', /manual client intake and follow-up consume staff time/);
  assert.match(result.body ?? '', /The company website describes a small team/);
  assert.equal(result.sendAllowed, false);
  assert.equal(result.ownerApprovalRequired, true);
  assert.ok(result.reasons.some(reason => /permission is unknown/i.test(reason)));
});

test('opted-in contact still requires separate owner approval', () => {
  const result = createSalesFollowUpDraft({ ...base, contactPermissionStatus: 'opted_in' });
  assert.equal(result.status, 'draft_ready');
  assert.equal(result.sendAllowed, false);
  assert.equal(result.ownerApprovalRequired, true);
});

test('public business contact classification does not imply consent', () => {
  const result = createSalesFollowUpDraft({ ...base, contactPermissionStatus: 'public_business_contact' });
  assert.equal(result.status, 'draft_ready');
  assert.equal(result.sendAllowed, false);
  assert.ok(result.reasons.some(reason => /not consent/i.test(reason)));
});

test('suppressed and opted-out prospects cannot receive follow-up drafts', () => {
  for (const input of [
    { ...base, suppressed: true },
    { ...base, contactPermissionStatus: 'opted_out' as const },
  ]) {
    const result = createSalesFollowUpDraft(input);
    assert.equal(result.status, 'blocked');
    assert.equal(result.subject, null);
    assert.equal(result.body, null);
    assert.equal(result.sendAllowed, false);
  }
});

test('rejects missing or unsafe evidence rather than inventing a business problem', () => {
  assert.throws(() => createSalesFollowUpDraft({ ...base, buyerProblem: ' ' }), /buyer problem evidence/i);
  assert.throws(() => createSalesFollowUpDraft({ ...base, evidenceSummary: '' }), /source evidence summary/i);
  assert.throws(() => createSalesFollowUpDraft({ ...base, businessName: 'Bad\nName' }), /business name/i);
});

test('maps an existing GSC prospect snapshot into a draft without substituting segment for business name', () => {
  const result = createSalesFollowUpDraftFromProspect({
    id: 'prospect-us-001',
    buyerProblem: 'Manual intake delays customer onboarding.',
    evidenceSummary: 'The prospect website describes a manual enquiry and booking process.',
    contactPermissionStatus: 'unknown',
    suppressed: false,
  }, 'Northstar Bookkeeping', 'Alex');
  assert.match(result.subject ?? '', /Northstar Bookkeeping/);
  assert.match(result.body ?? '', /Manual intake delays customer onboarding/);
  assert.match(result.body ?? '', /manual enquiry and booking process/);
  assert.equal(result.sendAllowed, false);
  assert.equal(result.ownerApprovalRequired, true);
});

test('a persisted GSC opt-out or suppression blocks the mapped draft', () => {
  for (const patch of [
    { contactPermissionStatus: 'opted_out' as const, suppressed: true },
    { contactPermissionStatus: 'unknown' as const, suppressed: true },
  ]) {
    const result = createSalesFollowUpDraftFromProspect({
      id: 'prospect-blocked',
      buyerProblem: 'Manual intake delays customer onboarding.',
      evidenceSummary: 'The source page describes a manual enquiry process.',
      contactPermissionStatus: patch.contactPermissionStatus,
      suppressed: patch.suppressed,
    }, 'Northstar Bookkeeping');
    assert.equal(result.status, 'blocked');
    assert.equal(result.subject, null);
    assert.equal(result.body, null);
  }
});

import './salesFollowUpDraftRepositoryTestRegistration.ts';
