import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPriorResearchContext } from './researchMemoryRetrieval.ts';
import type { MemoryEntry } from './types.ts';

function entry(id: string, retrievedAt: string, evidenceStatus = 'unverified_source_leads'): MemoryEntry {
  return {
    id, category: 'lesson', outcome: 'insight', tags: ['research'],
    title: 'Research leads: example', createdAt: retrievedAt,
    content: JSON.stringify({
      recordType: 'research_source_archive',
      query: 'solar business opportunities',
      retrievedAt,
      evidenceStatus,
      sources: [{
        title: 'Example source', url: 'https://example.com/source',
        publishedDate: null, evidenceStatus: 'unverified_source_lead',
      }],
    }),
  };
}

test('retrieves owner-supplied research archives and marks stale records for refresh', () => {
  const result = buildPriorResearchContext([
    entry('recent', '2026-11-20T00:00:00.000Z'),
    entry('old', '2026-09-01T00:00:00.000Z'),
  ], new Date('2026-11-30T00:00:00.000Z'));
  assert.equal(result.length, 2);
  assert.equal(result[0].freshness, 'current');
  assert.equal(result[1].freshness, 'stale');
  assert.equal(result[0].evidenceStatus, 'unverified_source_leads');
  assert.equal(result[0].sources[0].url, 'https://example.com/source');
});

test('ignores malformed, untrusted, and non-research memory entries', () => {
  const result = buildPriorResearchContext([
    { ...entry('bad-status', '2026-11-20T00:00:00.000Z'), content: entry('x', '2026-11-20T00:00:00.000Z', 'verified').content },
    { ...entry('bad-json', '2026-11-20T00:00:00.000Z'), content: '{not-json' },
    { ...entry('wrong-kind', '2026-11-20T00:00:00.000Z'), content: JSON.stringify({ recordType: 'goal' }) },
  ], new Date('2026-11-30T00:00:00.000Z'));
  assert.deepEqual(result, []);
});

test('rejects invalid freshness configuration and bounds returned archives', () => {
  assert.throws(() => buildPriorResearchContext([], new Date(), 0));
  const entries = Array.from({ length: 15 }, (_, i) => entry(String(i), '2026-11-20T00:00:00.000Z'));
  assert.equal(buildPriorResearchContext(entries, new Date('2026-11-30T00:00:00.000Z')).length, 10);
});
