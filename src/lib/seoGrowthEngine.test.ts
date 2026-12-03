import test from 'node:test';
import assert from 'node:assert/strict';
import { auditSeoPage } from './seoGrowthEngine';

test('flags missing technical and on-page SEO evidence without inventing a crawl', () => {
  const result = auditSeoPage({ url: 'https://example.com/page' });
  assert.equal(result.score, 100);
  assert.equal(result.evidenceCoverage, 0);
  assert.ok(result.findings.some(item => item.id === 'missing-title'));
  assert.ok(result.findings.some(item => item.id === 'missing-description'));
  assert.ok(result.findings.some(item => item.id === 'robots-unverified'));
  assert.match(result.limitations[0], /not a live crawl/i);
});

test('penalizes explicit indexing blockers and invalid canonical evidence', () => {
  const result = auditSeoPage({
    url: 'https://example.com/page',
    title: 'A clear and descriptive page title for visitors',
    metaDescription: 'A concise summary that explains the page and helps visitors decide whether it is relevant to their needs.',
    canonicalUrl: 'javascript:alert(1)',
    robotsMeta: 'index, noindex',
    headings: [{ level: 1, text: 'Page heading' }],
    robotsTxtChecked: true,
    robotsTxtAllowsPage: false,
  });
  assert.equal(result.score, 45);
  assert.ok(result.findings.some(item => item.id === 'noindex-directive' && item.severity === 'critical'));
  assert.ok(result.findings.some(item => item.id === 'robots-blocked' && item.severity === 'critical'));
  assert.ok(result.findings.some(item => item.id === 'invalid-canonical'));
});

test('recognizes a well-evidenced page and accessibility issues', () => {
  const result = auditSeoPage({
    url: 'https://example.com/guides',
    title: 'Practical Guide to Building a Small Business',
    metaDescription: 'Learn practical steps for validating a small business idea, understanding customers and planning a low-cost launch.',
    canonicalUrl: 'https://example.com/guides',
    robotsMeta: 'index,follow',
    language: 'en',
    viewportMeta: 'width=device-width, initial-scale=1',
    headings: [{ level: 1, text: 'Build a Small Business' }, { level: 2, text: 'Validate demand' }],
    images: [{ src: '/hero.webp', alt: '' }, { src: '/chart.webp', alt: 'Revenue chart' }],
    internalLinkCount: 3,
    externalLinkCount: 1,
    wordCount: 850,
    structuredDataTypes: ['Article'],
    sitemapAdvertised: true,
    robotsTxtChecked: true,
    robotsTxtAllowsPage: true,
    mobileUsable: true,
    performanceScore: 92,
  });
  assert.ok(result.score >= 90);
  assert.ok(result.findings.some(item => item.id === 'image-alt-missing'));
  assert.ok(result.evidenceCoverage >= 90);
});

test('does not recommend adding filler to meet a word-count threshold', () => {
  const result = auditSeoPage({ url: 'https://example.com/short', wordCount: 40 });
  const finding = result.findings.find(item => item.id === 'very-short-content');
  assert.ok(finding);
  assert.match(finding.recommendation, /do not add filler/i);
});

test('does not mistake nofollow for noindex', () => {
  const result = auditSeoPage({ url: 'https://example.com', robotsMeta: 'nofollow' });
  assert.equal(result.findings.some(item => item.id === 'noindex-directive'), false);
});
