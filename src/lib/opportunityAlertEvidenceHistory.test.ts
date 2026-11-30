import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOpportunityAlertEvidenceEntries } from './opportunityAlertEvidence.ts';
import { compareOpportunityAlertEvidence, getOpportunityEvidenceIdentityKey, parseOpportunityAlertEvidenceEntry } from './opportunityAlertEvidenceHistory.ts';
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

test('preserves source provenance and analysis caveats without inventing signal scores', () => {
  const [entry] = buildOpportunityAlertEvidenceEntries([alert()], 'owner-1');
  const record = parseOpportunityAlertEvidenceEntry(entry);
  assert.ok(record);
  assert.equal(record.alertId, 'alert-2026-001');
  assert.equal(record.sourceReferences[0].uri, 'https://publisher.example/report');
  const raw = JSON.parse(entry.content);
  assert.equal('strength' in raw, false);
  assert.equal('confidence' in raw, false);
  assert.equal('direction' in raw, false);
});

test('records alerts without sources as explicitly uncorroborated instead of failing the scan', () => {
  const [entry] = buildOpportunityAlertEvidenceEntries([alert({ sourceReferences: undefined })], 'owner-1');
  const record = parseOpportunityAlertEvidenceEntry(entry);
  assert.ok(record);
  assert.equal(record.sourceReferences.length, 0);
  assert.equal(record.evidenceStatus, 'no_retrieved_source_references');
  assert.ok(record.limitations.some(item => /not source-corroborated/i.test(item)));
});

test('uses deterministic memory identity and rejects duplicate alert IDs', () => {
  const first = buildOpportunityAlertEvidenceEntries([alert()], 'owner-1')[0];
  const second = buildOpportunityAlertEvidenceEntries([alert()], 'owner-1')[0];
  assert.equal(first.id, second.id);
  assert.notEqual(first.id, buildOpportunityAlertEvidenceEntries([alert()], 'owner-2')[0].id);
  assert.equal(first.content, second.content);
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert(), alert()], 'owner-1'), /safely recorded/);
});

test('rejects unsafe source URLs and bounded malformed evidence records', () => {
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert({
    sourceReferences: [{ title: 'Unsafe', uri: 'javascript:alert(1)', publishedDate: null }],
  })], 'owner-1'), /safely recorded/);
  const [entry] = buildOpportunityAlertEvidenceEntries([alert()], 'owner-1');
  assert.equal(parseOpportunityAlertEvidenceEntry({ ...entry, content: '{broken' }), null);
  assert.equal(parseOpportunityAlertEvidenceEntry({ ...entry, content: 'x'.repeat(64_001) }), null);
  assert.equal(parseOpportunityAlertEvidenceEntry({ ...entry, tags: ['unrelated'] }), null);
});

test('bounds evidence batch size and rejects invalid alert timestamps', () => {
  assert.throws(() => buildOpportunityAlertEvidenceEntries(Array.from({ length: 21 }, (_, i) => alert({ id: `alert-${i}` })), 'owner-1'), /at most 20/);
  assert.throws(() => buildOpportunityAlertEvidenceEntries([alert({ createdAt: 'not-a-date' })], 'owner-1'), /safely recorded/);
});

test('compares successive evidence snapshots without inventing market signal scores', () => {
  const firstEntry = buildOpportunityAlertEvidenceEntries([alert()], 'owner-1')[0];
  const secondEntry = buildOpportunityAlertEvidenceEntries([alert({
    summary: 'Updated analysis after a new report.',
    sourceReferences: [
      { title: 'Market report', uri: 'https://publisher.example/report', publishedDate: '2026-11-20' },
      { title: 'New independent report', uri: 'https://another.example/research', publishedDate: '2026-11-29' },
    ],
    createdAt: '2026-11-30T11:00:00.000Z',
  })], 'owner-1')[0];
  const first = parseOpportunityAlertEvidenceEntry(firstEntry);
  const second = parseOpportunityAlertEvidenceEntry(secondEntry);
  assert.ok(first && second);
  const lineage = compareOpportunityAlertEvidence(first, second);
  assert.ok(lineage.changes.includes('source_added'));
  assert.ok(lineage.changes.includes('analysis_changed'));
  assert.equal(lineage.addedSourceUrls[0], 'https://another.example/research');
  assert.equal('strength' in lineage, false);
  assert.equal('confidence' in lineage, false);
});

test('absence from a refresh is never described as resolved', () => {
  const [entry] = buildOpportunityAlertEvidenceEntries([alert()], 'owner-1');
  const record = parseOpportunityAlertEvidenceEntry(entry);
  assert.ok(record);
  const lineage = compareOpportunityAlertEvidence(record, null);
  assert.deepEqual(lineage.changes, ['not_observed_in_refresh']);
  assert.ok(lineage.limitations.some(item => /does not mean.*resolved/i.test(item)));
});


test('matches legacy random-ID snapshots by normalized opportunity identity', () => {
  const [entry] = buildOpportunityAlertEvidenceEntries([alert()], 'owner-1');
  const record = parseOpportunityAlertEvidenceEntry(entry);
  assert.ok(record);
  const legacy = { ...record, memoryId: 'legacy-memory-id', alertId: 'legacy-random-uuid' };
  const current = { ...record, alertId: 'radar-stable-id', topic: ' SME   AUTOMATION ', title: 'INVENTORY workflow-opportunity' };
  assert.equal(getOpportunityEvidenceIdentityKey(legacy), getOpportunityEvidenceIdentityKey(current));
});
