import { createHash, createPublicKey, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';
import {
  createTrustedProviderReceiptKeyRegistry,
  type TrustedProviderReceiptKey,
  type TrustedProviderReceiptKeyRegistry,
} from './taskExecutionTrustedReceipt.ts';

export interface PersistedTrustedProviderKey extends Omit<TrustedProviderReceiptKey,'revokedAt'> {
  registeredBy:string;
  registeredAt:string;
  publicKeySha256:string;
}
export interface TrustedProviderKeyRevocation {
  providerName:string;
  keyId:string;
  revokedAt:string;
  revokedBy:string;
  reason:string;
  recordedAt:string;
}

function requiredActor(value:string):string {
  const actor=value.trim();
  if(!actor || actor.length>256) throw new Error('A privileged trust-registry actor identity is required.');
  return actor;
}

export async function registerTrustedProviderKey(input:{
  key:Omit<TrustedProviderReceiptKey,'revokedAt'>;
  registeredBy:string;
  database?:Pool;
}):Promise<PersistedTrustedProviderKey> {
  const actor=requiredActor(input.registeredBy);
  // Reuse the cryptographic registry's strict PEM, Ed25519, action and date validation.
  const parsedPublicKey=createPublicKey(input.key.publicKeyPem);
  const canonicalPublicKeyPem=parsedPublicKey.export({type:'spki',format:'pem'}).toString();
  const canonicalKey={...input.key,publicKeyPem:canonicalPublicKeyPem};
  // Validate the canonical representation and fingerprint key material, not caller PEM formatting.
  const validator=createTrustedProviderReceiptKeyRegistry();
  validator.register(canonicalKey);
  const digest=createHash('sha256').update(parsedPublicKey.export({type:'spki',format:'der'})).digest('hex');
  const client:PoolClient=await (input.database??createPool()).connect();
  try {
    await client.query('BEGIN');
    const result=await client.query(
      `INSERT INTO jerry_trusted_provider_keys
       (provider_name,key_id,public_key_pem,public_key_sha256,allowed_actions,
        not_before,not_after,registered_by)
       VALUES($1,$2,$3,$4,$5,$6::timestamptz,$7::timestamptz,$8)
       RETURNING registered_at AS "registeredAt"`,
      [input.key.providerName,input.key.keyId,input.key.publicKeyPem,digest,
       [...input.key.actions],input.key.notBefore,input.key.notAfter,actor],
    );
    await client.query(
      `INSERT INTO jerry_trusted_provider_key_audit
       (audit_id,provider_name,key_id,event_type,actor,public_key_sha256,allowed_actions)
       VALUES($1,$2,$3,'key_registered',$4,$5,$6)`,
      [randomUUID(),input.key.providerName,input.key.keyId,actor,digest,[...canonicalKey.actions]],
    );
    await client.query('COMMIT');
    return {
      ...canonicalKey,registeredBy:actor,registeredAt:new Date(result.rows[0].registeredAt).toISOString(),
      publicKeySha256:digest,
    };
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>undefined);
    throw error;
  } finally { client.release(); }
}

export async function revokeTrustedProviderKey(input:{
  providerName:string;
  keyId:string;
  revokedAt:string;
  revokedBy:string;
  reason:string;
  database?:Pool;
}):Promise<TrustedProviderKeyRevocation> {
  const actor=requiredActor(input.revokedBy);
  const reason=input.reason.trim();
  const revokedAtMs=Date.parse(input.revokedAt);
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(input.providerName) ||
     !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,199}$/.test(input.keyId) ||
     !reason || reason.length>1000 || !Number.isFinite(revokedAtMs) ||
     new Date(revokedAtMs).toISOString()!==input.revokedAt ||
     revokedAtMs>Date.now()+30_000) {
    throw new Error('Trusted provider key revocation details are invalid or future-dated.');
  }
  const db=input.database??createPool();
  const client:PoolClient=await db.connect();
  try {
    await client.query('BEGIN');
    // Serialize revocations for this trust root. A concurrent second revocation
    // must not create a second lifecycle event or appear to succeed.
    const key=await client.query(
      'SELECT public_key_sha256 AS "publicKeySha256",allowed_actions AS actions FROM jerry_trusted_provider_keys WHERE provider_name=$1 AND key_id=$2 FOR UPDATE',
      [input.providerName,input.keyId],
    );
    if(key.rowCount!==1) throw new Error('Trusted provider key was not found.');
    const priorRevocation=await client.query(
      'SELECT 1 FROM jerry_trusted_provider_key_revocations WHERE provider_name=$1 AND key_id=$2 LIMIT 1',
      [input.providerName,input.keyId],
    );
    if(priorRevocation.rowCount) throw new Error('Trusted provider key is already revoked; revocation is irreversible.');
    const result=await client.query(
      `INSERT INTO jerry_trusted_provider_key_revocations
       (provider_name,key_id,revoked_at,revoked_by,reason)
       VALUES($1,$2,$3::timestamptz,$4,$5)
       RETURNING recorded_at AS "recordedAt"`,
      [input.providerName,input.keyId,input.revokedAt,actor,reason],
    );
    await client.query(
      `INSERT INTO jerry_trusted_provider_key_audit
       (audit_id,provider_name,key_id,event_type,actor,public_key_sha256,allowed_actions,reason)
       VALUES($1,$2,$3,'key_revoked',$4,$5,$6,$7)`,
      [randomUUID(),input.providerName,input.keyId,actor,key.rows[0].publicKeySha256,key.rows[0].actions,reason],
    );
    await client.query('COMMIT');
    return {
      providerName:input.providerName,keyId:input.keyId,revokedAt:input.revokedAt,
      revokedBy:actor,reason,recordedAt:new Date(result.rows[0].recordedAt).toISOString(),
    };
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Load current public trust roots from durable storage; missing table/config fails closed. */
export async function loadTrustedProviderReceiptKeyRegistry(
  database:Pool=createPool(),
):Promise<TrustedProviderReceiptKeyRegistry> {
  const result=await database.query(
    `SELECT k.provider_name AS "providerName",k.key_id AS "keyId",
      k.public_key_pem AS "publicKeyPem",k.allowed_actions AS actions,
      k.not_before AS "notBefore",k.not_after AS "notAfter",
      revocation.revoked_at AS "revokedAt"
     FROM jerry_trusted_provider_keys k
     LEFT JOIN jerry_trusted_provider_key_revocations revocation
       ON revocation.provider_name=k.provider_name AND revocation.key_id=k.key_id
     ORDER BY k.provider_name,k.key_id`,
  );
  const registry=createTrustedProviderReceiptKeyRegistry();
  for(const row of result.rows) {
    const key:TrustedProviderReceiptKey={
      providerName:row.providerName,keyId:row.keyId,publicKeyPem:row.publicKeyPem,
      actions:row.actions,notBefore:new Date(row.notBefore).toISOString(),
      notAfter:new Date(row.notAfter).toISOString(),
    };
    registry.register(key);
    if(row.revokedAt) registry.revoke(key.providerName,key.keyId,new Date(row.revokedAt).toISOString());
  }
  return registry;
}

/** Resolve a single provider for an execution action from currently valid, unrevoked trust roots.
 * Multiple key IDs for one provider are allowed during rotation; multiple providers
 * claiming the same action are ambiguous and must block receipt intake.
 */
export async function resolveTrustedProviderForAction(
  action:string,
  database:Pool=createPool(),
  now:Date=new Date(),
):Promise<string> {
  if(!action || action.length>128 || !Number.isFinite(now.getTime())) {
    throw new Error('A valid action and timestamp are required for provider resolution.');
  }
  const result=await database.query(
    `SELECT DISTINCT k.provider_name
     FROM jerry_trusted_provider_keys k
     WHERE $1=ANY(k.allowed_actions)
       AND k.not_before <= $2::timestamptz
       AND k.not_after > $2::timestamptz
       AND NOT EXISTS (
         SELECT 1 FROM jerry_trusted_provider_key_revocations r
         WHERE r.provider_name=k.provider_name AND r.key_id=k.key_id
           AND r.revoked_at <= $2::timestamptz
       )
     ORDER BY k.provider_name`,
    [action,now.toISOString()],
  );
  if(result.rowCount===0) throw new Error('No currently trusted provider is configured for this execution action.');
  if(result.rowCount!==1) throw new Error('Multiple trusted providers claim this action; receipt intake is blocked until configuration is unambiguous.');
  return String(result.rows[0].provider_name);
}

export async function listTrustedProviderKeyRegistry(
  database:Pool=createPool(),
):Promise<{keys:PersistedTrustedProviderKey[];revocations:TrustedProviderKeyRevocation[]}> {
  const [keys,revocations]=await Promise.all([
    database.query(
      `SELECT provider_name AS "providerName",key_id AS "keyId",
        public_key_pem AS "publicKeyPem",public_key_sha256 AS "publicKeySha256",
        allowed_actions AS actions,not_before AS "notBefore",not_after AS "notAfter",
        registered_by AS "registeredBy",registered_at AS "registeredAt"
       FROM jerry_trusted_provider_keys ORDER BY provider_name,key_id`,
    ),
    database.query(
      `SELECT provider_name AS "providerName",key_id AS "keyId",
        revoked_at AS "revokedAt",revoked_by AS "revokedBy",reason,
        recorded_at AS "recordedAt"
       FROM jerry_trusted_provider_key_revocations ORDER BY revoked_at,provider_name,key_id`,
    ),
  ]);
  return {
    keys:keys.rows.map((row:any)=>({
      ...row,notBefore:new Date(row.notBefore).toISOString(),
      notAfter:new Date(row.notAfter).toISOString(),registeredAt:new Date(row.registeredAt).toISOString(),
    })),
    revocations:revocations.rows.map((row:any)=>({
      ...row,revokedAt:new Date(row.revokedAt).toISOString(),
      recordedAt:new Date(row.recordedAt).toISOString(),
    })),
  };
}

export interface TrustedProviderKeyAuditEvent {
  auditId:string;providerName:string;keyId:string;eventType:'key_registered'|'key_revoked';
  actor:string;eventAt:string;publicKeySha256:string;actions:string[];reason:string|null;
}

/** Read immutable trust-root lifecycle audit evidence. */
export async function listTrustedProviderKeyAudit(
  database:Pool=createPool(),
  limit=100,
):Promise<TrustedProviderKeyAuditEvent[]> {
  if(!Number.isSafeInteger(limit) || limit<1 || limit>500) {
    throw new Error('Trusted provider key audit limit must be an integer between 1 and 500.');
  }
  const result=await database.query(
    `SELECT audit_id AS "auditId",provider_name AS "providerName",key_id AS "keyId",
      event_type AS "eventType",actor,event_at AS "eventAt",
      public_key_sha256 AS "publicKeySha256",allowed_actions AS actions,reason
     FROM jerry_trusted_provider_key_audit
     ORDER BY event_at DESC,audit_id DESC LIMIT $1`,
    [limit],
  );
  return result.rows.map((row:any)=>({...row,eventAt:new Date(row.eventAt).toISOString()}));
}
