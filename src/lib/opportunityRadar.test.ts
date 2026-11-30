import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpportunityRadar, OpportunityRadarError } from './opportunityRadar';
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
      error.status === 503 && error.code === 'MULTIPLE_LIVE_RESEARCH_PROVIDERS_REQUIRED',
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
  assert.equal(result.alerts[0].capitalFit, 'above_budget');
  assert.equal(result.alerts[0].estimatedCapitalUsd, 900);
  assert.deepEqual(result.alerts[0].verifiedSources, []);
  assert.equal(result.alerts[0].sourceReferences?.[0].uri, source.url);
  assert.equal(result.sources[0].uri, source.url);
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


test('runs Opportunity Radar with multiple providers and returns provider coverage', async () => {
  const result = await runOpportunityRadar({
    interests: ['AI services'], availableCapitalUsd: 1000, configuration,
    researchProviders: [
      { id: 'tavily', search: async () => [source] },
      { id: 'brave', search: async () => [source, { ...source, url: 'https://second.example/report' }] },
    ],
    generate: async () => ({ text: validModelOutput, provider: 'google', model: 'test-model' }),
  });
  assert.deepEqual(result.researchProviders, ['tavily', 'brave']);
  assert.deepEqual(result.successfulResearchProviders, ['tavily', 'brave']);
  assert.deepEqual(result.failedResearchProviders, []);
  assert.equal(result.sources.length, 2);
});

test('multi-provider Opportunity Radar preserves partial provider failure', async () => {
  const result = await runOpportunityRadar({
    interests: ['AI services'], availableCapitalUsd: 1000, configuration,
    researchProviders: [
      { id: 'tavily', search: async () => [source] },
      { id: 'brave', search: async () => { throw new Error('secret upstream detail'); } },
    ],
    generate: async () => ({ text: validModelOutput, provider: 'google', model: 'test-model' }),
  });
  assert.deepEqual(result.researchProviders, ['tavily', 'brave']);
  assert.deepEqual(result.successfulResearchProviders, ['tavily']);
  assert.deepEqual(result.failedResearchProviders, [{ providerId: 'brave', reason: 'provider_request_failed' }]);
});
