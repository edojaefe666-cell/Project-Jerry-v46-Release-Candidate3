import test from 'node:test';
import assert from 'node:assert/strict';
import { captureIncomeOpportunityOfficialSource } from './incomeOpportunityOfficialSourceVerification.ts';

const body = '<html><head><title>Automation Contract</title></head><body>Example Buyer offers the SME Automation Contract. Eligible Nigerian suppliers may apply. The deadline is 30 January 2027. No application fee is charged.</body></html>';
const resolve = async () => [{ address: '93.184.216.34', family: 4 }];
const transport = async () => ({
  status: 200,
  headers: { get: (name: string) => name === 'content-type' ? 'text/html; charset=utf-8' : null },
  body,
});

test('captures owner-allowlisted listing text and leaves every claim unverified', async () => {
  const result = await captureIncomeOpportunityOfficialSource({
    url: 'https://procurement.example.org/listing',
    operatorName: 'Example Buyer',
    listingTitle: 'SME Automation Contract',
    approvedDomains: ['example.org'],
    transport,
    resolve,
    now: () => new Date('2026-12-21T12:00:00.000Z'),
  });
  assert.equal(result.status, 'allowlisted_source_and_listing_text_matched');
  assert.equal(result.sourceTrust, 'unknown');
  assert.equal(result.claimVerification, 'not_performed');
  assert.equal(result.fetchedAt, '2026-12-21T12:00:00.000Z');
  assert.match(result.contentSha256, /^[a-f0-9]{64}$/);
  assert.ok(result.claims.candidates.some(x => x.category === 'eligibility'));
  assert.ok(result.claims.candidates.some(x => x.category === 'deadline'));
  assert.ok(result.claims.candidates.some(x => x.category === 'fees'));
  assert.ok(result.claims.candidates.every(x =>
    x.verificationStatus === 'not_verified' && x.reviewStatus === 'human_verification_required'));
});

test('rejects domains and redirect destinations outside the owner allowlist', async () => {
  await assert.rejects(() => captureIncomeOpportunityOfficialSource({
    url: 'https://attacker.example.net/listing', operatorName: 'Example Buyer',
    listingTitle: 'SME Automation Contract', approvedDomains: ['example.org'], transport, resolve,
  }), /allowlist/);
  await assert.rejects(() => captureIncomeOpportunityOfficialSource({
    url: 'https://procurement.example.org/listing', operatorName: 'Example Buyer',
    listingTitle: 'SME Automation Contract', approvedDomains: ['example.org'],
    transport: async () => ({ status: 302,
      headers: { get: (name: string) => name === 'location' ? 'https://attacker.example.net/fake' : null }, body: '' }),
    resolve,
  }), /allowlist/);
});

test('mismatched listing stays in review and no allowlist is a hard failure', async () => {
  const result = await captureIncomeOpportunityOfficialSource({
    url: 'https://example.org/listing', operatorName: 'Other Buyer',
    listingTitle: 'Other Contract', approvedDomains: ['example.org'], transport, resolve,
  });
  assert.equal(result.status, 'allowlisted_source_needs_review');
  assert.equal(result.operatorNameMatch, false);
  assert.equal(result.sourceTrust, 'unknown');
  await assert.rejects(() => captureIncomeOpportunityOfficialSource({
    url: 'https://example.org/listing', operatorName: 'Example Buyer',
    listingTitle: 'SME Automation Contract', approvedDomains: [], transport, resolve,
  }), /No owner-approved/);
});

test('rejects HTTP URLs and never falls back to ordinary fetch', async () => {
  await assert.rejects(() => captureIncomeOpportunityOfficialSource({
    url: 'http://example.org/listing', operatorName: 'Example Buyer',
    listingTitle: 'SME Automation Contract', approvedDomains: ['example.org'], transport, resolve,
  }), /HTTPS/);
  await assert.rejects(() => captureIncomeOpportunityOfficialSource({
    url: 'https://example.org/listing', operatorName: 'Example Buyer',
    listingTitle: 'SME Automation Contract', approvedDomains: ['example.org'], resolve,
  }), /Pinned primary-source transport/);
});
