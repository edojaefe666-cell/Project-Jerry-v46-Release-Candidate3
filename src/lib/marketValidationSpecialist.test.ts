import test from 'node:test';
import assert from 'node:assert/strict';
import { runMarketValidationSpecialist, validateMarketValidationInput } from './marketValidationSpecialist.ts';

test('market validation searches globally specified target market and compares USD owner assumptions', async () => {
  let calls = 0;
  const report = await runMarketValidationSpecialist({
    businessDescription: 'Online appointment booking platform',
    targetMarket: 'Worldwide',
    compareMarkets: ['Nigeria', 'Ghana'],
    fxAsOfDate: '2026-11-30',
    priceObservations: [{ amount: 1500, currency: 'NGN', label: 'Monthly plan', sourceUrl: 'https://vendor.example/pricing', usdPerUnit: 0.00065, rateDate: '2026-11-29', fxSourceUrl: 'https://fx.example/rates/2026-11-29' }],
    sector: 'software',
    targetCustomers: 'small clinics',
    assumptions: { customerDemand: 'Strong demand', competitorLandscape: 'Few competitors', targetPriceUsd: 12, regulatoryPosition: 'No licence required' },
  }, {
    apiKey: 'fixture',
    fetchImpl: async (_input, init) => {
      calls++;
      const body = JSON.parse(String(init?.body));
      assert.match(body.query, /Market: (Nigeria|Ghana)/);
      assert.match(body.query, /Nigeria regulatory check/);
      assert.ok(body.query.length <= 500);
      assert.equal(body.max_results, 5);
      return new Response(JSON.stringify({ results: [
        { title: 'Customer survey and demand', url: 'https://example.test/demand', content: 'Customer survey reports buyers and demand in Nigeria.' },
        { title: 'Competitor pricing and licensing', url: 'https://example.test/market', content: 'Competitor offerings price at $10 in Ghana; regulatory licensing requirements apply.' },
      ] }), { status: 200 });
    },
  });
  assert.equal(calls, 2);
  assert.equal(report.currency, 'USD');
  assert.equal(report.sourceCount, 2);
  assert.match(report.query, /Market: Nigeria/);
  assert.match(report.query, /Market: Ghana/);
  assert.ok(report.limitations.some((item) => /maximum of 25 unique source leads/i.test(item)));
  assert.equal(report.sections.find((s) => s.category === 'customer_demand')?.coverage, 'limited_source_leads');
  assert.equal(report.sections.find((s) => s.category === 'competitors')?.coverage, 'limited_source_leads');
  assert.equal(report.sections.find((s) => s.category === 'pricing')?.coverage, 'limited_source_leads');
  assert.equal(report.sections.find((s) => s.category === 'regulatory')?.coverage, 'limited_source_leads');
  assert.equal(report.assumptionComparison.length, 4);
  assert.ok(report.assumptionComparison.every((item) => item.evidenceConfidence === 'low' || item.evidenceConfidence === 'moderate'));
  assert.ok(report.assumptionComparison.every((item) => item.evidenceScore >= 0 && item.conflictCount >= 0));
  assert.ok(report.assumptionComparison.every((item) => item.reviewStatus === 'owner_review_required'));
  assert.ok(report.assumptionComparison.every((item) => item.evidenceExcerpts.length > 0));
  assert.ok(report.assumptionComparison[0].evidenceExcerpts[0].excerpt.length <= 700);
  assert.equal(report.marketComparisons.length, 2);
  assert.equal(report.marketComparisons[0].coverage, 'limited_source_leads');
  assert.equal(report.marketComparisons[1].coverage, 'limited_source_leads');
  assert.equal(report.convertedPriceObservations[0].estimatedAmountUsd, 0.98);
  assert.equal(report.evidenceStatus, 'live_search_leads_not_independently_verified');
  assert.equal(report.evidenceQuality.categories.length, 4);
  assert.ok(report.evidenceQuality.overallScore >= 0);
  assert.ok(report.evidenceQuality.caveats.some((item) => /not probabilities/i.test(item)));
});

test('missing sources leave assumptions untested, not disproved', async () => {
  const report = await runMarketValidationSpecialist({
    businessDescription: 'Reusable packaging',
    targetMarket: 'Germany',
    sector: 'packaging',
    assumptions: { targetPriceUsd: 3 },
  }, {
    apiKey: 'fixture',
    fetchImpl: async () => new Response(JSON.stringify({ results: [] }), { status: 200 }),
  });
  assert.equal(report.status, 'no_sources');
  assert.equal(report.assumptionComparison[0].comparison, 'no_comparable_source_leads');
  assert.equal(report.assumptionComparison[0].reviewStatus, 'untested_no_source_leads');
  assert.equal(report.assumptionComparison[0].evidenceExcerpts.length, 0);
  assert.match(report.assumptionComparison[0].note, /not disproved/);
});

test('defaults the target geography to worldwide and rejects invalid USD assumptions', () => {
  assert.equal(validateMarketValidationInput({ businessDescription: 'x', sector: 'Retail' }).targetMarket, 'Worldwide');
  assert.throws(() => validateMarketValidationInput({ businessDescription: '', targetMarket: 'Global', sector: 'Retail' }));
  assert.throws(() => validateMarketValidationInput({ businessDescription: 'x', targetMarket: 'Global', sector: 'Retail', assumptions: { targetPriceUsd: -1 } }));
  assert.throws(() => validateMarketValidationInput({ businessDescription: 'x', sector: 'Retail', compareMarkets: ['A','B','C','D','E','F'] }));
});


test('market validation rejects impossible FX comparison dates', () => {
  assert.throws(() => validateMarketValidationInput({
    businessDescription: 'Online retail platform',
    sector: 'retail',
    fxAsOfDate: '2026-02-30',
  }), /FX comparison date/);
});

test('market-name matching does not treat short names as arbitrary substrings', async () => {
  const report = await runMarketValidationSpecialist({
    businessDescription: 'Business services platform',
    targetMarket: 'US',
    compareMarkets: ['US'],
    sector: 'software',
  }, {
    apiKey: 'fixture',
    fetchImpl: async () => new Response(JSON.stringify({ results: [
      { title: 'Business software demand', url: 'https://example.test/business', content: 'Businesses are adopting the service.' },
      { title: 'US software market overview', url: 'https://example.test/us-market', content: 'The US market includes many software providers.' },
    ] }), { status: 200 }),
  });
  assert.deepEqual(report.marketComparisons[0].sourceUrls, ['https://example.test/us-market']);
});

test('builds a provider-safe market query within 500 characters and retains Nigeria checks', async () => {
  const { buildMarketValidationQuery } = await import('./marketValidationSpecialist.ts');
  const query = buildMarketValidationQuery({
    businessDescription: 'x'.repeat(1000),
    targetMarket: 'Worldwide',
    compareMarkets: ['Nigeria', 'Ghana', 'United States', 'United Kingdom', 'South Africa'],
    sector: 's'.repeat(120),
    targetCustomers: 'c'.repeat(300),
  });
  assert.ok(query.length <= 500);
  assert.match(query, /Nigeria regulatory check/);
  assert.match(query, /primary laws/);
});

test('market validation stops before the next geography when cancellation is requested', async () => {
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(() => runMarketValidationSpecialist({
    businessDescription: 'Clinic booking platform',
    sector: 'software',
    compareMarkets: ['Nigeria', 'Ghana', 'Kenya'],
  }, {
    apiKey: 'fixture',
    signal: controller.signal,
    fetchImpl: async () => {
      calls++;
      controller.abort(new Error('Owner cancelled market research.'));
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    },
  }), /Owner cancelled market research/);
  assert.equal(calls, 1);
});
