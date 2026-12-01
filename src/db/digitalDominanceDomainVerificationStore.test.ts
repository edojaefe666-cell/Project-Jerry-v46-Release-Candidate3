import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStoredDomainVerificationChallenge,
  verifyAndConsumeStoredDomainChallenge,
  getVerifiedDomainForProperty,
} from './digitalDominanceDomainVerificationStore.ts';

function fakeDatabase() {
  const state: { challenge?: any; consumed?: boolean; verified?: any; statements: string[] } = { statements: [] };
  const client = {
    async query(sql: string, params: any[] = []) {
      state.statements.push(sql);
      if (sql.includes('INSERT INTO jerry_domain_verification_challenges')) {
        state.challenge = {
          challenge_id: params[0], owner_uid: params[1], property_id: params[2],
          domain: params[3], record_name: params[4], token_sha256: params[5],
          created_at: new Date(params[6]), expires_at: new Date(params[7]), consumed_at: null,
        };
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('SELECT challenge_id::text')) {
        if (!state.challenge || state.challenge.challenge_id !== params[0] ||
            state.challenge.owner_uid !== params[1] || state.challenge.property_id !== params[2]) {
          return { rows: [], rowCount: 0 };
        }
        return { rows: [{ ...state.challenge, consumed_at: state.consumed ? new Date() : null }], rowCount: 1 };
      }
      if (sql.includes('UPDATE jerry_domain_verification_challenges')) {
        if (state.consumed) return { rows: [], rowCount: 0 };
        state.consumed = true;
        return { rows: [{ challenge_id: params[0] }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO jerry_verified_domains')) {
        state.verified = { ownerUid: params[0], propertyId: params[1], domain: params[2] };
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('SELECT domain, verified_at')) {
        if (!state.verified || state.verified.ownerUid !== params[0] || state.verified.propertyId !== params[1]) {
          return { rows: [], rowCount: 0 };
        }
        return { rows: [{ domain: state.verified.domain, verified_at: new Date('2026-12-01T00:00:00Z') }], rowCount: 1 };
      }
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.includes('CREATE TABLE') || sql.includes('CREATE INDEX')) {
        return { rows: [], rowCount: 0 };
      }
      throw new Error('Unexpected SQL in fake database: ' + sql);
    },
    release() {},
  };
  const database = {
    query: client.query.bind(client),
    async connect() { return client; },
  };
  return { database, state };
}

test('persists owner/property-bound challenge with hash only and returns DNS instructions', async () => {
  const { database, state } = fakeDatabase();
  const result = await createStoredDomainVerificationChallenge({
    authenticatedOwnerUid: 'owner-a', propertyId: 'property-1', domain: 'www.example.com',
    now: 1_800_000_000_000, database: database as never,
  });
  assert.equal(result.challenge.ownerUid, 'owner-a');
  assert.equal(result.challenge.propertyId, 'property-1');
  assert.equal(result.instructions.recordType, 'TXT');
  assert.equal(state.challenge.token_sha256.length, 64);
  assert.equal('recordValue' in state.challenge, false);
  assert.ok(state.statements.some(sql => sql.includes('CREATE TABLE IF NOT EXISTS jerry_domain_verification_challenges')));
});

test('atomically consumes exact TXT proof and stores verified property ownership', async () => {
  const { database, state } = fakeDatabase();
  const challenge = await createStoredDomainVerificationChallenge({
    authenticatedOwnerUid: 'owner-a', propertyId: 'property-1', domain: 'example.com',
    now: 1_800_000_000_000, database: database as never,
  });
  const verified = await verifyAndConsumeStoredDomainChallenge({
    authenticatedOwnerUid: 'owner-a', propertyId: 'property-1',
    challengeId: challenge.challenge.challengeId,
    observedTxtRecords: [challenge.instructions.recordValue],
    now: 1_800_000_000_001, database: database as never,
  });
  assert.deepEqual(verified, { verified: true, domain: 'example.com' });
  assert.equal(state.consumed, true);
  assert.deepEqual(state.verified, { ownerUid: 'owner-a', propertyId: 'property-1', domain: 'example.com' });
  assert.ok(state.statements.includes('COMMIT'));
  assert.equal(state.statements.includes('ROLLBACK'), false);
});

test('rejects cross-owner, cross-property, incorrect TXT and replay attempts', async () => {
  const { database, state } = fakeDatabase();
  const challenge = await createStoredDomainVerificationChallenge({
    authenticatedOwnerUid: 'owner-a', propertyId: 'property-1', domain: 'example.com',
    now: 1_800_000_000_000, database: database as never,
  });
  const args = {
    challengeId: challenge.challenge.challengeId,
    observedTxtRecords: [challenge.instructions.recordValue],
    now: 1_800_000_000_001, database: database as never,
  };
  assert.deepEqual(await verifyAndConsumeStoredDomainChallenge({
    ...args, authenticatedOwnerUid: 'owner-b', propertyId: 'property-1',
  }), { verified: false });
  assert.deepEqual(await verifyAndConsumeStoredDomainChallenge({
    ...args, authenticatedOwnerUid: 'owner-a', propertyId: 'property-2',
  }), { verified: false });
  assert.deepEqual(await verifyAndConsumeStoredDomainChallenge({
    ...args, authenticatedOwnerUid: 'owner-a', propertyId: 'property-1',
    observedTxtRecords: ['wrong-proof'],
  }), { verified: false });
  assert.equal(state.consumed, false);
  assert.deepEqual(await verifyAndConsumeStoredDomainChallenge({
    ...args, authenticatedOwnerUid: 'owner-a', propertyId: 'property-1',
  }), { verified: true, domain: 'example.com' });
  assert.deepEqual(await verifyAndConsumeStoredDomainChallenge({
    ...args, authenticatedOwnerUid: 'owner-a', propertyId: 'property-1',
  }), { verified: false });
});

test('verified-domain lookup is scoped to authenticated owner and property', async () => {
  const { database } = fakeDatabase();
  const challenge = await createStoredDomainVerificationChallenge({
    authenticatedOwnerUid: 'owner-a', propertyId: 'property-1', domain: 'example.com',
    now: 1_800_000_000_000, database: database as never,
  });
  await verifyAndConsumeStoredDomainChallenge({
    authenticatedOwnerUid: 'owner-a', propertyId: 'property-1',
    challengeId: challenge.challenge.challengeId,
    observedTxtRecords: [challenge.instructions.recordValue],
    now: 1_800_000_000_001, database: database as never,
  });
  assert.equal((await getVerifiedDomainForProperty({
    authenticatedOwnerUid: 'owner-a', propertyId: 'property-1', database: database as never,
  }))?.domain, 'example.com');
  assert.equal(await getVerifiedDomainForProperty({
    authenticatedOwnerUid: 'owner-b', propertyId: 'property-1', database: database as never,
  }), null);
});
