import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';
import { appendSharedSecurityAuditInTransaction } from './approvalStore.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[a-f0-9]{64}$/;

export function computeEvidenceContentDigest(evidenceContent: string): { computedSha256: string; contentBytes: number } {
  if (typeof evidenceContent !== 'string') throw new Error('Evidence content must be UTF-8 text.');
  const contentBytes = Buffer.byteLength(evidenceContent, 'utf8');
  if (contentBytes < 1 || contentBytes > 65_536) {
    throw new Error('Evidence content must be between 1 byte and 65536 bytes.');
  }
  return {
    computedSha256: createHash('sha256').update(evidenceContent, 'utf8').digest('hex'),
    contentBytes,
  };
}

export interface EvidenceIntegrityCheck {
  integrityCheckId: string;
  reconciliationId: string;
  executionId: string;
  claimedSha256: string;
  computedSha256: string;
  contentBytes: number;
  integrityMatches: boolean;
  checkedAt: string;
}

/**
 * Hashes the exact UTF-8 evidence text supplied for a reconciliation record.
 * A match proves only that the supplied bytes match the owner's claimed digest.
 * It does not prove source authenticity, completeness, truth, or execution outcome.
 * Evidence content is never persisted by this function.
 */
export async function verifyOwnerEvidenceContent(input: {
  ownerUid: string;
  executionId: string;
  reconciliationId: string;
  evidenceContent: string;
  database?: Pool;
}): Promise<EvidenceIntegrityCheck> {
  const ownerUid = input.ownerUid.trim();
  if (!ownerUid || ownerUid.length > 256 || !UUID.test(input.executionId) ||
      !UUID.test(input.reconciliationId)) {
    throw new Error('A valid owner, execution and reconciliation identity are required.');
  }
  const {computedSha256,contentBytes}=computeEvidenceContentDigest(input.evidenceContent);
  const client: PoolClient = await (input.database ?? createPool()).connect();
  const integrityCheckId = randomUUID();
  try {
    await client.query('BEGIN');
    const record = await client.query(
      `SELECT reconciliation.reconciliation_id,reconciliation.execution_id,
              reconciliation.evidence_sha256,reconciliation.owner_uid,
              execution.status
       FROM jerry_task_execution_reconciliations reconciliation
       JOIN jerry_task_executions execution
         ON execution.execution_id=reconciliation.execution_id
        AND execution.owner_uid=reconciliation.owner_uid
       WHERE reconciliation.reconciliation_id=$1
         AND reconciliation.execution_id=$2
         AND reconciliation.owner_uid=$3
       FOR UPDATE OF reconciliation,execution`,
      [input.reconciliationId,input.executionId,ownerUid],
    );
    if (record.rowCount !== 1) throw new Error('Reconciliation evidence was not found for this authenticated owner.');
    if (record.rows[0].status !== 'reconciliation_required') {
      throw new Error('Evidence integrity can only be checked while the execution remains quarantined.');
    }
    const claimedSha256 = String(record.rows[0].evidence_sha256);
    if (!SHA256.test(claimedSha256)) throw new Error('Stored evidence digest is invalid; refusing verification.');
    const integrityMatches = computedSha256 === claimedSha256;
    const inserted = await client.query(
      `INSERT INTO jerry_task_execution_evidence_integrity_checks
       (integrity_check_id,reconciliation_id,execution_id,owner_uid,claimed_sha256,
        computed_sha256,content_bytes,integrity_matches)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING checked_at AS "checkedAt"`,
      [integrityCheckId,input.reconciliationId,input.executionId,ownerUid,
       claimedSha256,computedSha256,contentBytes,integrityMatches],
    );
    await appendSharedSecurityAuditInTransaction(client,ownerUid,'task.execution_evidence_integrity_checked',{
      integrityCheckId,reconciliationId:input.reconciliationId,executionId:input.executionId,
      claimedSha256,computedSha256,contentBytes,integrityMatches,
      sourceAuthenticityVerified:false,executionOutcomeVerified:false,
      evidenceContentPersisted:false,ledgerStatusChanged:false,retryAuthorized:false,
      dispatchPerformed:false,externalActionsPerformed:false,
    });
    await client.query('COMMIT');
    return {
      integrityCheckId,reconciliationId:input.reconciliationId,executionId:input.executionId,
      claimedSha256,computedSha256,contentBytes,integrityMatches,
      checkedAt:new Date(inserted.rows[0].checkedAt).toISOString(),
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function listOwnerEvidenceIntegrityChecks(
  ownerUid: string,
  executionId: string,
  reconciliationId: string,
  database: Pool = createPool(),
): Promise<EvidenceIntegrityCheck[]> {
  const owner = ownerUid.trim();
  if (!owner || owner.length > 256 || !UUID.test(executionId) || !UUID.test(reconciliationId)) {
    throw new Error('A valid owner, execution and reconciliation identity are required.');
  }
  const result = await database.query(
    `SELECT check_record.integrity_check_id AS "integrityCheckId",
            check_record.reconciliation_id AS "reconciliationId",
            check_record.execution_id AS "executionId",
            check_record.claimed_sha256 AS "claimedSha256",
            check_record.computed_sha256 AS "computedSha256",
            check_record.content_bytes AS "contentBytes",
            check_record.integrity_matches AS "integrityMatches",
            check_record.checked_at AS "checkedAt"
     FROM jerry_task_execution_evidence_integrity_checks check_record
     JOIN jerry_task_execution_reconciliations reconciliation
       ON reconciliation.reconciliation_id=check_record.reconciliation_id
     WHERE check_record.owner_uid=$1
       AND check_record.execution_id=$2
       AND check_record.reconciliation_id=$3
       AND reconciliation.owner_uid=$1
     ORDER BY check_record.checked_at,check_record.integrity_check_id`,
    [owner,executionId,reconciliationId],
  );
  return result.rows.map((row:any)=>({
    ...row,
    checkedAt:new Date(row.checkedAt).toISOString(),
    contentBytes:Number(row.contentBytes),
  }));
}
