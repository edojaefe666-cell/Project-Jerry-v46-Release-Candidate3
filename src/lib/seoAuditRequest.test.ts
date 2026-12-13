import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSeoPageEvidence } from './seoAuditRequest';

test('accepts bounded supplied HTTP evidence without requiring a live crawl', () => {
  const result = validateSeoPageEvidence({
    url: 'https://example.com/page',
    title: 'A useful page title',
    headings: [{ level: 1, text: 'Main topic' }],
    images: [{ src: '/hero.webp', alt: 'Hero image' }],
    robotsTxtChecked: true,
    robotsTxtAllowsPage: true,
  });
  assert.equal(result.ok, true);
});

test('rejects non-HTTP URLs, embedded credentials and oversized fields', () => {
  assert.equal(validateSeoPageEvidence({ url: 'file:///etc/passwd' }).ok, false);
  assert.equal(validateSeoPageEvidence({ url: 'https://user:pass@example.com/' }).ok, false);
  assert.equal(validateSeoPageEvidence({ url: 'https://example.com', title: 'x'.repeat(301) }).ok, false);
});

test('rejects unbounded arrays, malformed headings and unsupported fields', () => {
  assert.equal(validateSeoPageEvidence({ url: 'https://example.com', headings: Array.from({ length: 101 }, () => ({ level: 1, text: 'x' })) }).ok, false);
  assert.equal(validateSeoPageEvidence({ url: 'https://example.com', headings: [{ level: 7, text: 'x' }] }).ok, false);
  assert.equal(validateSeoPageEvidence({ url: 'https://example.com', executable: 'not accepted' }).ok, false);
});

test('rejects invalid numeric evidence rather than silently clamping it', () => {
  assert.equal(validateSeoPageEvidence({ url: 'https://example.com', performanceScore: 101 }).ok, false);
  assert.equal(validateSeoPageEvidence({ url: 'https://example.com', internalLinkCount: -1 }).ok, false);
  assert.equal(validateSeoPageEvidence({ url: 'https://example.com', wordCount: 1.5 }).ok, false);
});
