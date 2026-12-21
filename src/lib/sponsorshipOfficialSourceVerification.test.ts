import test from 'node:test';
import assert from 'node:assert/strict';
import { verifySponsorshipOfficialSource } from './sponsorshipOfficialSourceVerification.ts';

const html = '<html><head><title>Jerry Innovation Pilot</title></head><body>Example Foundation offers the Jerry Innovation Pilot programme. Apply for the programme.</body></html>';
const transport = async () => ({
  status: 200,
  headers: { get: (name: string) => name === 'content-type' ? 'text/html; charset=utf-8' : null },
  body: html,
});
const resolve = async () => [{ address: '93.184.216.34', family: 4 }];

test('captures a page only on an owner-approved domain and records exact content digest', async () => {
  const result = await verifySponsorshipOfficialSource({
    url: 'https://programmes.example.org/jerry',
    sponsorName: 'Example Foundation',
    programmeName: 'Jerry Innovation Pilot',
    approvedDomains: ['example.org'],
    transport,
    resolve,
    now: () => new Date('2026-12-21T12:00:00.000Z'),
  });
  assert.equal(result.status, 'domain_allowlisted_and_programme_text_matched');
  assert.equal(result.hostname, 'programmes.example.org');
  assert.equal(result.pageTitle, 'Jerry Innovation Pilot');
  assert.equal(result.fetchedAt, '2026-12-21T12:00:00.000Z');
  assert.match(result.contentSha256, /^[a-f0-9]{64}$/);
  assert.equal(result.claimVerification, 'not_performed');
  assert.equal(result.eligibilityVerified, false);
  assert.equal(result.feesVerified, false);
  assert.equal(result.awardVerified, false);
});

test('rejects unapproved domains and redirect hosts outside allowlist', async () => {
  await assert.rejects(() => verifySponsorshipOfficialSource({
    url: 'https://example.net/programme', sponsorName: 'Example Foundation',
    programmeName: 'Jerry Innovation Pilot', approvedDomains: ['example.org'],
    transport, resolve,
  }), /allowlist/);
  await assert.rejects(() => verifySponsorshipOfficialSource({
    url: 'https://programmes.example.org/jerry', sponsorName: 'Example Foundation',
    programmeName: 'Jerry Innovation Pilot', approvedDomains: ['example.org'],
    transport: async () => ({
      status: 302, headers: { get: (name: string) => name === 'location' ? 'https://attacker.example.net/fake' : null }, body: '',
    }),
    resolve: async host => host === 'programmes.example.org'
      ? [{ address: '93.184.216.34', family: 4 }]
      : [{ address: '93.184.216.34', family: 4 }],
  }), /allowlist/);
});

test('records a mismatch as needs review and never upgrades eligibility or award claims', async () => {
  const result = await verifySponsorshipOfficialSource({
    url: 'https://example.org/page', sponsorName: 'Other Sponsor',
    programmeName: 'Other Programme', approvedDomains: ['example.org'], transport, resolve,
  });
  assert.equal(result.status, 'domain_allowlisted_content_needs_review');
  assert.equal(result.sponsorNameMatch, false);
  assert.equal(result.programmeNameMatch, false);
  assert.equal(result.eligibilityVerified, false);
  assert.equal(result.awardVerified, false);
});

test('fails closed when no official domains are configured', async () => {
  await assert.rejects(() => verifySponsorshipOfficialSource({
    url: 'https://example.org/page', sponsorName: 'Example Foundation',
    programmeName: 'Jerry Innovation Pilot', approvedDomains: [], transport, resolve,
  }), /No owner-approved/);
});
