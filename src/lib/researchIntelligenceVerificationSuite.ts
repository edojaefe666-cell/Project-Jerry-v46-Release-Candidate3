import { createHash } from 'node:crypto';
import { runResearchIntelligence } from './researchIntelligenceSpecialist.ts';
import type { TrustedCapabilitySuite } from './trustedCapabilityTestRunner.ts';

/** Fixed test contract for the first research capability; only server code imports this suite. */
export function createResearchIntelligenceVerificationSuite(): TrustedCapabilitySuite {
  const contract = 'research_intelligence.01:v1:bounded-results:safe-urls:dedupe:cancellation:no-fact-claims';
  return {
    capabilityId: 'research_intelligence.01',
    verifierId: 'jerry-ci:research-intelligence',
    verifierVersion: '1.0.0',
    suiteDigest: createHash('sha256').update(contract).digest('hex'),
    run: async () => {
      let calls = 0;
      const report = await runResearchIntelligence({
        query: 'Jerry research capability verification',
        apiKey: 'trusted-test-fixture-key',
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
      return { assertions: 5, passed: true, sourceCount: report.sourceCount, providerCalls: calls };
    },
  };
}
