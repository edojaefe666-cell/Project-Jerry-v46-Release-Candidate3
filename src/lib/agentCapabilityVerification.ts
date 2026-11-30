import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { UUID, ISODateTime, SHA256 } from './orchestration/model.ts';

export type CapabilityVerificationOutcome = 'passed' | 'failed';
export interface CapabilityVerificationEvidence {
  tenantId: UUID;
  agentId: UUID;
  capabilityId: string;
  verifierId: string;
  verifierVersion: string;
  testRunId: string;
  testSuiteDigest: string;
  testOutputDigest: string;
  outcome: CapabilityVerificationOutcome;
  verifiedAt: ISODateTime;
  expiresAt: ISODateTime;
}
export interface CapabilityVerificationRecord extends CapabilityVerificationEvidence {
  id: UUID;
  attestationSignature: string;
  evidenceDigest: SHA256;
  status: 'verified' | 'failed';
  revokedAt: ISODateTime | null;
  revocationReason: string | null;
}

function canonicalEvidence(evidence: CapabilityVerificationEvidence): string {
  return JSON.stringify({
    tenantId: evidence.tenantId, agentId: evidence.agentId, capabilityId: evidence.capabilityId,
    verifierId: evidence.verifierId, verifierVersion: evidence.verifierVersion,
    testRunId: evidence.testRunId, testSuiteDigest: evidence.testSuiteDigest.toLowerCase(),
    testOutputDigest: evidence.testOutputDigest.toLowerCase(), outcome: evidence.outcome,
    verifiedAt: evidence.verifiedAt, expiresAt: evidence.expiresAt,
  });
}

/** Only the trusted CI/test runner should possess the attestation secret. */
export function signCapabilityVerificationEvidence(
  evidence: CapabilityVerificationEvidence, secret: string,
): string {
  if (secret.length < 32) throw new Error('Capability verifier secret is not configured securely.');
  return createHmac('sha256', secret).update(canonicalEvidence(evidence)).digest('hex');
}

/** A valid HMAC proves the evidence envelope was emitted by a trusted verifier. */
export function createCapabilityVerificationRecord(
  evidence: CapabilityVerificationEvidence,
  id: UUID,
  attestationSignature: string,
  secret: string,
): CapabilityVerificationRecord {
  const digestPattern = /^[a-f0-9]{64}$/i;
  if (!evidence.tenantId || !evidence.agentId || !/^[a-z0-9_.-]{3,128}$/i.test(evidence.capabilityId) ||
      !/^[a-z0-9_.:@/-]{3,160}$/i.test(evidence.verifierId) ||
      !/^[a-z0-9_.-]{1,64}$/i.test(evidence.verifierVersion) ||
      !/^[a-z0-9_.:-]{3,160}$/i.test(evidence.testRunId) ||
      !digestPattern.test(evidence.testSuiteDigest) || !digestPattern.test(evidence.testOutputDigest) ||
      !['passed', 'failed'].includes(evidence.outcome) ||
      !Number.isFinite(Date.parse(evidence.verifiedAt)) || !Number.isFinite(Date.parse(evidence.expiresAt)) ||
      Date.parse(evidence.expiresAt) <= Date.parse(evidence.verifiedAt)) {
    throw new Error('Capability verification evidence is invalid.');
  }
  if (secret.length < 32 || !/^[a-f0-9]{64}$/i.test(attestationSignature)) {
    throw new Error('Capability verifier attestation is missing or malformed.');
  }
  const expected = createHmac('sha256', secret).update(canonicalEvidence(evidence)).digest();
  const supplied = Buffer.from(attestationSignature, 'hex');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw new Error('Capability verifier attestation is invalid.');
  }
  const canonical = canonicalEvidence(evidence);
  const evidenceDigest = createHash('sha256').update(canonical).digest('hex') as SHA256;
  return {
    ...evidence, testSuiteDigest: evidence.testSuiteDigest.toLowerCase(),
    testOutputDigest: evidence.testOutputDigest.toLowerCase(), id, attestationSignature: attestationSignature.toLowerCase(), evidenceDigest,
    status: evidence.outcome === 'passed' ? 'verified' : 'failed',
    revokedAt: null, revocationReason: null,
  };
}

export function hasValidCapabilityEvidenceDigest(record: CapabilityVerificationRecord): boolean {
  try {
    return createHash('sha256').update(canonicalEvidence(record)).digest('hex') === record.evidenceDigest &&
      /^[a-f0-9]{64}$/i.test(record.attestationSignature);
  } catch { return false; }
}

function calculateEvidenceDigest(record: CapabilityVerificationRecord): string {
  const canonical = JSON.stringify({
    tenantId: record.tenantId, agentId: record.agentId, capabilityId: record.capabilityId,
    verifierId: record.verifierId, verifierVersion: record.verifierVersion,
    testRunId: record.testRunId, testSuiteDigest: record.testSuiteDigest.toLowerCase(),
    testOutputDigest: record.testOutputDigest.toLowerCase(), outcome: record.outcome,
    verifiedAt: record.verifiedAt, expiresAt: record.expiresAt,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export function isCapabilityVerificationCurrent(
  record: CapabilityVerificationRecord,
  now: ISODateTime,
  expectedTenantId: UUID,
  expectedAgentId: UUID,
  expectedCapabilityId: string,
): boolean {
  const time = Date.parse(now);
  return hasValidCapabilityEvidenceDigest(record) && record.status === 'verified' && record.outcome === 'passed' &&
    record.revokedAt === null && record.tenantId === expectedTenantId &&
    record.agentId === expectedAgentId && record.capabilityId === expectedCapabilityId &&
    Number.isFinite(time) && time >= Date.parse(record.verifiedAt) && time < Date.parse(record.expiresAt);
}
