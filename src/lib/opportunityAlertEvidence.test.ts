import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOpportunityAlertEvidenceEntries, createOpportunityAlertStableId } from './opportunityAlertEvidence.ts';
import type { OpportunityAlert } from './types.ts';

const alert = (overrides: Partial<OpportunityAlert> = {}): OpportunityAlert => ({
  id: 'alert-2026-001', interestTopic: 'SME automation',
  title: 'Inventory workflow opportunity', kind: 'Business',
  summary: 'A possible workflow automation opportunity.',
  profitabilityAnalysis: 'Potential revenue is an estimate, not verified.',
  riskAnalysis: 'Customer willingness to pay is unknown.',
  estimatedCapitalUsd: 0, verifiedSources: [],
  sourceReferences: [{ title: 'Market report', uri: 'https://publisher.example/report', publishedDate: '2026-11-20' }],
  evidenceStatus: 'source_referenced_model_analysis_not_independently_verified',
  sourceSupportedObservations: ['The report describes inventory workflow challenges.'],
  estimatesAndAssumptions: ['Pricing is an unverified assumption.'],
  nextAction: 'Validate customer demand through research.',
  status: 'new', createdAt: '2026-11-30T10:00:00.000Z', ...overrides,
});

test('preserves evidence and provenance without inventing signal scores', () => {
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
});

test('creates deterministic owner-bound IDs and rejects cross-owner ID reuse', () => {
  const first = buildOpportunityAlertEvidenceEntries([alert()], 'owner-1')[0];
  const second = buildOpportunityAlertEvidenceEntries([alert()], 'owner-1')[0];
  const otherOwner = buildOpportunityAlertEvidenceEntries([alert()], 'owner-2')[0];
  assert.equal(first.id, second.id);
  assert.notEqual(first.id, otherOwner.id);
  assert.equal(first.content, second.content);
  const revised = buildOpportunityAlertEvidenceEntries([alert({ summary: 'A materially revised observation.' })], 'owner-1')[0];
  assert.notEqual(first.id, revised.id, 'a changed observation must create a new immutable snapshot');
  assert.notEqual(first.content, revised.content);
});

test('records missing source references as explicitly uncorroborated', () => {
  const [entry] = buildOpportunityAlertEvidenceEntries([alert({ sourceReferences: undefined })], 'owner-1');
  const record = JSON.parse(entry.content);
  assert.equal(record.sourceReferences.length, 0);
  assert.equal(record.evidenceStatus, 'no_retrieved_source_references');
  assert.ok(record.limitations.some((item: string) => /not source-corroborated/i.test(item)));
  const [empty] = buildOpportunityAlertEvidenceEntries([alert({ sourceReferences: [] })], 'owner-1');
  assert.equal(JSON.parse(empty.content).sourceReferences.length, 0);
});

test('rejects unsafe source URLs and duplicate alert identities', () => {
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert({
    sourceReferences: [{ title: 'Unsafe', uri: 'javascript:alert(1)', publishedDate: null }],
  })], 'owner-1'), /safely recorded/);
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert(), alert()], 'owner-1'), /safely recorded/);
});

test('bounds batches and rejects invalid alert fields and owner identity', () => {
  assert.throws(() => buildOpportunityAlertEvidenceEntries(Array.from({ length: 21 }, (_, i) => alert({ id: `alert-${i}` })), 'owner-1'), /at most 20/);
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert({ createdAt: 'not-a-date' })], 'owner-1'), /safely recorded/);
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert({ estimatedCapitalUsd: Number.NaN })], 'owner-1'), /safely recorded/);
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert()], ' '), /authenticated owner/);
});


test('stable Radar identity survives wording normalization but remains owner and topic scoped', () => {
  const first = createOpportunityAlertStableId('owner-1', {
    kind: 'Business', interestTopic: 'SME Automation', title: 'Inventory Workflow Opportunity',
  });
  const normalized = createOpportunityAlertStableId('owner-1', {
    kind: 'Business', interestTopic: ' sme   automation ', title: 'INVENTORY workflow-opportunity',
  });
  assert.equal(first, normalized);
  assert.notEqual(first, createOpportunityAlertStableId('owner-2', {
    kind: 'Business', interestTopic: 'SME Automation', title: 'Inventory Workflow Opportunity',
  }));
  assert.notEqual(first, createOpportunityAlertStableId('owner-1', {
    kind: 'Business', interestTopic: 'Retail Automation', title: 'Inventory Workflow Opportunity',
  }));
});
