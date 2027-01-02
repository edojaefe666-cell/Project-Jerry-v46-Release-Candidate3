import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpportunityRadar, OpportunityRadarError } from './opportunityRadar';
import { buildDailyOpportunityExecutionPlan, buildGlobalDiscoveryBrief } from './globalOpportunityDiscovery';
import type { ProviderConfiguration } from './modelRouter';

// Research and model calls in this suite are injected test doubles.
process.env.JERRY_PAID_SERVICES_ENABLED = '1';

const configuration = {} as ProviderConfiguration;
const source = {
  title: 'Nigeria SME market report',
  url: 'https://example.com/nigeria-sme',
  publishedDate: null,
  content: 'The report describes a need for small-business workflow tools.',
};
const validModelOutput = JSON.stringify([{
  interestTopic: 'AI services',
  title: 'SME workflow automation',
  kind: 'Business',
  summary: 'A possible service based on the described need.',
  profitabilityAnalysis: 'Revenue and margins require validation.',
  riskAnalysis: 'Customer demand and willingness to pay remain uncertain.',
  estimatedCapitalUsd: 900,
  sourceUrls: [source.url],
  sourceSupportedObservations: ['The report describes a need for workflow tools.'],
  estimatesAndAssumptions: ['Pricing is an assumption.'],
  nextAction: 'Interview ten local SMEs.',
}]);

test('returns explicit unavailable status when live research credentials are missing', async () => {
  await assert.rejects(
    runOpportunityRadar({
      interests: ['AI services'], availableCapitalUsd: 1000, configuration,
      search: async () => { throw new Error('Search must not run without credentials'); },
    }),
    (error: unknown) => error instanceof OpportunityRadarError &&
      error.status === 503 && error.code === 'LIVE_RESEARCH_NOT_CONFIGURED',
  );
});

test('does not start Tavily research while pre-revenue spending is disabled', async () => {
  const previous = process.env.JERRY_PAID_SERVICES_ENABLED;
  let called = false;
  try {
    process.env.JERRY_PAID_SERVICES_ENABLED = '0';
    await assert.rejects(
      runOpportunityRadar({
        interests: ['AI services'], availableCapitalUsd: 1000, researchApiKey: 'test-key', configuration,
        search: async () => { called = true; return { query: 'test', sources: [source] }; },
      }),
      (error: unknown) => error instanceof OpportunityRadarError &&
        error.status === 503 && error.code === 'PAID_SERVICES_DISABLED',
    );
    assert.equal(called, false);
  } finally {
    process.env.JERRY_PAID_SERVICES_ENABLED = previous ?? '1';
  }
});

test('returns unavailable when research has no usable sources and never calls the model', async () => {
  await assert.rejects(
    runOpportunityRadar({
      interests: ['AI services'], availableCapitalUsd: 1000, researchApiKey: 'test-key', configuration,
      search: async () => ({ query: 'test', sources: [] }),
      generate: async () => { throw new Error('Model must not run without sources'); },
    }),
    (error: unknown) => error instanceof OpportunityRadarError &&
      error.status === 503 && error.code === 'NO_USABLE_RESEARCH_SOURCES',
  );
});

test('rejects malformed model output as a gateway failure', async () => {
  await assert.rejects(
    runOpportunityRadar({
      interests: ['AI services'], availableCapitalUsd: 1000, researchApiKey: 'test-key', configuration,
      search: async () => ({ query: 'test', sources: [source] }),
      generate: async () => ({ text: '{broken json', provider: 'google', model: 'test-model' }),
    }),
    (error: unknown) => error instanceof OpportunityRadarError &&
      error.status === 502 && error.code === 'INVALID_RESEARCH_MODEL_OUTPUT',
  );
});

test('accepts source-matched findings and reports above-budget estimates without clamping', async () => {
  const result = await runOpportunityRadar({
    interests: ['AI services'], availableCapitalUsd: 500, researchApiKey: 'test-key', configuration,
    search: async () => ({ query: 'test', sources: [source] }),
    generate: async () => ({ text: validModelOutput, provider: 'google', model: 'test-model' }),
  });
  assert.equal(result.alerts.length, 1);
  assert.equal(result.incomeChannelDiscovery.searchedChannels.length, 10);
  assert.equal(result.incomeChannelDiscovery.failedChannels.length, 0);
  assert.equal(result.incomeOpportunityAssessments.length, 1);
  assert.equal(result.incomeOpportunityAssessments[0].readiness, 'needs_verification');
  assert.equal(result.incomeOpportunityAssessments[0].executionBoundary, 'owner_authorization_required');
  assert.equal(result.sponsorCandidates.length, 1);
  assert.equal(result.sponsorCandidates[0].fit.status, 'needs_verification');
  assert.equal(result.sponsorCandidates[0].fit.score, 0);
  assert.equal(result.sponsorCandidates[0].evidenceStatus, 'research_only_needs_independent_verification');
  assert.equal(result.alerts[0].capitalFit, 'above_budget');
  assert.equal(result.alerts[0].estimatedCapitalUsd, 900);
  assert.deepEqual(result.alerts[0].verifiedSources, []);
  assert.equal(result.alerts[0].sourceReferences?.[0].uri, source.url);
  assert.equal(result.sources[0].uri, source.url);
  assert.equal(result.dailyExecutionPlan.targetRateUsdPerMinute, 1);
  assert.equal(result.dailyExecutionPlan.targetDailyNetProfitUsd, 1440);
  assert.equal(result.dailyExecutionPlan.actions.length, 1);
  assert.equal(result.dailyExecutionPlan.actions[0].executionAuthorized, false);
});


test('only explicit grant and sponsorship signals enter the sponsor queue, without being marked verified', async () => {
  const sponsorOutput = JSON.stringify([{
    interestTopic: 'AI services',
    title: 'Cloud startup credits and AI innovation grant',
    kind: 'Business',
    summary: 'A possible programme offering cloud credits and grant funding.',
    profitabilityAnalysis: 'Funding availability and terms require official verification.',
    riskAnalysis: 'Eligibility, fees and application status remain unknown.',
    estimatedCapitalUsd: 0,
    sourceUrls: [source.url],
    sourceSupportedObservations: ['The source describes an SME workflow need.'],
    estimatesAndAssumptions: ['Programme fit remains unverified.'],
    nextAction: 'Verify the programme terms on its official website.',
  }]);
  const result = await runOpportunityRadar({
    interests: ['AI services'], availableCapitalUsd: 0, researchApiKey: 'test-key', configuration,
    search: async () => ({ query: 'test', sources: [source] }),
    generate: async () => ({ text: sponsorOutput, provider: 'google', model: 'test-model' }),
  });
  assert.equal(result.sponsorCandidates.length, 1);
  assert.equal(result.sponsorCandidates[0].fit.status, 'needs_verification');
  assert.equal(result.sponsorCandidates[0].fit.score, 0);
  assert.equal(result.sponsorCandidates[0].evidenceStatus, 'research_only_needs_independent_verification');
  assert.deepEqual(result.sponsorCandidates[0].fit.verificationNeeded.includes('Independently verify the official HTTPS programme source.'), true);
});

test('rejects model findings that cite a URL not returned by research', async () => {
  const forged = JSON.stringify([{
    interestTopic: 'AI services', title: 'Unsupported opportunity', kind: 'Business',
    summary: 'Unsupported', profitabilityAnalysis: 'Unknown', riskAnalysis: 'Unknown',
    estimatedCapitalUsd: 100, sourceUrls: ['https://fake.example/source'],
    nextAction: 'Do more research',
  }]);
  await assert.rejects(
    runOpportunityRadar({
      interests: ['AI services'], availableCapitalUsd: 1000, researchApiKey: 'test-key', configuration,
      search: async () => ({ query: 'test', sources: [source] }),
      generate: async () => ({ text: forged, provider: 'google', model: 'test-model' }),
    }),
    (error: unknown) => error instanceof OpportunityRadarError &&
      error.status === 502 && error.code === 'INVALID_RESEARCH_MODEL_OUTPUT',
  );
});

test('propagates cancellation into research retrieval and model generation', async () => {
  const controller = new AbortController();
  let searchSignal: AbortSignal | undefined;
  let generateSignal: AbortSignal | undefined;
  const resultPromise = runOpportunityRadar({
    interests: ['AI services'], availableCapitalUsd: 1000, researchApiKey: 'test-key',
    configuration, signal: controller.signal,
    search: async options => { searchSignal = options.signal; return { query: 'test', sources: [source] }; },
    generate: async options => {
      generateSignal = options.signal;
      controller.abort(new Error('owner stop'));
      throw options.signal?.reason;
    },
  });
  await assert.rejects(resultPromise, /owner stop/);
  assert.equal(searchSignal, controller.signal);
  assert.equal(generateSignal, controller.signal);
});

test('includes evidence-led sponsorship positioning in live opportunity research', async () => {
  const searchQueries: string[] = [];
  let systemInstruction = '';
  await runOpportunityRadar({
    interests: ['AI workflow automation'], availableCapitalUsd: 0, researchApiKey: 'test-key', configuration,
    search: async options => {
      searchQueries.push(options.query);
      return { query: 'test', sources: [source] };
    },
    generate: async options => {
      systemInstruction = options.systemInstruction;
      return { text: validModelOutput, provider: 'google', model: 'test-model' };
    },
  });
  assert.equal(searchQueries.length, 10);
  assert.ok(searchQueries.some(query => /freelance marketplace/.test(query)));
  assert.ok(searchQueries.some(query => /remote jobs/.test(query)));
  assert.match(systemInstruction, /early-stage candidate/);
  assert.match(systemInstruction, /time-bounded pilot/);
  assert.match(systemInstruction, /do not claim all four are production-ready/);
  assert.match(systemInstruction, /without owner authorization/);
});

test('global discovery rotates its daily focus and keeps a worldwide region set', () => {
  const monday = buildGlobalDiscoveryBrief(['AI services'], '2026-12-21');
  const next = buildGlobalDiscoveryBrief(['AI services'], '2026-12-22');
  assert.notEqual(monday.dailyFocus, next.dailyFocus);
  assert.ok(monday.regions.includes('Nigeria'));
  assert.ok(monday.regions.includes('worldwide and remote-first markets'));
  assert.match(monday.query, /US first, Nigeria second, worldwide/);
  assert.ok(monday.query.length <= 500);
  assert.ok(monday.safeguards.some(item => item.includes('owner authorization')));
});

test('daily plan creates varied quick-start workstreams without duplicating one path', () => {
  const base = JSON.parse(validModelOutput)[0];
  const makeAlert = (id: string, title: string, summary: string) => ({
    ...base, id, title, summary, estimatedCapitalUsd: 0, kind: 'Business' as const,
    status: 'new' as const, createdAt: '2026-12-21T00:00:00.000Z',
    verifiedSources: [], sourceReferences: [{ title: source.title, uri: source.url, publishedDate: null }],
    evidenceStatus: 'source_referenced_model_analysis_not_independently_verified',
    interestTopic: 'AI services',
  });
  const plan = buildDailyOpportunityExecutionPlan([
    makeAlert('a1', 'White-label agency delivery', 'Partner fulfillment for an agency'),
    makeAlert('a2', 'White-label consultant work', 'A second agency partner offer'),
    makeAlert('a3', 'Spreadsheet cleanup', 'Document and data cleanup service'),
    makeAlert('a4', 'API integration', 'Business workflow integration service'),
    makeAlert('a5', 'Website SEO audit', 'Technical SEO and local visibility'),
    makeAlert('a6', 'Digital template', 'Reusable calculator licensing'),
    makeAlert('a7', 'Recurring monitoring', 'Monthly maintenance support'),
  ]);
  assert.equal(plan.actions.length, 5);
  assert.equal(plan.discoveryCoverage.distinctBusinessPaths, 5);
  assert.equal(new Set(plan.actions.map(action => action.priority)).size >= 1, true);
  assert.ok(plan.actions.every(action => action.executionAuthorized === false));
  assert.ok(plan.actions.every(action => action.revenueStatus === 'not_earned'));
  assert.ok(plan.actions.every(action => action.completionEvidence.includes('direct-cost')));
  assert.ok(plan.actions.some(action => action.action.includes('white-label sample')));
  assert.ok(plan.actions.some(action => action.action.includes('before/after sample')));
});

test('daily execution plan prioritizes low-capital business validation and never authorizes execution', () => {
  const plan = buildDailyOpportunityExecutionPlan([
    { ...JSON.parse(validModelOutput)[0], id: 'business-1', status: 'new', createdAt: '2026-12-21T00:00:00.000Z', verifiedSources: [], sourceReferences: [{ title: source.title, uri: source.url, publishedDate: null }], evidenceStatus: 'source_referenced_model_analysis_not_independently_verified', interestTopic: 'AI services' },
    { id: 'investment-1', interestTopic: 'AI services', title: 'Speculative asset', kind: 'Investment', summary: 'Risky', profitabilityAnalysis: 'Unknown', riskAnalysis: 'Unknown', estimatedCapitalUsd: 0, verifiedSources: [], nextAction: 'Research', status: 'new', createdAt: '2026-12-21T00:00:00.000Z' },
  ], '2026-12-21T10:00:00.000Z');
  assert.equal(plan.targetRateUsdPerMinute, 1);
  assert.equal(plan.targetDailyNetProfitUsd, 1440);
  assert.equal(plan.targetDisclaimer, 'aspirational_not_guaranteed');
  assert.equal(plan.actions.length, 1);
  assert.equal(plan.actions[0].executionAuthorized, false);
  assert.equal(plan.actions[0].revenueStatus, 'not_earned');
  assert.equal(plan.excludedInvestmentIdeas, 1);
});
