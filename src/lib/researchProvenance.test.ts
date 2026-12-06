import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { validateResearchProvenance, type ResearchProvenanceRecord } from './researchProvenance.ts';
import type { ResearchSource } from './liveResearch.ts';

const sources: ResearchSource[] = [{
  title: 'Primary report',
  url: 'https://example.org/report',
  publishedDate: '2026-01-01T00:00:00.000Z',
  content: 'Provider summary for the original research result.',
}];
const excerpt = 'Extracted original source text for provenance checking.';
const hash = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
function record(overrides: Partial<ResearchProvenanceRecord> = {}): ResearchProvenanceRecord {
  return {
    requestedUrl: sources[0].url, status: 'retrieved', finalUrl: 'https://example.org/report',
    fetchedAt: '2026-12-06T00:00:01.000Z', contentType: 'text/html',
    bodySha256: hash('<html>source</html>'), providerTitleSha256: hash(sources[0].title),
    providerSummarySha256: hash(sources[0].content), extractedTextSha256: hash(excerpt),
    excerpt, redirects: 0, redirectChain: [sources[0].url],
    ...overrides,
  };
}

test('accepts complete provider-to-page-to-extracted-text provenance', () => {
  assert.deepEqual(validateResearchProvenance(sources, [record()]), { valid: true, errors: [] });
});

test('rejects missing, duplicate and substituted provider records', () => {
  assert.ok(validateResearchProvenance(sources, []).errors.some((error) => error.includes('count')));
  assert.ok(validateResearchProvenance(sources, [record(), record()]).errors.some((error) => error.includes('Duplicate provenance')));
  assert.ok(validateResearchProvenance(sources, [record({ requestedUrl: 'https://other.example/' })]).errors.some((error) => error.includes('does not match')));
});

test('rejects provider title and summary fingerprint substitution', () => {
  const result = validateResearchProvenance(sources, [record({
    providerTitleSha256: hash('forged title'), providerSummarySha256: hash('forged summary'),
  })]);
  assert.ok(result.errors.some((error) => error.includes('title fingerprint')));
  assert.ok(result.errors.some((error) => error.includes('summary fingerprint')));
});

test('rejects broken redirect chains and inconsistent redirect counts', () => {
  const broken = validateResearchProvenance(sources, [record({
    finalUrl: 'https://final.example/page',
    redirectChain: [sources[0].url, 'https://middle.example/page'],
    redirects: 0,
  })]);
  assert.ok(broken.errors.some((error) => error.includes('does not connect')));
  assert.ok(broken.errors.some((error) => error.includes('Redirect count')));
});

test('rejects invalid page and extracted-text fingerprints', () => {
  const result = validateResearchProvenance(sources, [record({
    bodySha256: 'not-a-digest',
    extractedTextSha256: hash('different extracted content'),
  })]);
  assert.ok(result.errors.some((error) => error.includes('raw-body digest')));
  assert.ok(result.errors.some((error) => error.includes('Extracted-text fingerprint')));
});

test('allows a source retrieval failure only when no success metadata is claimed', () => {
  const failed: ResearchProvenanceRecord = { requestedUrl: sources[0].url, status: 'failed' };
  assert.deepEqual(validateResearchProvenance(sources, [failed]), { valid: true, errors: [] });
  assert.ok(validateResearchProvenance(sources, [{ ...failed, finalUrl: 'https://example.org/' }]).errors.some((error) => error.includes('partial success')));
});
