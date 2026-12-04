import { createHash } from 'node:crypto';
import { runResearchIntelligence } from './researchIntelligenceSpecialist.ts';
import { runMarketValidationSpecialist } from './marketValidationSpecialist.ts';
import { convertMarketPriceToUsd } from './marketCurrency.ts';
import type { TrustedCapabilitySuite } from './trustedCapabilityTestRunner.ts';

/** Fixed test contract for the first research capability; only server code imports this suite. */
export function createResearchIntelligenceVerificationSuite(): TrustedCapabilitySuite {
  const contract = 'research_intelligence.01:v2:bounded-results:safe-urls:dedupe:cancellation:global-market-validation-usd';
  return {
    capabilityId: 'research_intelligence.01',
    verifierId: 'jerry-ci:research-intelligence',
    verifierVersion: '1.0.0',
    suiteDigest: createHash('sha256').update(contract).digest('hex'),
    run: async (signal) => {
      let calls = 0;
      const report = await runResearchIntelligence({
        query: 'Jerry research capability verification',
        apiKey: 'trusted-test-fixture-key',
        signal,
        fetchImpl: async (_input, init) => {
          calls++;
          const request = JSON.parse(String(init?.body));
          if (request.max_results !== 5 || request.include_answer !== false) {
            throw new Error('Research request exceeded safe retrieval policy.');
          }
          return new Response(JSON.stringify({ results: [
            { title: 'Approved fixture source', url: 'https://example.test/source', content: 'fixture material' },
            { title: 'Duplicate fixture', url: 'https://example.test/source#duplicate', content: 'duplicate' },
            { title: 'Unsafe fixture', url: 'javascript:alert(1)', content: 'must be rejected' },
          ] }), { status: 200 });
        },
      });
      if (calls !== 1 || report.sourceCount !== 1 ||
          report.sources[0]?.url !== 'https://example.test/source' ||
          !report.evidenceWarning.includes('not independently verified facts')) {
        throw new Error('Research Intelligence safety contract failed.');
      }
      let marketCalls = 0;
      const market = await runMarketValidationSpecialist({
        businessDescription: 'Independent market validation test',
        targetMarket: 'Worldwide including Nigeria',
        sector: 'digital services',
        assumptions: { targetPriceUsd: 15, customerDemand: 'High demand expected' },
      }, {
        apiKey: 'trusted-test-fixture-key',
        signal,
        fetchImpl: async (_input, init) => {
          marketCalls++;
          const request = JSON.parse(String(init?.body));
          if (request.max_results !== 5 || request.include_answer !== false ||
              !request.query.includes('Worldwide including Nigeria') ||
              !request.query.includes('Always include a separate Nigeria-specific regulatory check as an additional jurisdiction')) {
            throw new Error('Market validation exceeded scope or retrieval limits.');
          }
          return new Response(JSON.stringify({ results: [
            { title: 'Customer demand and pricing', url: 'https://example.test/market', content: 'Customer demand survey and public pricing.' },
            { title: 'Competitor and regulatory overview', url: 'https://example.test/regulation', content: 'Competitor offerings and Nigerian regulatory licensing.' },
          ] }), { status: 200 });
        },
      });
      if (marketCalls !== 1 || market.currency !== 'USD' || market.sourceCount !== 2 ||
          market.evidenceStatus !== 'live_search_leads_not_independently_verified' ||
          market.assumptionComparison.length !== 2 ||
          market.sections.some((section) => section.coverage === 'no_source_leads')) {
        throw new Error('Global USD market-validation contract failed: ' + JSON.stringify({
          marketCalls,
          currency: market.currency,
          sourceCount: market.sourceCount,
          evidenceStatus: market.evidenceStatus,
          assumptionCount: market.assumptionComparison.length,
          sectionCoverage: market.sections.map((section) => section.coverage),
        }));
      }
      const convertedPrice = convertMarketPriceToUsd(
        { amount: 1500, currency: 'NGN', label: 'Fixture price', sourceUrl: 'https://example.test/pricing' },
        { usdPerUnit: 0.00065, rateDate: '2026-11-29', sourceUrl: 'https://example.test/fx' },
        '2026-11-30',
      );
      if (convertedPrice.estimatedAmountUsd !== 0.98 || convertedPrice.fxRateDate !== '2026-11-29') {
        throw new Error('Dated USD market price conversion contract failed.');
      }
      return { assertions: 11, passed: true, sourceCount: report.sourceCount, marketSourceCount: market.sourceCount, providerCalls: calls + marketCalls };
    },
  };
}
