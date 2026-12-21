import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreSponsorFit, type SponsorFitEvidence } from './sponsorshipFit';

const strongFit: SponsorFitEvidence = {
  officialSourceVerified: true,
  officialSourceUrl: 'https://example.org/programme',
  sourceCheckedAt: '2026-12-20T12:00:00.000Z',
  applicantEligibility: 'confirmed_eligible',
  geography: 'nigeria',
  stageEligibility: 'confirmed_eligible',
  strategicFit: 'strong',
  benefitRelevance: 'pilot_or_distribution',
  deadline: 'open',
  upfrontFees: 'none_confirmed',
};

test('scores a fully evidenced sponsor candidate for owner review', () => {
  const result = scoreSponsorFit(strongFit, new Date('2026-12-21T00:00:00Z'));
  assert.equal(result.score, 100);
  assert.equal(result.status, 'qualified_for_owner_review');
  assert.deepEqual(result.blockers, []);
  assert.deepEqual(result.verificationNeeded, []);
});

test('unknown or unverified facts reduce score and prevent qualification', () => {
  const result = scoreSponsorFit({
    ...strongFit,
    officialSourceVerified: false,
    applicantEligibility: 'unknown',
    geography: 'unknown',
    stageEligibility: 'unknown',
    upfrontFees: 'unknown',
  });
  assert.equal(result.status, 'needs_verification');
  assert.ok(result.score < 75);
  assert.ok(result.verificationNeeded.length >= 4);
});

test('hard-disqualifies ineligible applicants, expired programmes and pay-to-apply fees', () => {
  const result = scoreSponsorFit({
    ...strongFit,
    applicantEligibility: 'confirmed_ineligible',
    deadline: 'expired',
    upfrontFees: 'required',
  });
  assert.equal(result.status, 'blocked');
  assert.ok(result.blockers.some((item) => /ineligible/.test(item)));
  assert.ok(result.blockers.some((item) => /expired/.test(item)));
  assert.ok(result.blockers.some((item) => /upfront fee/.test(item)));
});

test('requires fresh official evidence before qualifying', () => {
  const result = scoreSponsorFit(strongFit, new Date('2027-02-01T00:00:00Z'));
  assert.equal(result.status, 'needs_verification');
  assert.ok(result.verificationNeeded.some((item) => /older than 30 days/.test(item)));
});

test('does not treat an HTTP URL as an official source', () => {
  const result = scoreSponsorFit({ ...strongFit, officialSourceUrl: 'http://example.org' });
  assert.equal(result.status, 'needs_verification');
  assert.ok(result.verificationNeeded.some((item) => /official HTTPS/.test(item)));
});
