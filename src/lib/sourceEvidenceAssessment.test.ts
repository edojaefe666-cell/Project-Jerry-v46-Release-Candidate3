import test from 'node:test';
import assert from 'node:assert/strict';
import { assessResearchSources, normalizeAdmissibleSourceUrl } from './sourceEvidenceAssessment.ts';

const at = '2026-12-06T12:00:00.000Z';

test('admits HTTPS public hostnames and canonicalizes fragments', () => {
  assert.equal(normalizeAdmissibleSourceUrl('https://example.org/report#section'), 'https://example.org/report');
  assert.equal(normalizeAdmissibleSourceUrl('http://example.org/report'), null);
  assert.equal(normalizeAdmissibleSourceUrl('https://user:pass@example.org/report'), null);
  assert.equal(normalizeAdmissibleSourceUrl('https://localhost/report'), null);
  assert.equal(normalizeAdmissibleSourceUrl('https://api.localhost/report'), null);
  assert.equal(normalizeAdmissibleSourceUrl('https://127.0.0.1/report'), null);
  assert.equal(normalizeAdmissibleSourceUrl('https://[::1]/report'), null);
  assert.equal(normalizeAdmissibleSourceUrl('https://example.org:8443/report'), null);
  assert.equal(normalizeAdmissibleSourceUrl('javascript:alert(1)'), null);
});

test('marks admissible source summaries unverified and preserves raw date metadata', () => {
  const result = assessResearchSources([{
    title: 'A report', url: 'https://example.org/report', publishedDate: '2026-01-02',
    content: 'A provider-supplied summary.',
  }], at);
  assert.equal(result.claimVerification, 'not_performed');
  assert.equal(result.assessedAt, at);
  assert.equal(result.sources[0].status, 'provider_summary_unverified');
  assert.equal(result.sources[0].publishedDateRaw, '2026-01-02');
  assert.equal(result.sources[0].publishedDateIso, '2026-01-02T00:00:00.000Z');
  assert.equal(result.conflicts.length, 0);
  assert.match(result.summary, /no claim-level fact-check/);
});

test('flags missing metadata and invalid publication dates without upgrading evidence', () => {
  const result = assessResearchSources([
    { title: '', url: 'https://example.org/a', publishedDate: 'not-a-date', content: '' },
    { title: 'Unsafe', url: 'http://example.org/b', publishedDate: null, content: 'Text' },
  ], at);
  assert.equal(result.sources[0].status, 'inadmissible');
  assert.deepEqual(result.sources[0].issues.sort(), ['missing_content', 'missing_title', 'unparseable_publication_date']);
  assert.equal(result.sources[1].status, 'inadmissible');
  assert.ok(result.sources[1].issues.includes('source_url_not_admissible'));
});

test('detects duplicate canonical URLs with conflicting content digests', () => {
  const result = assessResearchSources([
    { title: 'First', url: 'https://example.org/report#one', publishedDate: null, content: 'Claim A' },
    { title: 'Second', url: 'https://example.org/report#two', publishedDate: null, content: 'Claim B' },
  ], at);
  assert.equal(result.conflicts.length, 1);
  assert.deepEqual(result.conflicts[0].sourceIndexes, [0, 1]);
  assert.equal(result.sources[0].status, 'conflicting_evidence');
  assert.equal(result.sources[1].status, 'conflicting_evidence');
});

test('does not flag identical duplicate content as a content conflict', () => {
  const result = assessResearchSources([
    { title: 'First', url: 'https://example.org/report', publishedDate: null, content: 'Same text' },
    { title: 'Second', url: 'https://example.org/report#fragment', publishedDate: null, content: 'Same text' },
  ], at);
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.sources[0].status, 'provider_summary_unverified');
  assert.equal(result.sources[1].status, 'provider_summary_unverified');
});

test('rejects an invalid assessment timestamp', () => {
  assert.throws(() => assessResearchSources([], 'invalid'), /timestamp must be valid/);
});
