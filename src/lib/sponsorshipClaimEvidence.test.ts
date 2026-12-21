import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { extractSponsorshipClaimCandidates } from './sponsorshipClaimEvidence.ts';

const capturedAt = '2026-12-21T12:00:00.000Z';

test('captures category-specific source excerpts with offsets and immutable source digest', () => {
  const body = '<html><body><h1>Innovation Pilot</h1><p>Applicants must be eligible startups based in Nigeria.</p><p>Applications close on 30 January 2027.</p><p>The grant provides up to USD 5,000 in cloud credits.</p><p>No application fee is charged.</p></body></html>';
  const result = extractSponsorshipClaimCandidates({
    sourceUrl: 'https://fund.example.org/programme',
    fetchedAt: capturedAt,
    sourceBody: body,
  });
  assert.equal(result.sourceContentSha256, createHash('sha256').update(body).digest('hex'));
  assert.equal(result.fetchedAt, capturedAt);
  assert.equal(result.extractionMethod, 'deterministic_keyword_sentence_v1');
  for (const category of ['eligibility', 'geography', 'deadline', 'funding', 'fees']) {
    const item = result.candidates.find(candidate => candidate.category === category);
    assert.ok(item, `missing ${category}`);
    assert.equal(item.verificationStatus, 'not_verified');
    assert.equal(item.reviewStatus, 'human_verification_required');
    assert.ok(item.startOffset >= 0 && item.endOffset > item.startOffset);
  }
  assert.deepEqual(result.categoriesWithoutCandidates, []);
});

test('never treats missing keyword matches as proof that terms do not exist', () => {
  const result = extractSponsorshipClaimCandidates({
    sourceUrl: 'https://fund.example.org/programme',
    fetchedAt: capturedAt,
    sourceBody: '<p>Welcome to our innovation community.</p>',
  });
  assert.equal(result.candidates.length, 0);
  assert.deepEqual(result.categoriesWithoutCandidates, ['eligibility', 'geography', 'deadline', 'funding', 'fees']);
  assert.ok(result.limitations.some(item => /Absence of a match does not mean/.test(item)));
});

test('caps candidate count and excerpt length per category', () => {
  const body = Array.from({ length: 20 }, (_, i) => `<p>Applications close on date ${i}. ${'x'.repeat(600)}</p>`).join('');
  const result = extractSponsorshipClaimCandidates({
    sourceUrl: 'https://fund.example.org/programme',
    fetchedAt: capturedAt,
    sourceBody: body,
    maxCandidatesPerCategory: 2,
  });
  const deadlines = result.candidates.filter(item => item.category === 'deadline');
  assert.equal(deadlines.length, 2);
  assert.ok(deadlines.every(item => item.excerpt.length <= 500));
});

test('rejects non-HTTPS sources, invalid timestamps and oversized documents', () => {
  assert.throws(() => extractSponsorshipClaimCandidates({
    sourceUrl: 'http://fund.example.org/programme', fetchedAt: capturedAt, sourceBody: 'Deadline soon',
  }), /HTTPS/);
  assert.throws(() => extractSponsorshipClaimCandidates({
    sourceUrl: 'https://fund.example.org/programme', fetchedAt: 'not-a-date', sourceBody: 'Deadline soon',
  }), /timestamp/);
  assert.throws(() => extractSponsorshipClaimCandidates({
    sourceUrl: 'https://fund.example.org/programme', fetchedAt: capturedAt, sourceBody: 'x'.repeat(256_001),
  }), /256 KB/);
});
