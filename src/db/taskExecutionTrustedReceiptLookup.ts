import type { Pool } from 'pg';
import { createPool } from './index.ts';
import { withSharedExecutionLease } from './executionControl.ts';
import { loadTrustedProviderReceiptKeyRegistry, resolveTrustedProviderForAction } from './taskExecutionTrustedKeyStore.ts';
import { verifyAndRecordTrustedProviderReceipt } from './taskExecutionTrustedReceiptStore.ts';
import type { SignedProviderReceipt, TrustedProviderReceiptKeyRegistry } from './taskExecutionTrustedReceipt.ts';
import { TaskExecutionReceiptLookupProviderRegistry } from './taskExecutionReceiptLookupProviderRegistry.ts';

export type TrustedReceiptLookupResult =
  | { status:'provider_not_configured' }
  | { status:'receipt_not_found';providerName:string }
  | { status:'verified_and_recorded';providerName:string;record:Awaited<ReturnType<typeof verifyAndRecordTrustedProviderReceipt>>['record'] };

/** Read-only provider query followed by the existing immutable signed-receipt intake transaction. */
export async function lookupAndRecordTrustedProviderReceipt(input:{
  ownerUid:string;
  executionId:string;
  signal:AbortSignal;
  database?:Pool;
  providerRegistry:TaskExecutionReceiptLookupProviderRegistry;
  now?:Date;
  loadKeys?:()=>Promise<TrustedProviderReceiptKeyRegistry>;
  resolveProvider?:(action:string)=>Promise<string>;
  record?:typeof verifyAndRecordTrustedProviderReceipt;
  withLease?:<T>(work:()=>Promise<T>)=>Promise<T>;
}):Promise<TrustedReceiptLookupResult> {
  const ownerUid=input.ownerUid.trim();
  if(!ownerUid || ownerUid.length>256 ||
     !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.executionId) ||
     !input.providerRegistry || !(input.signal instanceof AbortSignal)) {
    throw new Error('Authenticated owner, execution identity, provider registry and abort signal are required.');
  }
  const database=input.database ?? createPool();
  const withLease=input.withLease ?? (<T>(work:()=>Promise<T>)=>withSharedExecutionLease(()=>work()));
  return withLease(async()=>{
  const execution=await database.query(
    `SELECT execution_id AS "executionId",idempotency_key AS "idempotencyKey",
       action,status,external_reference AS "externalReference"
     FROM jerry_task_executions
     WHERE owner_uid=$1 AND execution_id=$2`,
    [ownerUid,input.executionId],
  );
  if(execution.rowCount!==1) throw new Error('Execution was not found for this authenticated owner.');
  const row=execution.rows[0];
  if(row.status!=='reconciliation_required') throw new Error('Provider receipt lookup is allowed only for quarantined executions.');
  const action=String(row.action);
  const expectedProviderName=await (input.resolveProvider ?? (value=>resolveTrustedProviderForAction(value,database,input.now)))(action);
  const adapter=input.providerRegistry.resolve(expectedProviderName,action);
  if(!adapter) return {status:'provider_not_configured'};
  if (input.signal.aborted) {
    throw new Error('Provider receipt lookup was cancelled before the provider request started.');
  }
  const abortError = () => new Error('Provider receipt lookup was cancelled or timed out.');
  let removeAbortListener = () => {};
  const aborted = new Promise<never>((_resolve, reject) => {
    const onAbort = () => reject(abortError());
    input.signal.addEventListener('abort', onAbort, { once: true });
    removeAbortListener = () => input.signal.removeEventListener('abort', onAbort);
    if (input.signal.aborted) onAbort();
  });
  let response: Awaited<ReturnType<typeof adapter.lookupReceipt>> | null;
  try {
    // Do not trust adapters to cooperate with AbortSignal. Race the provider
    // promise against cancellation so an unresponsive adapter cannot pin the
    // authenticated request or the shared emergency-stop lease indefinitely.
    response = await Promise.race([
      adapter.lookupReceipt({
        executionId:input.executionId,idempotencyKey:String(row.idempotencyKey),action,
        ...(row.externalReference ? {externalReference:String(row.externalReference)} : {}),
        signal:input.signal,
      }),
      aborted,
    ]);
  } finally {
    removeAbortListener();
  }
  if(!response) return {status:'receipt_not_found',providerName:expectedProviderName};
  const receipt=response.receipt as SignedProviderReceipt;
  if(!receipt || receipt.providerName!==expectedProviderName ||
     receipt.executionId!==input.executionId ||
     receipt.idempotencyKey!==String(row.idempotencyKey) || receipt.action!==action) {
    throw new Error('Provider lookup returned a receipt that does not match the trusted provider and execution.');
  }
  if(input.signal.aborted) throw new Error('Provider receipt lookup was cancelled or timed out.');
  const registry=await Promise.race([
    (input.loadKeys ?? (()=>loadTrustedProviderReceiptKeyRegistry(database)))(),
    new Promise<never>((_resolve,reject)=>{
      const onAbort=()=>reject(new Error('Provider receipt lookup was cancelled or timed out.'));
      input.signal.addEventListener('abort',onAbort,{once:true});
      if(input.signal.aborted) onAbort();
    }),
  ]);
  if(input.signal.aborted) throw new Error('Provider receipt lookup was cancelled or timed out.');
  const record=await (input.record ?? verifyAndRecordTrustedProviderReceipt)({
    ownerUid,executionId:input.executionId,receipt,expectedProviderName,
    signatureHex:response.signatureHex,registry,database,now:input.now,
  });
  return {status:'verified_and_recorded',providerName:expectedProviderName,record:record.record};
  });
}
