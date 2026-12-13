import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';
import { appendSharedSecurityAuditInTransaction } from './approvalStore.ts';

export type TaskReconciliationDecision = 'confirmed_effect' | 'confirmed_no_effect' | 'unresolved';
export type TaskReconciliationEvidenceSource =
  | 'provider_dashboard' | 'bank_statement' | 'blockchain_explorer'
  | 'recipient_confirmation' | 'service_record' | 'other';

export interface OwnerTaskReconciliation {
  reconciliationId: string;
  executionId: string;
  decision: TaskReconciliationDecision;
  evidenceSource: TaskReconciliationEvidenceSource;
  evidenceReference: string;
  evidenceSha256: string;
  observedAt: string;
  ownerStatement: string;
  createdAt: string;
}

const DECISIONS = new Set<TaskReconciliationDecision>([
  'confirmed_effect','confirmed_no_effect','unresolved',
]);
const SOURCES = new Set<TaskReconciliationEvidenceSource>([
  'provider_dashboard','bank_statement','blockchain_explorer',
  'recipient_confirmation','service_record','other',
]);

function normalize(input: {
  ownerUid: string;
  executionId: string;
  decision: TaskReconciliationDecision;
  evidenceSource: TaskReconciliationEvidenceSource;
  evidenceReference: string;
  evidenceSha256: string;
  observedAt: string;
  ownerStatement: string;
}) {
  const ownerUid = input.ownerUid.trim();
  const evidenceReference = input.evidenceReference.trim();
  const ownerStatement = input.ownerStatement.trim();
  const observedAt = new Date(input.observedAt);
  if (!ownerUid || ownerUid.length > 256 ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.executionId) ||
      !DECISIONS.has(input.decision) || !SOURCES.has(input.evidenceSource) ||
      !evidenceReference || evidenceReference.length > 1024 ||
      !/^[a-f0-9]{64}$/.test(input.evidenceSha256) ||
      !Number.isFinite(observedAt.getTime()) ||
      observedAt.getTime() > Date.now() + 5 * 60_000 ||
      !ownerStatement || ownerStatement.length > 2000) {
    throw new Error('Valid owner, execution, reconciliation decision, evidence reference, SHA-256 digest, observed time and statement are required.');
  }
  return { ownerUid, evidenceReference, ownerStatement, observedAt };
}

/**
 * Append an owner-attested reconciliation record for a quarantined execution.
 * The evidence is not independently verified by Jerry. It is a review artifact,
 * not a status transition, retry permission, approval, or provider dispatch.
 */
export async function addOwnerTaskExecutionReconciliation(input: {
  ownerUid: string;
  executionId: string;
  decision: TaskReconciliationDecision;
  evidenceSource: TaskReconciliationEvidenceSource;
  evidenceReference: string;
  evidenceSha256: string;
  observedAt: string;
  ownerStatement: string;
  database?: Pool;
}): Promise<OwnerTaskReconciliation> {
  const normalized = normalize(input);
  const client: PoolClient = await (input.database ?? createPool()).connect();
  const reconciliationId = randomUUID();
  try {
    await client.query('BEGIN');
    const execution = await client.query(
      `SELECT execution_id,tenant_id,status FROM jerry_task_executions
       WHERE execution_id=$1 AND owner_uid=$2 FOR UPDATE`,
      [input.executionId,normalized.ownerUid],
    );
    if (execution.rowCount !== 1) throw new Error('Execution was not found for this authenticated owner.');
    const row = execution.rows[0];
    if (row.status !== 'reconciliation_required') {
      throw new Error('Only quarantined executions can receive reconciliation evidence.');
    }
    const inserted = await client.query(
      `INSERT INTO jerry_task_execution_reconciliations
       (reconciliation_id,execution_id,tenant_id,owner_uid,decision,evidence_source,
        evidence_reference,evidence_sha256,observed_at,owner_statement)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::timestamptz,$10)
       RETURNING created_at AS "createdAt"`,
      [reconciliationId,input.executionId,row.tenant_id,normalized.ownerUid,
       input.decision,input.evidenceSource,normalized.evidenceReference,
       input.evidenceSha256,normalized.observedAt.toISOString(),normalized.ownerStatement],
    );
    await appendSharedSecurityAuditInTransaction(client,normalized.ownerUid,'task.execution_reconciliation_attested',{
      reconciliationId,executionId:input.executionId,tenantId:row.tenant_id,
      decision:input.decision,evidenceSource:input.evidenceSource,
      evidenceSha256:input.evidenceSha256,observedAt:normalized.observedAt.toISOString(),
      ownerAttested:true,evidenceIndependentlyVerifiedByJerry:false,
      ledgerStatusChanged:false,retryAuthorized:false,
      dispatchPerformed:false,externalActionsPerformed:false,
    });
    await client.query('COMMIT');
    return {
      reconciliationId,executionId:input.executionId,decision:input.decision,
      evidenceSource:input.evidenceSource,evidenceReference:normalized.evidenceReference,
      evidenceSha256:input.evidenceSha256,observedAt:normalized.observedAt.toISOString(),
      ownerStatement:normalized.ownerStatement,
      createdAt:new Date(inserted.rows[0].createdAt).toISOString(),
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function listOwnerTaskExecutionReconciliations(
  ownerUid: string,
  executionId: string,
  database: Pool = createPool(),
): Promise<OwnerTaskReconciliation[]> {
  const owner = ownerUid.trim();
  if (!owner || owner.length > 256 ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(executionId)) {
    throw new Error('A valid owner and execution identity are required.');
  }
  const result = await database.query(
    `SELECT reconciliation_id AS "reconciliationId",execution_id AS "executionId",
            decision,evidence_source AS "evidenceSource",
            evidence_reference AS "evidenceReference",evidence_sha256 AS "evidenceSha256",
            observed_at AS "observedAt",owner_statement AS "ownerStatement",
            created_at AS "createdAt"
     FROM jerry_task_execution_reconciliations
     WHERE owner_uid=$1 AND execution_id=$2
     ORDER BY created_at,reconciliation_id`,
    [owner,executionId],
  );
  return result.rows.map((row:any)=>({
    ...row,
    observedAt:new Date(row.observedAt).toISOString(),
    createdAt:new Date(row.createdAt).toISOString(),
  }));
}
