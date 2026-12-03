import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSeoClaimEvidence } from './seoClaimEvidence.ts';

test('accepts bounded owner-supplied evidence and labels it unverified', () => {
  const result = validateSeoClaimEvidence([{
    claim: 'The service is available in Lagos',
    sourceTitle: 'Official service page',
    sourceUrl: 'https://example.com/service',
    publishedAt: '2026-11-20',
  }]);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.records[0].verification, 'owner_supplied_unverified');
});

test('rejects credentials, non-http URLs, invalid dates and unknown fields', () => {
  for (const sourceUrl of ['javascript:alert(1)', 'https://user:pass@example.com']) {
    assert.equal(validateSeoClaimEvidence([{ claim: 'A factual claim', sourceTitle: 'Source', sourceUrl, publishedAt: '2026-11-20' }]).ok, false);
  }
  assert.equal(validateSeoClaimEvidence([{ claim: 'A factual claim', sourceTitle: 'Source', sourceUrl: 'https://example.com', publishedAt: '2026-02-30' }]).ok, false);
  assert.equal(validateSeoClaimEvidence([{ claim: 'A factual claim', sourceTitle: 'Source', sourceUrl: 'https://example.com', publishedAt: '2026-11-20', verified: true }]).ok, false);
});

test('enforces record count and claim bounds', () => {
  assert.equal(validateSeoClaimEvidence(Array.from({ length: 31 }, () => ({}))).ok, false);
  assert.equal(validateSeoClaimEvidence([{ claim: 'tiny', sourceTitle: 'Source', sourceUrl: 'https://example.com', publishedAt: '2026-11-20' }]).ok, false);
  assert.deepEqual(validateSeoClaimEvidence([]), { ok: true, records: [] });
});
