import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOpportunityAlertEvidenceEntries } from './opportunityAlertEvidence.ts';
import type { OpportunityAlert } from './types.ts';

const alert = (overrides: Partial<OpportunityAlert> = {}): OpportunityAlert => ({
  id: 'alert-2026-001',
  interestTopic: 'SME automation',
  title: 'Inventory workflow opportunity',
  kind: 'Business',
  summary: 'A possible workflow automation opportunity.',
  profitabilityAnalysis: 'Potential revenue is an estimate, not verified.',
  riskAnalysis: 'Customer willingness to pay is unknown.',
  estimatedCapitalUsd: 0,
  verifiedSources: [],
  sourceReferences: [{ title: 'Market report', uri: 'https://publisher.example/report', publishedDate: '2026-11-20' }],
  evidenceStatus: 'source_referenced_model_analysis_not_independently_verified',
  sourceSupportedObservations: ['The report describes inventory workflow challenges.'],
  estimatesAndAssumptions: ['Pricing is an unverified assumption.'],
  nextAction: 'Validate customer demand through research.',
  status: 'new',
  createdAt: '2026-11-30T10:00:00.000Z',
  ...overrides,
});

test('preserves alert evidence and provenance without inventing signal scores', () => {
  const [entry] = buildOpportunityAlertEvidenceEntries([alert()], 'owner-1');
  const record = JSON.parse(entry.content);
  assert.equal(entry.area, 'knowledge_experience');
  assert.equal(record.alertId, 'alert-2026-001');
  assert.equal(record.sourceReferences[0].uri, 'https://publisher.example/report');
  assert.equal(record.sourceSupportedObservations.length, 1);
  assert.equal(record.estimatesAndAssumptions.length, 1);
  assert.equal('strength' in record, false);
  assert.equal('confidence' in record, false);
  assert.equal('direction' in record, false);
  assert.ok(record.limitations.some((item: string) => /not independently verify/i.test(item)));
});

test('uses deterministic owner-memory identity for idempotent repeated persistence', () => {
  const first = buildOpportunityAlertEvidenceEntries([alert()])[0];
  const second = buildOpportunityAlertEvidenceEntries([alert()])[0];
  assert.equal(first.id, second.id);
  assert.equal(first.content, second.content);
});

test('rejects unsafe URLs, duplicate alert identities, and empty source manifests', () => {
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert({
    sourceReferences: [{ title: 'Unsafe', uri: 'javascript:alert(1)', publishedDate: null }],
  })], 'owner-1'), /safely recorded/);
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert(), alert()], 'owner-1'), /safely recorded/);
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert({ sourceReferences: [] })]), /safely recorded/);
});

test('bounds the batch and rejects missing source references rather than persisting unsupported alerts', () => {
  assert.throws(() => buildOpportunityAlertEvidenceEntries(Array.from({ length: 21 }, (_, i) => alert({ id: `alert-${i}` })), 'owner-1'), /at most 20/);
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert({ sourceReferences: undefined })], 'owner-1'), /safely recorded/);
});
