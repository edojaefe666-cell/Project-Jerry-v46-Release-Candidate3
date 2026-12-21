import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSponsorshipProposalDraft, type SponsorshipProposalInput } from './sponsorshipProposal';

const validInput: SponsorshipProposalInput = {
  opportunity: {
    programmeName: 'Responsible AI Pilot Programme',
    sponsorName: 'Example Foundation',
    officialProgrammeUrl: 'https://foundation.example/programme',
    officialSourceVerified: true,
    eligibility: 'confirmed_eligible',
    sponsorObjective: 'Support measurable responsible-AI workflow pilots for small businesses.',
    publishedBenefits: ['Pilot support; no cash amount stated'],
    applicationDeadline: '2027-02-01',
    upfrontFeeStatus: 'none_confirmed',
    fitEvidence: {
      officialSourceVerified: true,
      officialSourceUrl: 'https://foundation.example/programme',
      sourceCheckedAt: '2026-12-20T12:00:00.000Z',
      applicantEligibility: 'confirmed_eligible',
      geography: 'united_states',
      stageEligibility: 'confirmed_eligible',
      strategicFit: 'strong',
      benefitRelevance: 'pilot_or_distribution',
      deadline: 'open',
      upfrontFees: 'none_confirmed',
    },
  },
  projectDescription: 'Project Jerry is an early-stage AI assistant and workflow automation platform.',
  capabilities: [{
    capability: 'Source-grounded opportunity research',
    maturity: 'implemented_tested',
    evidenceReference: 'CI test report #123',
    measurableResult: 'Test suite verifies exact retrieved-source binding.',
  }],
  pilot: {
    problemToSolve: 'Small businesses spend time manually triaging repetitive enquiries.',
    proposedWorkflow: 'Evaluate a supervised workflow that classifies incoming enquiries and prepares draft responses for human approval.',
    durationWeeks: 4,
    successMeasures: ['Measure median handling time against a documented baseline.', 'Record human correction rate during the pilot.'],
    deliverables: ['Baseline and endline report', 'Demonstration and issue log'],
    ownerApprovedScope: true,
  },
};

test('builds a non-binding proposal only when official eligibility and evidence gates pass', () => {
  const result = buildSponsorshipProposalDraft(validInput);
  assert.equal(result.status, 'ready_for_owner_review');
  assert.deepEqual(result.blockers, []);
  assert.match(result.proposal ?? '', /Non-binding sponsorship proposal/);
  assert.match(result.proposal ?? '', /Evidence-backed sponsor fit: 100\/100/);
  assert.match(result.proposal ?? '', /Implemented and tested/);
  assert.match(result.proposal ?? '', /No customer volume, revenue, ROI/);
  assert.match(result.proposal ?? '', /not an application submission/);
});

test('blocks unknown or unverified sponsor eligibility and fee conditions', () => {
  const result = buildSponsorshipProposalDraft({
    ...validInput,
    opportunity: {
      ...validInput.opportunity,
      officialSourceVerified: false,
      eligibility: 'unknown',
      upfrontFeeStatus: 'unknown',
    },
  });
  assert.equal(result.status, 'blocked');
  assert.ok(result.blockers.some((item) => /official/.test(item)));
  assert.ok(result.blockers.some((item) => /eligibility/.test(item)));
  assert.ok(result.blockers.some((item) => /fee/.test(item)));
  assert.equal(result.proposal, undefined);
});

test('never upgrades planned or incompletely tested capabilities into delivered claims', () => {
  const result = buildSponsorshipProposalDraft({
    ...validInput,
    capabilities: [
      { capability: 'Cross-platform production release', maturity: 'planned' },
      { capability: 'Financial settlement workflow', maturity: 'implemented_not_fully_tested' },
    ],
  });
  assert.equal(result.status, 'ready_for_owner_review');
  assert.match(result.proposal ?? '', /Planned; not represented as currently available/);
  assert.match(result.proposal ?? '', /Implemented; further validation remains/);
});

test('blocks tested capability claims without evidence references', () => {
  const result = buildSponsorshipProposalDraft({
    ...validInput,
    capabilities: [{ capability: 'Live payments', maturity: 'implemented_tested' }],
  });
  assert.equal(result.status, 'blocked');
  assert.ok(result.blockers.some((item) => /Test evidence is missing/.test(item)));
});

test('requires owner-approved bounded pilot scope and measurable deliverables', () => {
  const result = buildSponsorshipProposalDraft({
    ...validInput,
    pilot: { ...validInput.pilot, ownerApprovedScope: false, durationWeeks: 0, successMeasures: [], deliverables: [] },
  });
  assert.equal(result.status, 'blocked');
  assert.ok(result.blockers.some((item) => /owner must approve/.test(item)));
  assert.ok(result.blockers.some((item) => /duration/.test(item)));
  assert.ok(result.blockers.some((item) => /success criterion/.test(item)));
  assert.ok(result.blockers.some((item) => /deliverable/.test(item)));
});

test('rejects a confirmed ineligible applicant and missing official programme URL', () => {
  const result = buildSponsorshipProposalDraft({
    ...validInput,
    opportunity: { ...validInput.opportunity, officialProgrammeUrl: 'http://not-secure.example', eligibility: 'confirmed_ineligible' },
  });
  assert.equal(result.status, 'blocked');
  assert.ok(result.blockers.some((item) => /HTTPS official/.test(item)));
  assert.ok(result.blockers.some((item) => /not eligible/.test(item)));
});

test('blocks proposal generation until sponsor-fit score and verification gates pass', () => {
  const result = buildSponsorshipProposalDraft({
    ...validInput,
    opportunity: {
      ...validInput.opportunity,
      fitEvidence: {
        ...validInput.opportunity.fitEvidence,
        applicantEligibility: 'unknown',
        officialSourceVerified: false,
        upfrontFees: 'unknown',
      },
    },
  });
  assert.equal(result.status, 'blocked');
  assert.ok(result.blockers.some((item) => /Sponsor fit is needs_verification/.test(item)));
  assert.ok(result.blockers.some((item) => /Confirm applicant eligibility/.test(item)));
  assert.equal(result.proposal, undefined);
});
