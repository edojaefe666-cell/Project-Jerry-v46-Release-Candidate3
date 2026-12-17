import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGscResearchRegistry,
  registerGscResearchSource,
  registerGscResearchClaim,
  assessGscResearchClaim
} from './gscResearchSourceRegistry.ts';

const now = Date.parse('2026-12-01T12:00:00.000Z');
const source = {
  id: 'source-official-1', url: 'https://example.com/pricing',
  publisher: 'Example official pricing page', kind: 'official_company' as const,
  accessedAt: '2026-12-01T10:00:00.000Z', publishedAt: '2026-11-30T10:00:00.000Z',
  review: 'reviewed' as const
};

test('registers HTTPS source provenance and assesses sourced claims with caveats', () => {
  let registry = createGscResearchRegistry();
  registry = registerGscResearchSource(registry, source, now);
  registry = registerGscResearchClaim(registry, {
    id: 'claim-price', text: 'Published plan price is $10 per month',
    kind: 'sourced_fact', sourceIds: [source.id], confidence: 0.9,
    countryCodes: ['US'], currency: 'USD', recordedAt: '2026-12-01T11:00:00.000Z'
  }, now);
  const assessment = assessGscResearchClaim(registry, 'claim-price', now);
  assert.equal(assessment.disposition, 'usable_with_caveat');
  assert.equal(assessment.sourceCount, 1);
});

test('unreviewed sources and estimates require review', () => {
  let registry = createGscResearchRegistry();
  registry = registerGscResearchSource(registry, { ...source, review: 'unreviewed' }, now);
  registry = registerGscResearchClaim(registry, {
    id: 'claim-estimate', text: 'Potential customer demand may be growing',
    kind: 'estimate', sourceIds: [source.id], confidence: 0.55,
    countryCodes: ['GB'], recordedAt: '2026-12-01T11:00:00.000Z'
  }, now);
  assert.equal(assessGscResearchClaim(registry, 'claim-estimate', now).disposition, 'needs_review');
});

test('rejected sources block claims', () => {
  let registry = createGscResearchRegistry();
  registry = registerGscResearchSource(registry, { ...source, review: 'rejected' }, now);
  registry = registerGscResearchClaim(registry, {
    id: 'claim-rejected', text: 'Claim based on rejected page',
    kind: 'sourced_fact', sourceIds: [source.id], confidence: 0.8,
    countryCodes: ['CA'], recordedAt: '2026-12-01T11:00:00.000Z'
  }, now);
  assert.equal(assessGscResearchClaim(registry, 'claim-rejected', now).disposition, 'blocked');
});

test('rejects HTTP URLs, future dates and unknown source references', () => {
  const empty = createGscResearchRegistry();
  assert.throws(() => registerGscResearchSource(empty, { ...source, url: 'http://example.com' }, now), /HTTPS/);
  assert.throws(() => registerGscResearchSource(empty, { ...source, accessedAt: '2026-12-02T00:00:00.000Z' }, now), /future/);
  assert.throws(() => registerGscResearchClaim(empty, {
    id: 'claim-unknown', text: 'Unproven fact', kind: 'sourced_fact',
    sourceIds: ['missing'], confidence: 0.9, countryCodes: ['US'],
    recordedAt: '2026-12-01T11:00:00.000Z'
  }, now), /unregistered/);
});

test('old supporting evidence is routed to review', () => {
  let registry = createGscResearchRegistry();
  registry = registerGscResearchSource(registry, {
    ...source, accessedAt: '2026-10-01T10:00:00.000Z', publishedAt: '2026-09-30T10:00:00.000Z'
  }, now);
  registry = registerGscResearchClaim(registry, {
    id: 'claim-stale', text: 'Old pricing reference',
    kind: 'sourced_fact', sourceIds: [source.id], confidence: 0.8,
    countryCodes: ['AU'], recordedAt: '2026-12-01T11:00:00.000Z'
  }, now);
  assert.equal(assessGscResearchClaim(registry, 'claim-stale', now).disposition, 'needs_review');
});
