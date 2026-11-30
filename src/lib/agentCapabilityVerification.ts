import { createHash } from 'node:crypto';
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
  evidenceDigest: SHA256;
  status: 'verified' | 'failed';
  revokedAt: ISODateTime | null;
  revocationReason: string | null;
}

/** Canonical, evidence-bound record factory for trusted server-side test runners only. */
export function createCapabilityVerificationRecord(
  evidence: CapabilityVerificationEvidence,
  id: UUID,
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
  const canonical = JSON.stringify({
    tenantId: evidence.tenantId, agentId: evidence.agentId, capabilityId: evidence.capabilityId,
    verifierId: evidence.verifierId, verifierVersion: evidence.verifierVersion,
    testRunId: evidence.testRunId, testSuiteDigest: evidence.testSuiteDigest.toLowerCase(),
    testOutputDigest: evidence.testOutputDigest.toLowerCase(), outcome: evidence.outcome,
    verifiedAt: evidence.verifiedAt, expiresAt: evidence.expiresAt,
  });
  const evidenceDigest = createHash('sha256').update(canonical).digest('hex') as SHA256;
  return {
    ...evidence, testSuiteDigest: evidence.testSuiteDigest.toLowerCase(),
    testOutputDigest: evidence.testOutputDigest.toLowerCase(), id, evidenceDigest,
    status: evidence.outcome === 'passed' ? 'verified' : 'failed',
    revokedAt: null, revocationReason: null,
  };
}

export function isCapabilityVerificationCurrent(
  record: CapabilityVerificationRecord,
  now: ISODateTime,
  expectedTenantId: UUID,
  expectedAgentId: UUID,
  expectedCapabilityId: string,
): boolean {
  const time = Date.parse(now);
  return record.status === 'verified' && record.outcome === 'passed' &&
    record.revokedAt === null && record.tenantId === expectedTenantId &&
    record.agentId === expectedAgentId && record.capabilityId === expectedCapabilityId &&
    Number.isFinite(time) && time >= Date.parse(record.verifiedAt) && time < Date.parse(record.expiresAt);
}
