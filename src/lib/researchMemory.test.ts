import test from 'node:test';
import assert from 'node:assert/strict';
import { buildResearchMemoryEntry, createResearchMemoryId } from './researchMemory.ts';
import type { FactVerificationResult } from './researchEvidence.ts';

const claims: FactVerificationResult[] = [
  {
    claim: 'Two sources report increased demand.',
    assessment: 'corroborated',
    confidence: 'moderate',
    supportingSources: ['alpha.example', 'beta.example'],
    contradictingSources: [],
    supportingSourceUrls: ['https://alpha.example/report', 'https://beta.example/data'],
    contradictingSourceUrls: [],
    independentSourceCount: 2,
    staleSourceCount: 0,
    reasons: ['Two independent domains support this claim.'],
    contextualEvidence: [],
  },
  {
    claim: 'The market will double next year.',
    assessment: 'insufficient',
    confidence: 'low',
    supportingSources: [],
    contradictingSources: [],
    supportingSourceUrls: [],
    contradictingSourceUrls: [],
    independentSourceCount: 0,
    staleSourceCount: 1,
    reasons: ['Evidence is insufficient.'],
    contextualEvidence: [],
  },
];

test('stores research review as searchable knowledge memory and preserves uncertainty', () => {
  const entry = buildResearchMemoryEntry({
    id: 'research-1',
    topic: 'Local market demand',
    createdAt: '2026-11-29T20:00:00.000Z',
    claims,
  });
  assert.equal(entry.category, 'lesson');
  assert.equal(entry.area, 'knowledge_experience');
  assert.equal(entry.outcome, 'correction');
  const stored = JSON.parse(entry.content);
  assert.equal(stored.recordType, 'research_evidence_review');
  assert.deepEqual(stored.sourceManifest, []);
  assert.equal(stored.claims[0].assessment, 'corroborated');
  assert.deepEqual(stored.claims[0].supportingSourceUrls, ['https://alpha.example/report', 'https://beta.example/data']);
  assert.deepEqual(stored.claims[0].contradictingSourceUrls, []);
  assert.equal(stored.claims[1].assessment, 'insufficient');
  assert.match(stored.interpretation, /not guarantees/);
  assert.ok(entry.tags.includes('phase-6'));
});

test('rejects malformed ids, timestamps, empty claims and oversized claim collections', () => {
  assert.throws(() => buildResearchMemoryEntry({ id: ' ', topic: 'Topic', createdAt: '2026-11-29', claims }), /id/);
  assert.throws(() => buildResearchMemoryEntry({ id: 'x', topic: 'Topic', createdAt: 'invalid', claims }), /timestamp/);
  assert.throws(() => buildResearchMemoryEntry({ id: 'x', topic: 'Topic', createdAt: '2026-11-29', claims: [] }), /1–50/);
  assert.throws(() => buildResearchMemoryEntry({ id: 'x', topic: 'Topic', createdAt: '2026-11-29', claims: Array(51).fill(claims[0]) }), /1–50/);
});

test('rejects malformed assessment records instead of persisting them', () => {
  assert.throws(() => buildResearchMemoryEntry({
    id: 'x',
    topic: 'Topic',
    createdAt: '2026-11-29',
    claims: [{ ...claims[0], assessment: 'certain' } as unknown as FactVerificationResult],
  }), /malformed/);
});


test('rejects malformed source provenance and credential-bearing URLs', () => {
  const base = { id: 'x', topic: 'Topic', createdAt: '2026-11-29', claims };
  assert.throws(() => buildResearchMemoryEntry({ ...base, sources: [] }), /1–5 retrieved sources/);
  assert.throws(() => buildResearchMemoryEntry({ ...base, sources: [
    { title: 'Unsafe', url: 'https://user:pass@example.com/report', publishedDate: null, content: 'Extract' },
  ] }), /unsafe URL/);
});

test('research identity is stable across source ordering and changes when evidence changes', () => {
  const sources = [
    { url: 'https://alpha.example/report', publishedDate: '2026-11-20', content: 'Alpha evidence' },
    { url: 'https://beta.example/report', publishedDate: '2026-11-21', content: 'Beta evidence' },
  ];
  const first = createResearchMemoryId({ topic: '  Local Market Demand ', createdAt: '2026-11-29T20:00:00.000Z', sources, claims });
  const reordered = createResearchMemoryId({ topic: 'local market demand', createdAt: '2026-11-29T20:00:00.000Z', sources: [...sources].reverse(), claims });
  assert.equal(first, reordered);
  assert.notEqual(first, createResearchMemoryId({ topic: 'local market demand', createdAt: '2026-11-30T20:00:00.000Z', sources, claims }));
  assert.notEqual(first, createResearchMemoryId({
    topic: 'local market demand',
    createdAt: '2026-11-29T20:00:00.000Z',
    sources: [{ ...sources[0], content: 'Changed alpha evidence' }, sources[1]],
    claims,
  }));
  assert.notEqual(first, createResearchMemoryId({
    topic: 'local market demand',
    createdAt: '2026-11-29T20:00:00.000Z',
    sources: [{ ...sources[0], title: 'Revised report title' }, sources[1]],
    claims,
  }));
  assert.notEqual(first, createResearchMemoryId({
    topic: 'local market demand',
    createdAt: '2026-11-29T20:00:00.000Z',
    sources,
    claims: [{ ...claims[0], assessment: 'insufficient' }, claims[1]],
  }));
});

test('persists validated provider provenance in the source manifest', () => {
  const entry = buildResearchMemoryEntry({
    id: 'research-provider-provenance',
    topic: 'Market demand',
    createdAt: '2026-11-29T20:00:00.000Z',
    claims,
    sources: [
      { title: 'Alpha', url: 'https://alpha.example/report', publishedDate: '2026-11-20', content: 'Evidence', retrievedByProviders: ['provider-beta', 'provider-alpha', 'provider-alpha'] },
    ],
  });
  const manifest = JSON.parse(entry.content).sourceManifest;
  assert.deepEqual(manifest[0].retrievedByProviders, ['provider-alpha', 'provider-beta']);
});

test('rejects invalid retrieval-provider identifiers in persisted provenance', () => {
  assert.throws(() => buildResearchMemoryEntry({
    id: 'research-provider-invalid',
    topic: 'Market demand',
    createdAt: '2026-11-29T20:00:00.000Z',
    claims,
    sources: [
      { title: 'Alpha', url: 'https://alpha.example/report', publishedDate: null, content: 'Evidence', retrievedByProviders: ['provider alpha'] },
    ],
  }), /malformed/);
});

test('research memory identity changes when retrieval-provider provenance changes', () => {
  const base = {
    topic: 'market demand', createdAt: '2026-11-29T20:00:00.000Z', claims,
    sources: [{ url: 'https://alpha.example/report', publishedDate: '2026-11-20', content: 'Alpha evidence' }],
  };
  const oneProvider = createResearchMemoryId({ ...base, sources: [{ ...base.sources[0], retrievedByProviders: ['provider-alpha'] }] });
  const twoProviders = createResearchMemoryId({ ...base, sources: [{ ...base.sources[0], retrievedByProviders: ['provider-alpha', 'provider-beta'] }] });
  assert.notEqual(oneProvider, twoProviders);
});

test('rejects provider outcome summaries with unknown or inconsistent provider IDs', () => {
  assert.throws(() => buildResearchMemoryEntry({
    id: 'research-invalid-summary', topic: 'Market demand', createdAt: '2026-11-29T20:00:00.000Z', claims,
    retrievalSummary: {
      providersAttempted: ['provider-alpha'],
      providersSucceeded: ['provider-beta'],
      providerFailures: [],
    },
  }), /summary is malformed/);
  assert.throws(() => buildResearchMemoryEntry({
    id: 'research-invalid-failure-code', topic: 'Market demand', createdAt: '2026-11-29T20:00:00.000Z', claims,
    retrievalSummary: {
      providersAttempted: ['provider-alpha'],
      providersSucceeded: [],
      providerFailures: [{ providerId: 'provider-alpha', reason: 'raw exception text' as never }],
    },
  }), /summary is malformed/);
});

test('research memory identity changes when provider availability changes', () => {
  const base = {
    topic: 'market demand', createdAt: '2026-11-29T20:00:00.000Z', claims,
    sources: [{ url: 'https://alpha.example/report', publishedDate: '2026-11-20', content: 'Alpha evidence' }],
  };
  const healthy = createResearchMemoryId({
    ...base, retrievalSummary: {
      providersAttempted: ['provider-alpha', 'provider-beta'],
      providersSucceeded: ['provider-alpha', 'provider-beta'], providerFailures: [],
    },
  });
  const degraded = createResearchMemoryId({
    ...base, retrievalSummary: {
      providersAttempted: ['provider-alpha', 'provider-beta'],
      providersSucceeded: ['provider-alpha'],
      providerFailures: [{ providerId: 'provider-beta', reason: 'provider_request_failed' }],
    },
  });
  assert.notEqual(healthy, degraded);
});

test('rejects incomplete or overlapping provider outcome partitions', () => {
  assert.throws(() => buildResearchMemoryEntry({
    id: 'research-incomplete-provider-outcome', topic: 'Market demand', createdAt: '2026-11-29T20:00:00.000Z', claims,
    retrievalSummary: {
      providersAttempted: ['provider-alpha', 'provider-beta'],
      providersSucceeded: ['provider-alpha'], providerFailures: [],
    },
  }), /summary is malformed/);
  assert.throws(() => buildResearchMemoryEntry({
    id: 'research-overlap-provider-outcome', topic: 'Market demand', createdAt: '2026-11-29T20:00:00.000Z', claims,
    retrievalSummary: {
      providersAttempted: ['provider-alpha'],
      providersSucceeded: ['provider-alpha'],
      providerFailures: [{ providerId: 'provider-alpha', reason: 'provider_request_failed' }],
    },
  }), /summary is malformed/);
});

test('persists numeric value-disagreement candidates without resolving them', () => {
  const entry = buildResearchMemoryEntry({
    id: 'research-numeric-conflict',
    topic: 'Quarterly sales',
    createdAt: '2026-11-30T12:00:00.000Z',
    claims: [{
      ...claims[0],
      reconciliation: {
        acceptedAssertionIds: ['assertion-a', 'assertion-b'],
        rejectedAssertionIds: [],
        comparisons: [{
          leftAssertionId: 'assertion-a',
          rightAssertionId: 'assertion-b',
          status: 'value_disagreement_candidate',
          reason: 'Reported values differ for the same declared scope.',
        }],
        unresolvedCount: 1,
        disclaimer: 'Candidate only; requires human review.',
      },
    }],
  });
  const stored = JSON.parse(entry.content);
  assert.equal(entry.outcome, 'correction');
  assert.equal(stored.claims[0].reconciliation.comparisons[0].status, 'value_disagreement_candidate');
  assert.equal(stored.claims[0].reconciliation.unresolvedCount, 1);
  assert.match(stored.claims[0].reconciliation.disclaimer, /human review/);
});


test('research memory identity changes when stable conflict lineage changes', () => {
  const withConflict: FactVerificationResult = {
    ...claims[0],
    reconciliation: {
      acceptedAssertionIds: ['left', 'right'],
      rejectedAssertionIds: [],
      comparisons: [{
        leftAssertionId: 'left',
        rightAssertionId: 'right',
        identityFingerprint: 'a'.repeat(64),
        status: 'contradiction_candidate',
        reason: 'Opposing directions require review.',
      }],
      unresolvedCount: 1,
      disclaimer: 'Structured assertion triage only.',
    },
  };
  const base = {
    topic: 'market demand',
    createdAt: '2026-11-29T20:00:00.000Z',
    sources: [{ url: 'https://alpha.example/report', publishedDate: '2026-11-20', content: 'Alpha evidence' }],
  };
  const first = createResearchMemoryId({ ...base, claims: [withConflict] });
  const changed = createResearchMemoryId({
    ...base,
    claims: [{
      ...withConflict,
      reconciliation: {
        ...withConflict.reconciliation!,
        comparisons: [{
          ...withConflict.reconciliation!.comparisons[0],
          identityFingerprint: 'b'.repeat(64),
        }],
      },
    }],
  });
  assert.notEqual(first, changed);
});


test('rejects oversized or malformed reconciliation metadata instead of truncating it', () => {
  const base = {
    id: 'research-bounded-reconciliation',
    topic: 'Market demand',
    createdAt: '2026-11-30T12:00:00.000Z',
  };
  const comparison = {
    leftAssertionId: 'assertion-a',
    rightAssertionId: 'assertion-b',
    status: 'contradiction_candidate' as const,
    reason: 'Requires human review.',
  };
  const oversized = {
    ...claims[0],
    reconciliation: {
      acceptedAssertionIds: ['assertion-a', 'assertion-b'],
      rejectedAssertionIds: [],
      comparisons: Array.from({ length: 496 }, () => ({ ...comparison })),
      unresolvedCount: 496,
      disclaimer: 'Candidate only.',
    },
  };
  assert.throws(() => buildResearchMemoryEntry({
    ...base, claims: [oversized],
  }), /malformed or oversized reconciliation metadata/);

  const malformed = {
    ...claims[0],
    reconciliation: {
      acceptedAssertionIds: ['assertion-a', 'assertion-a'],
      rejectedAssertionIds: [],
      comparisons: [comparison],
      unresolvedCount: 1,
      disclaimer: 'Candidate only.',
    },
  };
  assert.throws(() => buildResearchMemoryEntry({
    ...base, claims: [malformed],
  }), /malformed or oversized reconciliation metadata/);

  const inconsistentCount = {
    ...claims[0],
    reconciliation: {
      acceptedAssertionIds: ['assertion-a', 'assertion-b'],
      rejectedAssertionIds: [],
      comparisons: [comparison],
      unresolvedCount: 0,
      disclaimer: 'Candidate only.',
    },
  };
  assert.throws(() => buildResearchMemoryEntry({
    ...base, claims: [inconsistentCount],
  }), /malformed or oversized reconciliation metadata/);

  const overlappingPartition = {
    ...claims[0],
    reconciliation: {
      acceptedAssertionIds: ['assertion-a'],
      rejectedAssertionIds: ['assertion-a'],
      comparisons: [comparison],
      unresolvedCount: 1,
      disclaimer: 'Candidate only.',
    },
  };
  assert.throws(() => buildResearchMemoryEntry({
    ...base, claims: [overlappingPartition],
  }), /malformed or oversized reconciliation metadata/);
});
