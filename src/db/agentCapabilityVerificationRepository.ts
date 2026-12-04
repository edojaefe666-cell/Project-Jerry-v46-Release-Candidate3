import type { Pool } from 'pg';
import { createPool } from './index.ts';
import type { UUID, ISODateTime } from '../lib/orchestration/model.ts';
import {
  createCapabilityVerificationRecord,
  isCapabilityVerificationCurrent,
  type CapabilityVerificationEvidence,
  type CapabilityVerificationRecord,
} from '../lib/agentCapabilityVerification.ts';

/** Append-only verification evidence store; reads are always tenant/agent scoped. */
export class PostgresAgentCapabilityVerificationRepository {
  constructor(private readonly pool: Pool = createPool()) {}

  async record(evidence: CapabilityVerificationEvidence, id: UUID, attestationSignature: string): Promise<CapabilityVerificationRecord> {
    const secret = process.env.JERRY_CAPABILITY_VERIFIER_SECRET ?? '';
    const record = createCapabilityVerificationRecord(evidence, id, attestationSignature, secret);
    await this.pool.query(
      `INSERT INTO jerry_agent_capability_verifications
       (verification_id,tenant_id,agent_id,capability_id,verifier_id,verifier_version,
        test_run_id,test_suite_digest,test_output_digest,evidence_digest,attestation_signature,outcome,status,
        verified_at,expires_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [record.id,record.tenantId,record.agentId,record.capabilityId,record.verifierId,
       record.verifierVersion,record.testRunId,record.testSuiteDigest,record.testOutputDigest,
       record.evidenceDigest,record.attestationSignature,record.outcome,record.status,record.verifiedAt,record.expiresAt],
    );
    return record;
  }

  async latest(
    tenantId: UUID, agentId: UUID, capabilityId: string,
  ): Promise<CapabilityVerificationRecord | null> {
    const result = await this.pool.query(
      `SELECT verification_id,tenant_id,agent_id,capability_id,verifier_id,verifier_version,
        test_run_id,test_suite_digest,test_output_digest,evidence_digest,attestation_signature,outcome,status,
        verified_at,expires_at,revoked_at,revocation_reason
       FROM jerry_agent_capability_verifications
       WHERE tenant_id=$1 AND agent_id=$2 AND capability_id=$3
       ORDER BY verified_at DESC, created_at DESC LIMIT 1`,
      [tenantId,agentId,capabilityId],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.verification_id, tenantId: row.tenant_id, agentId: row.agent_id,
      capabilityId: row.capability_id, verifierId: row.verifier_id,
      verifierVersion: row.verifier_version, testRunId: row.test_run_id,
      testSuiteDigest: row.test_suite_digest.trim(), testOutputDigest: row.test_output_digest.trim(),
      evidenceDigest: row.evidence_digest.trim(), attestationSignature: row.attestation_signature.trim(), outcome: row.outcome, status: row.status,
      verifiedAt: new Date(row.verified_at).toISOString() as ISODateTime,
      expiresAt: new Date(row.expires_at).toISOString() as ISODateTime,
      revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() as ISODateTime : null,
      revocationReason: row.revocation_reason,
    };
  }

  /** Returns only each agent/capability's latest currently valid, HMAC-verified evidence. */
  async listCurrentForTenant(
    tenantId: UUID,
    now: ISODateTime = new Date().toISOString() as ISODateTime,
  ): Promise<Array<{ agentId: UUID; capabilityId: string }>> {
    if (typeof tenantId !== 'string' || !tenantId.trim() || !Number.isFinite(Date.parse(now))) {
      throw new Error('Tenant and current verification time are required.');
    }
    const result = await this.pool.query(
      `SELECT DISTINCT ON (agent_id, capability_id)
        verification_id,tenant_id,agent_id,capability_id,verifier_id,verifier_version,
        test_run_id,test_suite_digest,test_output_digest,evidence_digest,attestation_signature,outcome,status,
        verified_at,expires_at,revoked_at,revocation_reason
       FROM jerry_agent_capability_verifications
       WHERE tenant_id=$1
       ORDER BY agent_id,capability_id,verified_at DESC,created_at DESC
       LIMIT 10001`,
      [tenantId],
    );
    if (result.rows.length > 10_000) throw new Error('Tenant capability verification listing exceeds its safety limit.');
    const records: CapabilityVerificationRecord[] = result.rows.map((row) => ({
      id: row.verification_id, tenantId: row.tenant_id, agentId: row.agent_id,
      capabilityId: row.capability_id, verifierId: row.verifier_id,
      verifierVersion: row.verifier_version, testRunId: row.test_run_id,
      testSuiteDigest: row.test_suite_digest.trim(), testOutputDigest: row.test_output_digest.trim(),
      evidenceDigest: row.evidence_digest.trim(), attestationSignature: row.attestation_signature.trim(),
      outcome: row.outcome, status: row.status,
      verifiedAt: new Date(row.verified_at).toISOString() as ISODateTime,
      expiresAt: new Date(row.expires_at).toISOString() as ISODateTime,
      revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() as ISODateTime : null,
      revocationReason: row.revocation_reason,
    }));
    return records
      .filter((record) => this.isCurrent(record, now, tenantId, record.agentId, record.capabilityId))
      .map((record) => ({ agentId: record.agentId, capabilityId: record.capabilityId }));
  }

  async revoke(
    tenantId: UUID, verificationId: UUID, reason: string, revokedAt: ISODateTime,
  ): Promise<boolean> {
    if (typeof reason !== 'string' || reason.trim().length < 3 || reason.length > 500 ||
        !Number.isFinite(Date.parse(revokedAt))) {
      throw new Error('Verification revocation details are invalid.');
    }
    const result = await this.pool.query(
      `UPDATE jerry_agent_capability_verifications
       SET revoked_at=$3, revocation_reason=$4
       WHERE tenant_id=$1 AND verification_id=$2 AND revoked_at IS NULL`,
      [tenantId,verificationId,revokedAt,reason.trim()],
    );
    return (result.rowCount ?? 0) === 1;
  }

  isCurrent(record: CapabilityVerificationRecord, now: ISODateTime, tenantId: UUID,
    agentId: UUID, capabilityId: string): boolean {
    return isCapabilityVerificationCurrent(record,now,tenantId,agentId,capabilityId,process.env.JERRY_CAPABILITY_VERIFIER_SECRET ?? '');
  }
}
