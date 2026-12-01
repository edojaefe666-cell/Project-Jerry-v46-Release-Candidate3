import test from 'node:test';
import assert from 'node:assert/strict';
import { runTrustedCapabilitySuite } from './trustedCapabilityTestRunner.ts';
import type { UUID, ISODateTime } from './orchestration/model.ts';

const tenantId = '11111111-1111-4111-8111-111111111111' as UUID;
const agentId = '22222222-2222-4222-8222-222222222222' as UUID;
const secret = 'trusted-runner-test-secret-with-at-least-32-bytes';
const now = '2026-11-30T16:00:00.000Z' as ISODateTime;
const suite = {
  capabilityId: 'research_intelligence.01',
  verifierId: 'jerry-ci:trusted-suite',
  verifierVersion: '1.0.0',
  suiteDigest: 'a'.repeat(64),
  run: async () => ({ assertions: 4, passed: true }),
};

test('trusted runner derives passed evidence from its own executed suite', async () => {
  const run = await runTrustedCapabilitySuite({ suite, tenantId, agentId, now, verifierSecret: secret });
  assert.equal(run.evidence.outcome, 'passed');
  assert.match(run.evidence.testOutputDigest, /^[a-f0-9]{64}$/);
  assert.match(run.attestationSignature, /^[a-f0-9]{64}$/);
  assert.equal(run.evidence.expiresAt, '2026-12-01T16:00:00.000Z');
});

test('trusted runner signs failed suite results instead of trusting a caller outcome', async () => {
  const run = await runTrustedCapabilitySuite({
    suite: { ...suite, run: async () => { throw new Error('assertion failed'); } },
    tenantId, agentId, now, verifierSecret: secret,
  });
  assert.equal(run.evidence.outcome, 'failed');
});


test('trusted runner records malformed success reports as failed evidence', async () => {
  const invalidResults: unknown[] = [
    false, undefined, null,
    { passed: false, assertions: 4 },
    { passed: true, assertions: 0 },
    { passed: true }, [],
  ];
  for (const result of invalidResults) {
    const run = await runTrustedCapabilitySuite({
      suite: { ...suite, run: async () => result },
      tenantId, agentId, now, verifierSecret: secret,
    });
    assert.equal(run.evidence.outcome, 'failed');
  }
});

test('trusted runner fails closed on circular, accessor, oversized, and non-JSON output', async () => {
  const circular: Record<string, unknown> = { passed: true, assertions: 1 };
  circular.self = circular;
  let accessorInvoked = false;
  const accessor: Record<string, unknown> = {};
  Object.defineProperty(accessor, 'passed', { enumerable: true, get: () => { accessorInvoked = true; return true; } });
  Object.defineProperty(accessor, 'assertions', { enumerable: true, get: () => { accessorInvoked = true; return 1; } });
  const invalidResults: unknown[] = [
    circular,
    accessor,
    { passed: true, assertions: 1, value: Number.NaN },
    { passed: true, assertions: 1, value: 1n },
    { passed: true, assertions: 1, value: 'x'.repeat(65_537) },
    { passed: true, assertions: 1, value: new Date() },
  ];
  for (const result of invalidResults) {
    const run = await runTrustedCapabilitySuite({
      suite: { ...suite, run: async () => result },
      tenantId, agentId, now, verifierSecret: secret,
    });
    assert.equal(run.evidence.outcome, 'failed');
  }
  assert.equal(accessorInvoked, false, 'report accessors must never execute');
});

test('trusted runner rejects missing secrets and malformed suite metadata', async () => {
  await assert.rejects(() => runTrustedCapabilitySuite({
    suite, tenantId, agentId, now, verifierSecret: 'short',
  }), /configuration is invalid/);
  await assert.rejects(() => runTrustedCapabilitySuite({
    suite: { ...suite, suiteDigest: 'not-a-digest' }, tenantId, agentId, now, verifierSecret: secret,
  }), /configuration is invalid/);
});

test('trusted runner rejects an unsafe verification lifetime', async () => {
  await assert.rejects(() => runTrustedCapabilitySuite({
    suite, tenantId, agentId, now, validityMs: 1, verifierSecret: secret,
  }), /validity window is invalid/);
});

test('trusted runner times out a hung suite and records failed evidence', async () => {
  const run = await runTrustedCapabilitySuite({
    suite: {
      ...suite,
      run: (signal) => new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      }),
    },
    tenantId, agentId, now, timeoutMs: 5, verifierSecret: secret,
  });
  assert.equal(run.evidence.outcome, 'failed');
});

test('trusted runner rejects an invalid execution timeout', async () => {
  await assert.rejects(() => runTrustedCapabilitySuite({
    suite, tenantId, agentId, now, timeoutMs: 120_001, verifierSecret: secret,
  }), /validity window is invalid/);
});
