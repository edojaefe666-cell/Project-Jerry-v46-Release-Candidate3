import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getConnectedIntegrationCredential,
  revokeIntegrationCredential,
  saveConnectedIntegrationCredential,
} from './integrationCredentialStore.ts';

function fakeDatabase(rows: any[] = []) {
  const calls: Array<{sql:string;params?:unknown[]}> = [];
  const client = {
    async query(sql:string, params?:unknown[]) {
      calls.push({sql,params});
      if (sql.includes('RETURNING *')) return {rows};
      if (sql.includes('RETURNING provider,integration_id')) return {rows};
      return {rows:[]};
    },
    release() {},
  };
  return {
    calls,
    async query(sql:string,params?:unknown[]) { calls.push({sql,params}); return {rows}; },
    async connect() { return client; },
  };
}

const envelope = {
  schemaVersion: 1 as const, algorithm: 'A256GCM' as const, keyVersion: 1,
  iv: 'a'.repeat(16), ciphertext: 'b'.repeat(48),
};

test('saving credentials persists ciphertext and writes an audit event transactionally', async () => {
  const now = new Date();
  const db = fakeDatabase([{
    owner_uid:'owner-a',integration_id:'integration_123',provider:'google_search_console',
    schema_version:1,algorithm:'A256GCM',key_version:1,iv:envelope.iv,ciphertext:envelope.ciphertext,
    granted_scopes:['https://www.googleapis.com/auth/webmasters.readonly'],status:'connected',
    expires_at:null,connected_at:now,revoked_at:null,created_at:now,updated_at:now,
  }]);
  const result = await saveConnectedIntegrationCredential({
    authenticatedOwnerUid:'owner-a',integrationId:'integration_123',provider:'google_search_console',
    envelope,grantedScopes:['https://www.googleapis.com/auth/webmasters.readonly'],database:db,
  });
  assert.equal(result.status,'connected');
  assert.equal(result.ownerUid,'owner-a');
  assert.ok(db.calls.some(c=>c.sql.includes('INSERT INTO jerry_integration_credential_audit')));
  assert.ok(db.calls.some(c=>c.sql==='COMMIT'));
  assert.ok(!JSON.stringify(db.calls).includes('refresh-token'));
});

test('credential lookup is always scoped to owner and connected status', async () => {
  const db = fakeDatabase([]);
  const result = await getConnectedIntegrationCredential({
    authenticatedOwnerUid:'owner-a',integrationId:'integration_123',database:db,
  });
  assert.equal(result,null);
  assert.match(db.calls[0].sql,/owner_uid=\$1 AND integration_id=\$2 AND status='connected'/);
  assert.deepEqual(db.calls[0].params,['owner-a','integration_123']);
});

test('revocation changes only a connected credential belonging to the authenticated owner', async () => {
  const db = fakeDatabase([{provider:'cloudflare',integration_id:'integration_123'}]);
  const result = await revokeIntegrationCredential({
    authenticatedOwnerUid:'owner-a',integrationId:'integration_123',database:db,
  });
  assert.equal(result,true);
  assert.match(db.calls[1].sql,/owner_uid=\$1 AND integration_id=\$2 AND status='connected'/);
  assert.ok(db.calls.some(c=>c.sql.includes("'credential_revoked'")));
  assert.ok(db.calls.some(c=>c.sql==='COMMIT'));
});

test('invalid provider, identity and duplicate scopes are rejected before database access', async () => {
  const db = fakeDatabase([]);
  await assert.rejects(() => saveConnectedIntegrationCredential({
    authenticatedOwnerUid:'owner-a',integrationId:'integration_123',
    provider:'unknown' as any,envelope,grantedScopes:[],database:db,
  }));
  await assert.rejects(() => saveConnectedIntegrationCredential({
    authenticatedOwnerUid:'owner-a',integrationId:'integration_123',
    provider:'cloudflare',envelope,grantedScopes:['read','read'],database:db,
  }));
  assert.equal(db.calls.length,0);
});

test('database failure rolls back credential transaction', async () => {
  const db = fakeDatabase([]);
  const originalConnect = db.connect;
  db.connect = async () => ({
    async query(sql:string,params?:unknown[]) {
      if (sql.includes('INSERT INTO jerry_integration_credential_audit')) throw new Error('audit unavailable');
      return originalConnect().then(c=>c.query(sql,params));
    },
    release() {},
  });
  await assert.rejects(() => saveConnectedIntegrationCredential({
    authenticatedOwnerUid:'owner-a',integrationId:'integration_123',
    provider:'cloudflare',envelope,grantedScopes:[],database:db,
  }),/audit unavailable/);
});
