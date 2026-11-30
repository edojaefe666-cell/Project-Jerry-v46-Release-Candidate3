import test from 'node:test';
import assert from 'node:assert/strict';
import { mergePersistedOpportunityAlerts, parseOpportunityScan } from './opportunityScan';

const sources = [{ title: 'Market report', url: 'https://example.com/report', publishedDate: null, content: 'Demand evidence' }];
const entry = {
  interestTopic: 'AI services', title: 'Workflow automation service', kind: 'Business',
  summary: 'A source-supported customer problem.', profitabilityAnalysis: 'Margins remain an estimate.',
  riskAnalysis: 'Customer acquisition risk.', estimatedCapitalUsd: 800,
  sourceUrls: ['https://example.com/report'], sourceSupportedObservations: ['The report describes demand.'],
  estimatesAndAssumptions: ['Pricing is assumed.'], nextAction: 'Interview potential customers.',
};

test('binds opportunity evidence to exact retrieved URLs and labels budget fit', () => {
  const alerts = parseOpportunityScan({
    raw: JSON.stringify([entry]), sources, interests: ['AI services'], availableCapitalUsd: 500,
    now: new Date('2026-11-26T12:00:00.000Z'),
  });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].capitalFit, 'above_budget');
  assert.equal(alerts[0].verifiedSources.length, 0);
  assert.equal(alerts[0].sourceReferences?.[0].uri, sources[0].url);
  assert.equal(alerts[0].evidenceStatus, 'source_referenced_model_analysis_not_independently_verified');
});

test('rejects malformed JSON, empty lists, and opportunities with unrecognized URLs', () => {
  assert.throws(() => parseOpportunityScan({ raw: '{bad', sources, interests: ['AI services'], availableCapitalUsd: 1000 }));
  assert.throws(() => parseOpportunityScan({ raw: '[]', sources, interests: ['AI services'], availableCapitalUsd: 1000 }));
  assert.throws(() => parseOpportunityScan({
    raw: JSON.stringify([{ ...entry, sourceUrls: ['https://attacker.example/fake'] }]),
    sources, interests: ['AI services'], availableCapitalUsd: 1000,
  }), /matching retrieved source/);
});

test('rejects invalid capital estimates and missing required model fields', () => {
  assert.throws(() => parseOpportunityScan({
    raw: JSON.stringify([{ ...entry, estimatedCapitalUsd: '800' }]),
    sources, interests: ['AI services'], availableCapitalUsd: 1000,
  }), /capital estimate/);
  assert.throws(() => parseOpportunityScan({
    raw: JSON.stringify([{ ...entry, title: '' }]),
    sources, interests: ['AI services'], availableCapitalUsd: 1000,
  }), /title/);
});


test('rejects missing or malformed research context before interpreting model output', () => {
  assert.throws(() => parseOpportunityScan({
    raw: JSON.stringify([entry]), sources, interests: [], availableCapitalUsd: 1000,
  }), /research interest/);
  assert.throws(() => parseOpportunityScan({
    raw: JSON.stringify([entry]), sources, interests: ['  '], availableCapitalUsd: 1000,
  }), /research interest/);
  assert.throws(() => parseOpportunityScan({
    raw: JSON.stringify([entry]), sources, interests: ['AI services'], availableCapitalUsd: -1,
  }), /Available capital/);
  assert.throws(() => parseOpportunityScan({
    raw: JSON.stringify([entry]), sources: [], interests: ['AI services'], availableCapitalUsd: 1000,
  }), /HTTPS references/);
  assert.throws(() => parseOpportunityScan({
    raw: JSON.stringify([entry]), sources: [{ ...sources[0], url: 'http://example.com/report' }],
    interests: ['AI services'], availableCapitalUsd: 1000,
  }), /HTTPS references/);
  assert.throws(() => parseOpportunityScan({
    raw: 'x'.repeat(100_001), sources, interests: ['AI services'], availableCapitalUsd: 1000,
  }), /supported size/);
});


test('persists only unique research findings and bounds owner opportunity history', () => {
  const first = parseOpportunityScan({
    raw: JSON.stringify([entry]), sources, interests: ['AI services'], availableCapitalUsd: 1000,
    now: new Date('2026-11-26T12:00:00.000Z'),
  })[0];
  const second = { ...first, id: 'alert-second' };
  const history = mergePersistedOpportunityAlerts([first], [second], 1);
  assert.equal(history.length, 1);
  assert.equal(history[0].id, 'alert-second');
  assert.equal(history[0].status, 'new');
  assert.equal(history[0].evidenceStatus, 'source_referenced_model_analysis_not_independently_verified');
  assert.deepEqual(history[0].verifiedSources, []);
  assert.throws(() => mergePersistedOpportunityAlerts([first], [first]), /Duplicate opportunity alert ID/);
  assert.throws(() => mergePersistedOpportunityAlerts([], [{ ...second, status: 'active' } as never]), /Only valid/);
  assert.throws(() => mergePersistedOpportunityAlerts([], [second], 0), /history limit/);
});
