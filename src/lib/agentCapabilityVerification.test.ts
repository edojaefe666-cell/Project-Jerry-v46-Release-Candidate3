import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  createCapabilityVerificationRecord, isCapabilityVerificationCurrent,
  signCapabilityVerificationEvidence,
  type CapabilityVerificationEvidence,
} from './agentCapabilityVerification.ts';
import type { ISODateTime, UUID } from './orchestration/model.ts';

const tenantId = randomUUID() as UUID;
const agentId = randomUUID() as UUID;
const secret = 'test-only-capability-verifier-secret-32-bytes-minimum';
const base = {
  tenantId, agentId, capabilityId: 'research_intelligence.01',
  verifierId: 'jerry-ci:capability-harness', verifierVersion: '1.0.0',
  testRunId: 'run-12345', testSuiteDigest: 'a'.repeat(64),
  testOutputDigest: 'b'.repeat(64), outcome: 'passed' as const,
  verifiedAt: '2026-11-30T10:00:00.000Z' as ISODateTime,
  expiresAt: '2026-12-01T10:00:00.000Z' as ISODateTime,
};
const signed = (evidence: CapabilityVerificationEvidence) => signCapabilityVerificationEvidence(evidence, secret);

test('verification is signed, evidence-bound, scoped and expires', () => {
  const record = createCapabilityVerificationRecord(base, randomUUID() as UUID, signed(base), secret);
  assert.equal(record.status, 'verified');
  assert.match(record.evidenceDigest, /^[a-f0-9]{64}$/);
  assert.equal(isCapabilityVerificationCurrent(record, '2026-11-30T11:00:00.000Z' as ISODateTime, tenantId, agentId, base.capabilityId, secret), true);
  assert.equal(isCapabilityVerificationCurrent({ ...record, testOutputDigest: 'c'.repeat(64) }, '2026-11-30T11:00:00.000Z' as ISODateTime, tenantId, agentId, base.capabilityId, secret), false);
  assert.equal(isCapabilityVerificationCurrent(record, '2026-12-01T10:00:00.000Z' as ISODateTime, tenantId, agentId, base.capabilityId, secret), false);
  assert.equal(isCapabilityVerificationCurrent(record, '2026-11-30T11:00:00.000Z' as ISODateTime, randomUUID() as UUID, agentId, base.capabilityId, secret), false);
  assert.equal(isCapabilityVerificationCurrent(record, '2026-11-30T11:00:00.000Z' as ISODateTime, tenantId, agentId, 'research_intelligence.02', secret), false);
  assert.throws(() => createCapabilityVerificationRecord(base, randomUUID() as UUID, '0'.repeat(64), secret), /attestation is invalid/);
  assert.throws(() => createCapabilityVerificationRecord(base, randomUUID() as UUID, signed(base), 'wrong-secret-but-long-enough-to-pass-check'), /attestation is invalid/);
});

test('failed runs never become verified and malformed evidence is rejected', () => {
  const failedEvidence = { ...base, outcome: 'failed' as const };
  const failed = createCapabilityVerificationRecord(failedEvidence, randomUUID() as UUID, signed(failedEvidence), secret);
  assert.equal(failed.status, 'failed');
  assert.equal(isCapabilityVerificationCurrent(failed, base.verifiedAt, tenantId, agentId, base.capabilityId, secret), false);
  assert.throws(() => createCapabilityVerificationRecord({ ...base, testOutputDigest: 'not-a-digest' }, randomUUID() as UUID, 'x'.repeat(64), secret), /invalid/);
  assert.throws(() => createCapabilityVerificationRecord({ ...base, expiresAt: base.verifiedAt }, randomUUID() as UUID, 'x'.repeat(64), secret), /invalid/);
});
