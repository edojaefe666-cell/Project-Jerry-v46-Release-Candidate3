import test from 'node:test';
import assert from 'node:assert/strict';
import { assessResearchEvidenceQuality } from './researchEvidenceQuality.ts';

const asOf = new Date('2026-11-30T00:00:00.000Z');
const base = {
  sourceUrl: 'https://publisher.example/report',
  retrieved: true,
  quoteValidated: true,
  relevance: 0.9,
  publishedAt: '2026-11-20',
  publisherIdentityVerified: true,
  contentFingerprintValid: true,
  asOf,
};

test('high evidence metadata quality is deterministic and fully explained', () => {
  const result = assessResearchEvidenceQuality(base);
  assert.equal(result.score, 98);
  assert.equal(result.band, 'high');
  assert.deepEqual(result.components, {
    retrieved: 20, quoteValidation: 25, relevance: 18,
    recency: 15, publisherIdentity: 10, contentIntegrity: 10,
  });
  assert.match(result.disclaimer, /not claim verification/);
});

test('missing provenance and stale metadata lower quality with explicit limitations', () => {
  const result = assessResearchEvidenceQuality({
    ...base, retrieved: false, quoteValidated: false, relevance: 0.2,
    publishedAt: '2020-01-01', publisherIdentityVerified: false, contentFingerprintValid: false,
  });
  assert.equal(result.score, 0);
  assert.equal(result.band, 'low');
  assert.equal(result.limitations.length, 6);
});

test('ambiguous, impossible, timezone-less and future dates earn no recency points', () => {
  for (const publishedAt of ['2026-02-30', '11/20/2026', '2026-11-20T12:00:00', '2099-01-01']) {
    const result = assessResearchEvidenceQuality({ ...base, publishedAt });
    assert.equal(result.components.recency, 0);
    assert.ok(result.limitations.some(item => /date/.test(item)));
  }
});

test('quality score never substitutes for retrieval or quotation validation', () => {
  const result = assessResearchEvidenceQuality({
    ...base, retrieved: false, quoteValidated: false,
  });
  assert.equal(result.components.retrieved, 0);
  assert.equal(result.components.quoteValidation, 0);
  assert.ok(result.score < 80);
});

test('rejects unsafe URLs and malformed quality metadata', () => {
  assert.throws(() => assessResearchEvidenceQuality({ ...base, sourceUrl: 'javascript:alert(1)' }), /HTTP/);
  assert.throws(() => assessResearchEvidenceQuality({ ...base, relevance: 2 }), /malformed/);
  assert.throws(() => assessResearchEvidenceQuality({ ...base, asOf: new Date(Number.NaN) }), /valid date/);
});
