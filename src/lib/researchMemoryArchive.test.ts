import test from 'node:test';
import assert from 'node:assert/strict';
import { createResearchMemoryEntry } from './researchMemoryArchive.ts';

const report = {
  query: 'solar business opportunities in Nigeria',
  sources: [{
    title: 'Example source',
    url: 'https://example.com/report#section',
    publishedDate: '2026-11-29T10:00:00.000Z',
    content: 'A source excerpt.',
  }],
  status: 'sources_found' as const,
  sourceCount: 1,
  evidenceWarning: 'Search results are leads, not verified facts.',
};

test('research archive preserves source references and unverified evidence status', () => {
  const entry = createResearchMemoryEntry(report, 'research-1', '2026-11-30T12:00:00.000Z');
  assert.equal(entry.category, 'lesson');
  assert.equal(entry.outcome, 'insight');
  const saved = JSON.parse(entry.content);
  assert.equal(saved.recordType, 'research_source_archive');
  assert.equal(saved.evidenceStatus, 'unverified_source_leads');
  assert.equal(saved.sources[0].evidenceStatus, 'unverified_source_lead');
  assert.equal(saved.sources[0].url, 'https://example.com/report#section');
});

test('research archive rejects malformed source references and excessive source counts', () => {
  assert.throws(() => createResearchMemoryEntry({
    ...report,
    sources: [{ ...report.sources[0], url: 'javascript:alert(1)' }],
  }, 'research-2'));
  assert.throws(() => createResearchMemoryEntry({
    ...report,
    sources: Array.from({ length: 6 }, () => report.sources[0]),
    sourceCount: 6,
  }, 'research-3'));
});

test('research archive bounds stored excerpts and validates report metadata', () => {
  const entry = createResearchMemoryEntry({
    ...report,
    sources: [{ ...report.sources[0], content: 'x'.repeat(10_000) }],
  }, 'research-4');
  assert.equal(JSON.parse(entry.content).sources[0].excerpt.length, 1200);
  assert.throws(() => createResearchMemoryEntry({ ...report, sourceCount: 0 }, 'research-5'));
});
