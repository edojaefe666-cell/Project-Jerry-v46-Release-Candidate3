import assert from 'node:assert/strict';
import test from 'node:test';
import { auditGscSeoPage, validateGscSeoPageSnapshot, validateGscSeoCrawlTarget, type GscSeoPageSnapshot } from './gscSeoAuditEngine.ts';

const now = Date.parse('2026-12-01T12:00:00.000Z');

function snapshot(overrides: Partial<GscSeoPageSnapshot> = {}): GscSeoPageSnapshot {
  return {
    url: 'https://example.com/products/workflow',
    fetchedAt: '2026-12-01T11:00:00.000Z',
    statusCode: 200,
    title: 'Workflow automation software for small teams',
    metaDescription: 'Explore practical workflow automation software for small teams, with clear tools to organize projects, tasks and customer work.',
    canonicalUrl: 'https://example.com/products/workflow',
    robotsIndexable: true,
    mobileFriendly: true,
    lcpMs: 1800,
    cls: 0.04,
    inpMs: 120,
    h1Count: 1,
    h2Count: 5,
    wordCount: 900,
    internalLinks: 8,
    structuredDataTypes: ['SoftwareApplication'],
    ...overrides
  };
}

test('healthy page snapshot receives a clean diagnostic score', () => {
  const audit = auditGscSeoPage(snapshot(), now);
  assert.equal(audit.score, 100);
  assert.deepEqual(audit.issues, []);
  assert.equal(audit.executionAuthorized, false);
  assert.match(audit.disclaimer, /not a Google ranking prediction/);
});

test('critical indexability and response issues rank before lower severity work', () => {
  const audit = auditGscSeoPage(snapshot({ statusCode: 404, robotsIndexable: false, mobileFriendly: false }), now);
  assert.equal(audit.issues[0].severity, 'critical');
  assert.deepEqual(audit.issues.slice(0, 2).map(issue => issue.code), ['http_status', 'not_indexable']);
  assert.ok(audit.score < 60);
});

test('missing title, description, H1, canonical and thin content produce actionable issues', () => {
  const audit = auditGscSeoPage(snapshot({
    title: '',
    metaDescription: '',
    canonicalUrl: null,
    h1Count: 0,
    wordCount: 120,
    internalLinks: 0,
    structuredDataTypes: []
  }), now);
  const codes = new Set(audit.issues.map(issue => issue.code));
  for (const code of ['missing_title', 'missing_meta_description', 'missing_canonical', 'missing_h1', 'thin_content', 'few_internal_links', 'no_structured_data']) {
    assert.ok(codes.has(code), `expected ${code}`);
  }
});

test('Core Web Vitals thresholds create specific recommendations', () => {
  const audit = auditGscSeoPage(snapshot({ lcpMs: 4200, cls: 0.25, inpMs: 450 }), now);
  const codes = new Set(audit.issues.map(issue => issue.code));
  assert.ok(codes.has('slow_lcp'));
  assert.ok(codes.has('high_cls'));
  assert.ok(codes.has('slow_inp'));
});

test('missing optional field metrics remain unknown rather than being treated as failures', () => {
  const audit = auditGscSeoPage(snapshot({ lcpMs: undefined, cls: undefined, inpMs: undefined }), now);
  assert.equal(audit.issues.some(issue => ['slow_lcp', 'high_cls', 'slow_inp'].includes(issue.code)), false);
});

test('rejects insecure URLs, malformed timestamps and invalid counts', () => {
  assert.throws(() => validateGscSeoPageSnapshot(snapshot({ url: 'http://example.com' }), now), /HTTPS/);
  assert.throws(() => validateGscSeoPageSnapshot(snapshot({ canonicalUrl: 'javascript:alert(1)' }), now), /HTTPS/);
  assert.throws(() => validateGscSeoPageSnapshot(snapshot({ fetchedAt: '2027-01-01T00:00:00.000Z' }), now), /future/);
  assert.throws(() => validateGscSeoPageSnapshot(snapshot({ h1Count: -1 }), now), /counts/);
});

test('rejects invalid performance metrics and unsafe future scoring time', () => {
  assert.throws(() => validateGscSeoPageSnapshot(snapshot({ cls: -0.1 }), now), /CLS/);
  assert.throws(() => validateGscSeoPageSnapshot(snapshot({ lcpMs: Number.NaN }), now), /LCP/);
  assert.throws(() => auditGscSeoPage(snapshot(), Number.NaN), /timestamp|time/i);
});


test('flags stale snapshots and cross-origin canonical URLs for manual verification', () => {
  const audit = auditGscSeoPage(snapshot({
    fetchedAt: '2026-11-01T11:00:00.000Z',
    canonicalUrl: 'https://cdn.example.net/products/workflow'
  }), now);
  const codes = new Set(audit.issues.map(issue => issue.code));
  assert.ok(codes.has('stale_snapshot'));
  assert.ok(codes.has('cross_origin_canonical'));
  assert.equal(audit.executionAuthorized, false);
});


test('crawl target policy rejects local hosts, IP literals and nonstandard ports', () => {
  for (const target of [
    'https://localhost/admin',
    'https://service.internal/data',
    'https://127.0.0.1/',
    'https://[::1]/',
    'https://example.com:8443/'
  ]) {
    assert.throws(() => validateGscSeoCrawlTarget(target));
  }
});

test('crawl target policy normalizes fragments but does not claim DNS safety', () => {
  const { validateGscSeoCrawlTarget } = requireSeoPolicy();
  assert.equal(validateGscSeoCrawlTarget('https://example.com/page#section').href, 'https://example.com/page');
});
