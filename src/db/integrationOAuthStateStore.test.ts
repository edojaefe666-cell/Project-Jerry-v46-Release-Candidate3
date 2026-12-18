import test from 'node:test';
import assert from 'node:assert/strict';
import { createOAuthPkceMaterial, OAUTH_READ_ONLY_SCOPES } from '../lib/integrationOAuthState.ts';
import { persistOAuthState, consumeOAuthState } from './integrationOAuthStateStore.ts';

function fakeDatabase() {
  const state: { row?: any; consumed?: boolean; statements: string[] } = { statements: [] };
  const client = {
    async query(sql: string, params: any[] = []) {
      state.statements.push(sql);
      if (sql.includes('INSERT INTO jerry_integration_oauth_states')) {
        state.row = {
          state_sha256: params[0], owner_uid: params[1], integration_id: params[2], provider: params[3],
          redirect_uri: params[4], requested_scopes: params[5], nonce_sha256: params[6],
          verifier_schema_version: params[7], verifier_algorithm: params[8], verifier_key_version: params[9],
          verifier_iv: params[10], verifier_ciphertext: params[11], created_at: params[12],
          expires_at: params[13], consumed_at: null,
        };
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('SELECT * FROM jerry_integration_oauth_states')) {
        if (!state.row || state.row.state_sha256 !== params[0] || state.row.owner_uid !== params[1] ||
            state.row.integration_id !== params[2] || state.row.provider !== params[3]) return { rows: [], rowCount: 0 };
        return { rows: [{ ...state.row, consumed_at: state.consumed ? new Date() : null }], rowCount: 1 };
      }
      if (sql.includes('UPDATE jerry_integration_oauth_states')) {
        if (state.consumed) return { rows: [], rowCount: 0 };
        state.consumed = true;
        return { rows: [{ state_sha256: params[0] }], rowCount: 1 };
      }
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [], rowCount: 0 };
      throw new Error('Unexpected SQL: ' + sql);
    },
    release() {},
  };
  return { state, database: { query: client.query.bind(client), async connect() { return client; } } };
}

test('persists only hashes and an encrypted verifier, then consumes once for exact owner and redirect', async () => {
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64url');
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = '1';
  const { database, state } = fakeDatabase();
  const material = createOAuthPkceMaterial({ context: { ownerUid: 'owner-a', provider: 'google_search_console',
    integrationId: 'integration_123' }, redirectUri: 'https://jerry.example.com/oauth/google/callback',
    scopes: [OAUTH_READ_ONLY_SCOPES.google_search_console![0]], now: 1_800_000_000_000 });
  await assert.rejects(() => persistOAuthState({ material, authenticatedOwnerUid: 'owner-b', database: database as never }), /authenticated owner/);
  assert.equal(state.row, undefined);
  await persistOAuthState({ material, authenticatedOwnerUid: 'owner-a', database: database as never });
  const persistedRow = (state as unknown as { row?: Record<string, any> }).row;
  assert.ok(persistedRow, 'OAuth state row must be persisted');
  assert.equal(persistedRow.state_sha256, material.stateSha256);
  assert.equal(persistedRow.nonce_sha256, material.nonceSha256);
  assert.equal(persistedRow.verifier_ciphertext.includes(material.codeVerifier), false);
  const consumed = await consumeOAuthState({ rawState: material.state, authenticatedOwnerUid: 'owner-a',
    context: { provider: 'google_search_console', integrationId: 'integration_123' },
    exactRedirectUri: material.redirectUri, now: 1_800_000_000_001, database: database as never });
  assert.equal(consumed?.codeVerifier, material.codeVerifier);
  assert.equal(consumed?.nonceSha256, material.nonceSha256);
  assert.equal(state.consumed, true);
  assert.equal(state.statements.includes('COMMIT'), true);
  const replay = await consumeOAuthState({ rawState: material.state, authenticatedOwnerUid: 'owner-a',
    context: { provider: 'google_search_console', integrationId: 'integration_123' },
    exactRedirectUri: material.redirectUri, now: 1_800_000_000_002, database: database as never });
  assert.equal(replay, null);
});

test('rejects cross-owner, cross-integration, wrong redirect and expired state', async () => {
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64url');
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = '1';
  const { database, state } = fakeDatabase();
  const material = createOAuthPkceMaterial({ context: { ownerUid: 'owner-a', provider: 'google_analytics',
    integrationId: 'integration_456' }, redirectUri: 'https://jerry.example.com/oauth/analytics/callback',
    scopes: [OAUTH_READ_ONLY_SCOPES.google_analytics![0]], now: 1_800_000_000_000 });
  await persistOAuthState({ material, authenticatedOwnerUid: 'owner-a', database: database as never });
  const common = { rawState: material.state, context: { provider: 'google_analytics' as const,
    integrationId: 'integration_456' }, now: 1_800_000_000_001, database: database as never };
  assert.equal(await consumeOAuthState({ ...common, authenticatedOwnerUid: 'owner-b',
    exactRedirectUri: material.redirectUri }), null);
  assert.equal(await consumeOAuthState({ ...common, authenticatedOwnerUid: 'owner-a',
    context: { ...common.context, integrationId: 'integration_other' },
    exactRedirectUri: material.redirectUri }), null);
  assert.equal(await consumeOAuthState({ ...common, authenticatedOwnerUid: 'owner-a',
    exactRedirectUri: 'https://attacker.example/callback' }), null);
  assert.equal(await consumeOAuthState({ ...common, authenticatedOwnerUid: 'owner-a',
    exactRedirectUri: material.redirectUri, now: 1_800_000_901_000 }), null);
  assert.equal(state.consumed, false);
});


test('rejects credential-bearing and fragment redirect URIs at the persistence boundary', async () => {
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY = Buffer.alloc(32, 11).toString('base64url');
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = '1';
  const material = createOAuthPkceMaterial({ context: { ownerUid: 'owner-a', provider: 'google_search_console', integrationId: 'integration_123' },
    redirectUri: 'https://jerry.example.com/oauth/google/callback',
    scopes: [OAUTH_READ_ONLY_SCOPES.google_search_console![0]], now: 1_800_000_000_000 });
  for (const redirectUri of ['https://user:pass@jerry.example.com/oauth/google/callback', 'https://jerry.example.com/oauth/google/callback#fragment']) {
    const { database, state } = fakeDatabase();
    await assert.rejects(() => persistOAuthState({ material: { ...material, redirectUri }, authenticatedOwnerUid: 'owner-a', database: database as never }), /OAuth redirect URI/);
    assert.equal(state.row, undefined);
  }
});
