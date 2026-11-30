import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';
import { appendSharedSecurityAuditInTransaction } from './approvalStore.ts';
import {
  TrustedProviderReceiptKeyRegistry,
  serializeTrustedProviderReceipt,
  type SignedProviderReceipt,
  type TrustedReceiptVerification,
} from './taskExecutionTrustedReceipt.ts';

export interface RecordedTrustedProviderReceipt {
  trustedReceiptId:string;
  executionId:string;
  providerName:string;
  keyId:string;
  receiptId:string;
  action:string;
  outcome:'accepted'|'rejected'|'settled'|'not_found';
  externalReference:string|null;
  issuedAt:string;
  expiresAt:string;
  signedReceiptSha256:string;
  signatureSha256:string;
  recordedAt:string;
}

export async function verifyAndRecordTrustedProviderReceipt(input:{
  ownerUid:string;
  executionId:string;
  receipt:SignedProviderReceipt;
  expectedProviderName:string;
  signatureHex:string;
  registry:TrustedProviderReceiptKeyRegistry;
  database?:Pool;
  now?:Date;
}):Promise<{record:RecordedTrustedProviderReceipt;verification:Extract<TrustedReceiptVerification,{verified:true}>}> {
  const ownerUid=input.ownerUid.trim();
  if(!ownerUid || ownerUid.length>256 ||
     !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.executionId) ||
     !(input.registry instanceof TrustedProviderReceiptKeyRegistry)) {
    throw new Error('Authenticated owner, execution identity and trusted key registry are required.');
  }
  const client:PoolClient=await (input.database ?? createPool()).connect();
  try {
    await client.query('BEGIN');
    const execution=await client.query(
      `SELECT owner_uid,action,idempotency_key,status
       FROM jerry_task_executions
       WHERE execution_id=$1 AND owner_uid=$2
       FOR UPDATE`,
      [input.executionId,ownerUid],
    );
    if(execution.rowCount!==1) throw new Error('Execution was not found for this authenticated owner.');
    const row=execution.rows[0];
    if(row.status!=='reconciliation_required') {
      throw new Error('Trusted provider receipts can only be recorded for quarantined executions.');
    }
    const verification=input.registry.verify(input.receipt,input.signatureHex,{
      providerName:input.expectedProviderName,
      executionId:input.executionId,
      idempotencyKey:String(row.idempotency_key),
      action:String(row.action),
      now:input.now,
    });
    if(!verification.verified) throw new Error('Trusted provider receipt rejected: '+verification.reason);
    const signedBytes=Buffer.from(serializeTrustedProviderReceipt(input.receipt),'utf8');
    const signedReceiptSha256=createHash('sha256').update(signedBytes).digest('hex');
    const signatureSha256=createHash('sha256').update(Buffer.from(input.signatureHex,'hex')).digest('hex');
    const trustedReceiptId=randomUUID();
    const inserted=await client.query(
      `INSERT INTO jerry_task_execution_trusted_receipts
       (trusted_receipt_id,execution_id,owner_uid,provider_name,key_id,receipt_id,
        idempotency_key,action,outcome,external_reference,issued_at,expires_at,
        signed_receipt_sha256,signature_sha256)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::timestamptz,$12::timestamptz,$13,$14)
       RETURNING recorded_at AS "recordedAt"`,
      [trustedReceiptId,input.executionId,ownerUid,verification.providerName,
       verification.keyId,verification.receiptId,String(row.idempotency_key),
       String(row.action),verification.outcome,verification.externalReference,
       verification.issuedAt,verification.expiresAt,signedReceiptSha256,signatureSha256],
    );
    await appendSharedSecurityAuditInTransaction(client,ownerUid,'task.execution_trusted_provider_receipt_verified',{
      trustedReceiptId,executionId:input.executionId,providerName:verification.providerName,
      keyId:verification.keyId,receiptId:verification.receiptId,
      outcome:verification.outcome,externalReference:verification.externalReference,
      signedReceiptSha256,signatureSha256,cryptographicSignatureVerified:true,
      trustedKeySignatureVerified:true,providerSourceAuthenticityVerified:false,realWorldOutcomeIndependentlyConfirmed:false,
      ledgerStatusChanged:false,retryAuthorized:false,dispatchPerformed:false,
      externalActionsPerformed:false,
    });
    await client.query('COMMIT');
    return {
      record:{
        trustedReceiptId,executionId:input.executionId,providerName:verification.providerName,
        keyId:verification.keyId,receiptId:verification.receiptId,action:String(row.action),
        outcome:verification.outcome,externalReference:verification.externalReference,
        issuedAt:verification.issuedAt,expiresAt:verification.expiresAt,
        signedReceiptSha256,signatureSha256,
        recordedAt:new Date(inserted.rows[0].recordedAt).toISOString(),
      },
      verification,
    };
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function listOwnerTrustedProviderReceipts(
  ownerUid:string,executionId:string,database:Pool=createPool(),
):Promise<RecordedTrustedProviderReceipt[]> {
  const owner=ownerUid.trim();
  if(!owner || owner.length>256 ||
     !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(executionId)) {
    throw new Error('A valid owner and execution identity are required.');
  }
  const result=await database.query(
    `SELECT trusted_receipt_id AS "trustedReceiptId",execution_id AS "executionId",
      provider_name AS "providerName",key_id AS "keyId",receipt_id AS "receiptId",
      action,outcome,external_reference AS "externalReference",
      issued_at AS "issuedAt",expires_at AS "expiresAt",
      signed_receipt_sha256 AS "signedReceiptSha256",
      signature_sha256 AS "signatureSha256",recorded_at AS "recordedAt"
     FROM jerry_task_execution_trusted_receipts
     WHERE owner_uid=$1 AND execution_id=$2
     ORDER BY recorded_at,trusted_receipt_id`,
    [owner,executionId],
  );
  return result.rows.map((row:any)=>({
    ...row,
    issuedAt:new Date(row.issuedAt).toISOString(),
    expiresAt:new Date(row.expiresAt).toISOString(),
    recordedAt:new Date(row.recordedAt).toISOString(),
  }));
}
