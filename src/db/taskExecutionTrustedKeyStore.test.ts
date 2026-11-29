import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { listTrustedProviderKeyAudit, registerTrustedProviderKey, revokeTrustedProviderKey } from './taskExecutionTrustedKeyStore.ts';

function fakeDatabase(failAudit=false,revoking=false,alreadyRevoked=false) {
  const calls:string[]=[];
  const client={
    query:async(sql:string)=>{
      calls.push(sql.trim().split(/\s+/).slice(0,3).join(' '));
      if(sql.includes('INSERT INTO jerry_trusted_provider_key_audit')&&failAudit) throw new Error('audit write unavailable');
      if(sql.includes('INSERT INTO jerry_trusted_provider_keys')) return {rows:[{registeredAt:'2026-11-29T12:00:00.000Z'}],rowCount:1};
      if(sql.includes('SELECT public_key_sha256')) return {rows:[{publicKeySha256:'a'.repeat(64),actions:['outgoing_payment']}],rowCount:1};
      if(sql.includes('SELECT 1 FROM jerry_trusted_provider_key_revocations')) return {rows:alreadyRevoked?[{present:1}]:[],rowCount:alreadyRevoked?1:0};
      if(sql.includes('INSERT INTO jerry_trusted_provider_key_revocations')) return {rows:[{recordedAt:'2026-11-29T12:00:00.000Z'}],rowCount:1};
      return {rows:[],rowCount:1};
    },
    release:()=>{calls.push('RELEASE');},
  };
  const db={connect:async()=>client};
  return {db:db as unknown as Pool,calls};
}
function key() {
  const pair=generateKeyPairSync('ed25519');
  return {providerName:'provider-a',keyId:'key-a',publicKeyPem:pair.publicKey.export({type:'spki',format:'pem'}).toString(),actions:['outgoing_payment'],notBefore:'2026-11-29T00:00:00.000Z',notAfter:'2027-11-29T00:00:00.000Z'};
}

test('key registration rolls back when immutable audit insertion fails',async()=>{
  const fake=fakeDatabase(true);
  await assert.rejects(registerTrustedProviderKey({key:key(),registeredBy:'release-admin',database:fake.db}),/audit write unavailable/);
  assert.ok(fake.calls.includes('BEGIN'));
  assert.ok(fake.calls.includes('ROLLBACK'));
  assert.ok(!fake.calls.includes('COMMIT'));
  assert.ok(fake.calls.includes('RELEASE'));
});

test('key revocation rolls back when immutable audit insertion fails',async()=>{
  const fake=fakeDatabase(true,true);
  await assert.rejects(revokeTrustedProviderKey({
    providerName:'provider-a',keyId:'key-a',revokedAt:'2026-11-29T12:00:00.000Z',
    revokedBy:'release-admin',reason:'suspected compromise',database:fake.db,
  }),/audit write unavailable/);
  assert.ok(fake.calls.includes('BEGIN'));
  assert.ok(fake.calls.includes('ROLLBACK'));
  assert.ok(!fake.calls.includes('COMMIT'));
  assert.ok(fake.calls.includes('RELEASE'));
});


test('trusted provider key revocation is irreversible and rejects duplicates',async()=>{
  const fake=fakeDatabase(false,true,true);
  await assert.rejects(revokeTrustedProviderKey({
    providerName:'provider-a',keyId:'key-a',revokedAt:new Date().toISOString(),
    revokedBy:'release-admin',reason:'duplicate revocation',database:fake.db,
  }),/already revoked/);
  assert.ok(fake.calls.includes('BEGIN'));
  assert.ok(fake.calls.includes('ROLLBACK'));
  assert.ok(!fake.calls.includes('COMMIT'));
});

test('trusted provider key revocation rejects future-dated effective times',async()=>{
  const fake=fakeDatabase(false,true);
  await assert.rejects(revokeTrustedProviderKey({
    providerName:'provider-a',keyId:'key-a',revokedAt:new Date(Date.now()+60*60*1000).toISOString(),
    revokedBy:'release-admin',reason:'future revocation',database:fake.db,
  }),/future-dated/);
  assert.equal(fake.calls.length,0);
});


test('trusted provider key audit history is bounded and newest-first',async()=>{
  let captured:{sql:string;values:unknown[]}|undefined;
  const database={
    query:async(sql:string,values:unknown[])=>{
      captured={sql,values};
      return {rows:[],rowCount:0};
    },
  } as unknown as Pool;
  await listTrustedProviderKeyAudit(database,250);
  assert.deepEqual(captured?.values,[250]);
  assert.match(captured?.sql??'',/ORDER BY event_at DESC,audit_id DESC LIMIT \$1/);
});

test('trusted provider key audit history rejects invalid limits before querying',async()=>{
  let queried=false;
  const database={query:async()=>{queried=true;return {rows:[],rowCount:0};}} as unknown as Pool;
  for(const limit of [0,-1,1.5,501,Number.NaN,Number.POSITIVE_INFINITY]) {
    await assert.rejects(listTrustedProviderKeyAudit(database,limit),/between 1 and 500/);
  }
  assert.equal(queried,false);
});

test('canonical public-key fingerprint prevents the same key being reintroduced under another ID',async()=>{
  const pair=generateKeyPairSync('ed25519');
  const pem=pair.publicKey.export({type:'spki',format:'pem'}).toString();
  const fingerprints=new Set<string>();
  let auditEvents=0;
  const client={
    query:async(sql:string,values:unknown[]=[]):Promise<any>=>{
      if(sql.includes('INSERT INTO jerry_trusted_provider_keys')) {
        const fingerprint=String(values[3]);
        if(fingerprints.has(fingerprint)) {
          const error=Object.assign(new Error('duplicate trusted public-key fingerprint'),{code:'23505'});
          throw error;
        }
        fingerprints.add(fingerprint);
        return {rows:[{registeredAt:'2026-11-29T12:00:00.000Z'}],rowCount:1};
      }
      if(sql.includes('INSERT INTO jerry_trusted_provider_key_audit')) auditEvents++;
      return {rows:[],rowCount:1};
    },
    release:()=>undefined,
  };
  const database={connect:async()=>client} as unknown as Pool;
  const base={providerName:'provider-a',publicKeyPem:pem,actions:['outgoing_payment'],notBefore:'2026-11-29T00:00:00.000Z',notAfter:'2027-11-29T00:00:00.000Z'};
  await registerTrustedProviderKey({key:{...base,keyId:'first-key'},registeredBy:'release-admin',database});
  await assert.rejects(registerTrustedProviderKey({key:{...base,keyId:'replacement-key'},registeredBy:'release-admin',database}),/duplicate trusted public-key fingerprint/);
  assert.equal(fingerprints.size,1);
  assert.equal(auditEvents,1);
});
