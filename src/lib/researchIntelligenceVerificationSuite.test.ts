import test from 'node:test';
import assert from 'node:assert/strict';
import { runTrustedCapabilitySuite } from './trustedCapabilityTestRunner.ts';
import { createResearchIntelligenceVerificationSuite } from './researchIntelligenceVerificationSuite.ts';

test('Research Intelligence trusted suite produces signed passing evidence', async () => {
  const result = await runTrustedCapabilitySuite({
    suite: createResearchIntelligenceVerificationSuite(),
    tenantId: '11111111-1111-4111-8111-111111111111',
    agentId: '22222222-2222-4222-8222-222222222222',
    verifierSecret: 'research-specialist-test-secret-at-least-32-bytes',
    now: '2026-11-30T16:00:00.000Z',
  });
  assert.equal(result.evidence.capabilityId, 'research_intelligence.01');
  assert.equal(result.evidence.outcome, 'passed');
  assert.match(result.attestationSignature, /^[a-f0-9]{64}$/);
});
