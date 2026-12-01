import test from 'node:test';
import assert from 'node:assert/strict';
import { runTrustedCapabilitySuite } from './trustedCapabilityTestRunner.ts';
import { createResearchIntelligenceVerificationSuite } from './researchIntelligenceVerificationSuite.ts';
import type { ISODateTime, UUID } from './orchestration/model.ts';

test('Research Intelligence trusted suite produces signed passing evidence', async () => {
  const suite = createResearchIntelligenceVerificationSuite();
  // Execute the deterministic contract directly first so a fixture failure
  // retains its actionable reason instead of becoming only a failed digest.
  await suite.run(new AbortController().signal);
  const result = await runTrustedCapabilitySuite({
    suite,
    tenantId: '11111111-1111-4111-8111-111111111111' as UUID,
    agentId: '22222222-2222-4222-8222-222222222222' as UUID,
    verifierSecret: 'research-specialist-test-secret-at-least-32-bytes',
    now: '2026-11-30T16:00:00.000Z' as ISODateTime,
  });
  assert.equal(result.evidence.capabilityId, 'research_intelligence.01');
  assert.equal(result.evidence.outcome, 'passed');
  assert.match(result.attestationSignature, /^[a-f0-9]{64}$/);
});
