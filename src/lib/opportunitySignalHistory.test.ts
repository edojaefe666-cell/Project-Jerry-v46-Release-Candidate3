import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOpportunitySignalTrend, type OpportunitySignalSnapshot } from './opportunitySignalHistory.ts';

const signal = (signalId: string, overrides: Partial<OpportunitySignalSnapshot['signals'][number]> = {}) => ({
  signalId, label: `${signalId} demand signal`, category: 'market-demand',
  direction: 'positive' as const, strength: 0.5, observedAt: '2026-11-20T00:00:00.000Z',
  sourceUrls: [`https://${signalId}.example/report`], confidence: 'low' as const,
  limitingFactors: ['Willingness to pay remains unverified'], ...overrides,
});
const snapshot = (id: string, signals: OpportunitySignalSnapshot['signals']): OpportunitySignalSnapshot => ({
  id, ownerScope: 'owner-scope-a', topic: 'SME workflow opportunity',
  observedAt: '2026-11-20T00:00:00.000Z', signals,
});

test('tracks new, recurring, strengthened, weakened and direction-changed signals with provenance', () => {
  const previous = snapshot('snapshot-1', [
    signal('steady', { strength: 0.5 }),
    signal('growing', { strength: 0.3 }),
    signal('fading', { strength: 0.8 }),
    signal('reversing', { direction: 'positive' }),
    signal('missing'),
  ]);
  const current = snapshot('snapshot-2', [
    signal('steady', { strength: 0.52 }),
    signal('growing', { strength: 0.7, sourceUrls: ['https://growing.example/new-report'] }),
    signal('fading', { strength: 0.4 }),
    signal('reversing', { direction: 'negative' }),
    signal('new-signal'),
  ]);
  const report = JSON.parse(buildOpportunitySignalTrend({
    previous, current, comparedAt: '2026-11-30T00:00:00.000Z',
  }).content);
  assert.deepEqual(report.changes.map((item: { signalId: string; status: string }) => [item.signalId, item.status]), [
    ['fading', 'weakened'], ['growing', 'strengthened'], ['missing', 'not_observed_in_refresh'],
    ['new-signal', 'new'], ['reversing', 'direction_changed'], ['steady', 'recurring'],
  ]);
  assert.deepEqual(report.summary, {
    newSignals: 1, recurringSignals: 1, strengthenedSignals: 1,
    weakenedSignals: 1, directionChangedSignals: 1, notObservedSignals: 1,
  });
  assert.deepEqual(report.changes.find((item: { signalId: string }) => item.signalId === 'growing').currentSourceUrls,
    ['https://growing.example/new-report']);
});

test('never labels a signal missing from the refreshed snapshot as resolved', () => {
  const previous = snapshot('snapshot-1', [signal('absent')]);
  const current = snapshot('snapshot-2', []);
  const report = JSON.parse(buildOpportunitySignalTrend({
    previous, current, comparedAt: '2026-11-30T00:00:00.000Z',
  }).content);
  assert.equal(report.changes[0].status, 'not_observed_in_refresh');
  assert.match(report.limitations.join(' '), /not resolved or ended/i);
});

test('rejects cross-owner snapshots and mismatched topics', () => {
  const previous = snapshot('snapshot-1', [signal('one')]);
  const otherOwner = { ...snapshot('snapshot-2', [signal('one')]), ownerScope: 'owner-scope-b' };
  assert.throws(() => buildOpportunitySignalTrend({
    previous, current: otherOwner, comparedAt: '2026-11-30T00:00:00.000Z',
  }), /same owner scope/);
  assert.throws(() => buildOpportunitySignalTrend({
    previous, current: { ...snapshot('snapshot-2', [signal('one')]), topic: 'Different opportunity' },
    comparedAt: '2026-11-30T00:00:00.000Z',
  }), /topics must match/);
});

test('rejects duplicate identities, unsafe provenance, and out-of-range strengths', () => {
  const valid = signal('one');
  assert.throws(() => buildOpportunitySignalTrend({
    previous: snapshot('snapshot-1', [valid, valid]), current: snapshot('snapshot-2', [valid]),
    comparedAt: '2026-11-30T00:00:00.000Z',
  }), /malformed/);
  assert.throws(() => buildOpportunitySignalTrend({
    previous: snapshot('snapshot-1', [signal('one', { sourceUrls: ['javascript:alert(1)'] })]),
    current: snapshot('snapshot-2', [valid]), comparedAt: '2026-11-30T00:00:00.000Z',
  }), /malformed/);
  assert.throws(() => buildOpportunitySignalTrend({
    previous: snapshot('snapshot-1', [signal('one', { strength: 1.1 })]),
    current: snapshot('snapshot-2', [valid]), comparedAt: '2026-11-30T00:00:00.000Z',
  }), /malformed/);
});

test('requires strict publication timestamps, chronological snapshots, and canonical URL uniqueness', () => {
  const previous = snapshot('snapshot-1', [signal('one')]);
  const current = snapshot('snapshot-2', [signal('one')]);
  assert.throws(() => buildOpportunitySignalTrend({
    previous, current: { ...current, observedAt: '11/30/2026' },
    comparedAt: '2026-11-30T00:00:00.000Z',
  }), /malformed/);
  assert.throws(() => buildOpportunitySignalTrend({
    previous, current: { ...current, observedAt: '2026-11-19T00:00:00.000Z' },
    comparedAt: '2026-11-30T00:00:00.000Z',
  }), /cannot precede/);
  assert.throws(() => buildOpportunitySignalTrend({
    previous: snapshot('snapshot-1', [signal('one', {
      sourceUrls: ['https://publisher.example/report#top', 'https://publisher.example/report#copy'],
    })]),
    current, comparedAt: '2026-11-30T00:00:00.000Z',
  }), /duplicate canonical source URLs/);
});

test('normalizes Unicode topic punctuation consistently without corrupting letters', () => {
  const previous = { ...snapshot('snapshot-1', [signal('one')]), topic: 'Café—SME workflow' };
  const current = { ...snapshot('snapshot-2', [signal('one')]), topic: 'CAFÉ SME   WORKFLOW' };
  const report = JSON.parse(buildOpportunitySignalTrend({
    previous, current, comparedAt: '2026-11-30T00:00:00.000Z',
  }).content);
  assert.equal(report.topic, 'CAFÉ SME   WORKFLOW');
});
