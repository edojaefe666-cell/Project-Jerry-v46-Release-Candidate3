import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INCOME_OPPORTUNITY_QUALIFICATION_SCHEMA_VERSION,
  parsePersistedIncomeOpportunityQualificationCandidate,
} from './incomeOpportunityQualificationCandidate.ts';

type QualificationFixture = {
  schemaVersion: number;
  candidate: Record<string, unknown>;
  sourceCapture: Record<string, unknown>;
  applicantCountryEvidence: Record<string, unknown>;
  verification: Record<string, unknown>;
};

const valid = (): QualificationFixture => ({
  schemaVersion: INCOME_OPPORTUNITY_QUALIFICATION_SCHEMA_VERSION,
  candidate: {
    title: 'Remote evaluation project',
    channel: 'paid_research_and_evaluation',
    sourceUrl: 'https://example.org/opportunity/42',
    sourceTitle: 'Official opportunity listing',
    sourceTrust: 'unknown',
    discoveredAt: '2026-12-26T10:00:00.000Z',
    eligibleCountries: ['Worldwide'],
    evidence: ['Listing text retained in the captured source document.'],
    payoutTermsKnown: false,
    applicationOrContactRequired: true,
  },
  sourceCapture: {
    captureId: 'capture-42',
    contentSha256: 'a'.repeat(64),
    capturedAt: '2026-12-26T10:01:00.000Z',
    finalUrl: 'https://example.org/opportunity/42',
  },
  applicantCountryEvidence: {
    countryCode: 'NG', source: 'owner_declared', ownerUid: 'owner-1', declaredAt: '2026-12-26T10:00:00.000Z',
  },
  verification: {
    sourceTrust: 'unknown',
    claims: 'not_verified',
    status: 'pending_owner_review',
  },
});

test('parses the versioned qualification contract while preserving its unverified boundary', () => {
  const parsed = parsePersistedIncomeOpportunityQualificationCandidate(valid());
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.verification.sourceTrust, 'unknown');
  assert.equal(parsed.verification.claims, 'not_verified');
  assert.equal(parsed.candidate.payoutTermsKnown, false);
});

test('rejects unsupported schema versions and promoted verification states', () => {
  const unsupported = valid();
  unsupported.schemaVersion = 2;
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(unsupported), /schema/);

  const promoted = valid();
  promoted.verification.sourceTrust = 'official';
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(promoted), /cannot be promoted/);
});

test('rejects candidates detached from their retained source capture', () => {
  const detached = valid();
  detached.candidate.sourceUrl = 'https://other.example/opportunity/42';
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(detached), /match its retained/);
});

test('rejects malformed digest, unsupported channel, and invalid country data', () => {
  const badDigest = valid();
  badDigest.sourceCapture.contentSha256 = 'not-a-digest';
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(badDigest), /capture identity/);

  const badChannel = valid();
  badChannel.candidate.channel = 'unknown_channel';
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(badChannel), /channel/);

  const badCountry = valid();
  badCountry.candidate.eligibleCountries = [''];
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(badCountry), /country lists/);
});

test('rejects unbounded or fabricated financial and evidence values', () => {
  const badEvidence = valid();
  badEvidence.candidate.evidence = [];
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(badEvidence), /evidence excerpts/);

  const badAmount = valid();
  badAmount.candidate.estimatedGrossUsd = Number.POSITIVE_INFINITY;
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(badAmount), /financial and effort/);

  const unknownField = valid();
  unknownField.candidate.approved = true;
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(unknownField), /unsupported fields/);
});


test('requires explicit owner-declared applicant country evidence', () => {
  const missing = valid();
  delete missing.applicantCountryEvidence;
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(missing), /schema/);
  const inferred = valid();
  inferred.applicantCountryEvidence.source = 'device_location';
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(inferred), /owner-declared/);
  const malformed = valid();
  malformed.applicantCountryEvidence.countryCode = 'Nigeria';
  assert.throws(() => parsePersistedIncomeOpportunityQualificationCandidate(malformed), /owner-declared/);
});
