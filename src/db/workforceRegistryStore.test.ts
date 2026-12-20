import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listVerifiedOwnerCapabilityKeys,
  listAvailableOwnerWorkforceAgents,
  recordOwnerCapabilityVerification,
  registerOwnerScopedAgent,
  verifyOwnerCapabilityVerification,
  type WorkforceRegistryQueryable,
} from './workforceRegistryStore.ts';

const SECRET = 'stage2-test-capability-verifier-secret-32-bytes-minimum';

function makeDatabase(ownerId = 17) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  let verification: Record<string, unknown> | undefined;
  const queryable: WorkforceRegistryQueryable = {
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes('SELECT id FROM users')) return { rows: [{ id: ownerId }] };
      if (sql.includes('INSERT INTO jerry_agents')) {
        return { rows: [{
          owner_id: values[0], agent_id: values[1], agent_key: values[2],
          display_name: values[3], status: 'paused', execution_mode: 'advisory',
          capability_tags: JSON.parse(String(values[4])),
        }] };
      }
      if (sql.includes('INSERT INTO jerry_agent_capability_verifications')) {
        verification = {
          verification_id: values[0], owner_id: values[1], agent_id: values[2],
          capability_id: values[3], verifier_version: values[4],
          evidence_digest: values[5], signature: values[6], outcome: values[7],
          status: 'current', issued_at: values[8], expires_at: values[9], revoked_at: null,
        };
        return { rows: [verification] };
      }
      if (sql.includes('FROM jerry_agent_capability_verifications v') && sql.includes('JOIN jerry_agents a')) {
        return { rows: verification ? [verification] : [] };
      }
      if (sql.includes('FROM jerry_agent_capability_verifications v')) {
        const requestedId = values[1];
        return { rows: verification && verification.verification_id === requestedId &&
          Number(verification.owner_id) === Number(values[0]) ? [verification] : [] };
      }
      throw new Error('Unexpected SQL in workforce registry test: ' + sql);
    },
  };
  return { queryable, calls, getVerification: () => verification };
}

test('agent registration resolves authenticated owner and always persists paused advisory mode', async () => {
  const db = makeDatabase();
  const result = await registerOwnerScopedAgent(db.queryable, 'firebase-owner-A', {
    agentId: 'agent-1',
    agentKey: 'research-helper',
    displayName: 'Research Helper',
    capabilityTags: ['research_intelligence', 'research_intelligence'],
  });
  assert.equal(result.owner_id, 17);
  assert.equal(result.status, 'paused');
  assert.equal(result.execution_mode, 'advisory');
  assert.deepEqual(result.capability_tags, ['research_intelligence']);
  const insert = db.calls.find(call => call.sql.includes('INSERT INTO jerry_agents'));
  assert.ok(insert);
  assert.match(insert.sql, /'paused', 'advisory'/);
  assert.deepEqual(insert.values.slice(0, 4), [17, 'agent-1', 'research-helper', 'Research Helper']);
});

test('capability evidence is HMAC-signed and only valid owner-scoped evidence is returned', async () => {
  const db = makeDatabase();
  const issuedAt = new Date('2026-12-20T10:00:00.000Z');
  const expiresAt = new Date('2026-12-21T10:00:00.000Z');
  const saved = await recordOwnerCapabilityVerification(db.queryable, 'firebase-owner-A', {
    verificationId: 'verification-1',
    agentId: 'agent-1',
    capabilityId: 'research_intelligence.01',
    verifierVersion: 'v1',
    evidenceDigest: 'a'.repeat(64),
    outcome: 'passed',
    issuedAt,
    expiresAt,
  }, SECRET);
  assert.equal(saved.owner_id, 17);
  assert.match(String(db.getVerification()?.signature), /^[a-f0-9]{64}$/);
  const keys = await listVerifiedOwnerCapabilityKeys(
    db.queryable, 'firebase-owner-A', SECRET, new Date('2026-12-20T12:00:00.000Z'),
  );
  assert.deepEqual([...keys], ['agent-1:research_intelligence.01']);
});

test('exact capability verification checks owner-bound HMAC, expiry, revocation and record identity', async () => {
  const db = makeDatabase();
  await recordOwnerCapabilityVerification(db.queryable, 'firebase-owner-A', {
    verificationId: 'verification-exact',
    agentId: 'agent-1',
    capabilityId: 'research_intelligence.01',
    verifierVersion: 'v1',
    evidenceDigest: 'e'.repeat(64),
    outcome: 'passed',
    issuedAt: new Date('2026-12-20T10:00:00.000Z'),
    expiresAt: new Date('2026-12-21T10:00:00.000Z'),
  }, SECRET);
  const now = new Date('2026-12-20T12:00:00.000Z');
  assert.equal(await verifyOwnerCapabilityVerification(
    db.queryable, 'firebase-owner-A', 'verification-exact', SECRET, now,
  ), true);
  assert.equal(await verifyOwnerCapabilityVerification(
    db.queryable, 'firebase-owner-A', 'missing-verification', SECRET, now,
  ), false);
  const stored = db.getVerification();
  assert.ok(stored);
  stored.signature = '0'.repeat(64);
  assert.equal(await verifyOwnerCapabilityVerification(
    db.queryable, 'firebase-owner-A', 'verification-exact', SECRET, now,
  ), false);
  assert.equal(await verifyOwnerCapabilityVerification(
    db.queryable, 'firebase-owner-A', 'verification-exact', SECRET,
    new Date('2026-12-22T12:00:00.000Z'),
  ), false);
});

test('tampered, expired, untrusted and malformed evidence cannot be recorded or returned', async () => {
  const db = makeDatabase();
  await assert.rejects(
    recordOwnerCapabilityVerification(db.queryable, 'firebase-owner-A', {
      verificationId: 'bad-digest', agentId: 'agent-1', capabilityId: 'cap.01',
      verifierVersion: 'v1', evidenceDigest: 'not-a-digest', outcome: 'passed',
      issuedAt: new Date('2026-12-20T10:00:00.000Z'),
      expiresAt: new Date('2026-12-21T10:00:00.000Z'),
    }, SECRET),
    /SHA-256 hex digest/i,
  );
  await assert.rejects(
    recordOwnerCapabilityVerification(db.queryable, 'firebase-owner-A', {
      verificationId: 'bad-interval', agentId: 'agent-1', capabilityId: 'cap.01',
      verifierVersion: 'v1', evidenceDigest: 'b'.repeat(64), outcome: 'passed',
      issuedAt: new Date('2026-12-21T10:00:00.000Z'),
      expiresAt: new Date('2026-12-20T10:00:00.000Z'),
    }, SECRET),
    /validity interval/i,
  );
  await assert.rejects(
    registerOwnerScopedAgent(db.queryable, 'firebase-owner-A', {
      agentId: ' ', agentKey: 'key', displayName: 'name', capabilityTags: [],
    }),
    /agent ID/i,
  );
  await assert.rejects(
    listVerifiedOwnerCapabilityKeys(db.queryable, 'firebase-owner-A', 'short', new Date()),
    /at least 32 bytes/i,
  );
});

test('capability evidence from another owner cannot be accepted under the current owner signature', async () => {
  const ownerA = makeDatabase(17);
  await recordOwnerCapabilityVerification(ownerA.queryable, 'firebase-owner-A', {
    verificationId: 'verification-owner-A',
    agentId: 'agent-A',
    capabilityId: 'research_intelligence.01',
    verifierVersion: 'v1',
    evidenceDigest: 'c'.repeat(64),
    outcome: 'passed',
    issuedAt: new Date('2026-12-20T10:00:00.000Z'),
    expiresAt: new Date('2026-12-21T10:00:00.000Z'),
  }, SECRET);
  const ownerB = makeDatabase(18);
  const foreignEvidence = { ...ownerA.getVerification()! };
  ownerB.queryable.query = async (sql, values = []) => {
    if (sql.includes('SELECT id FROM users')) return { rows: [{ id: 18 }] };
    if (sql.includes('FROM jerry_agent_capability_verifications v')) return { rows: [foreignEvidence] };
    return { rows: [] };
  };
  const keys = await listVerifiedOwnerCapabilityKeys(
    ownerB.queryable, 'firebase-owner-B', SECRET, new Date('2026-12-20T12:00:00.000Z'),
  );
  assert.deepEqual([...keys], []);
});

test('expired or tampered capability evidence is excluded from verified results', async () => {
  const db = makeDatabase();
  await recordOwnerCapabilityVerification(db.queryable, 'firebase-owner-A', {
    verificationId: 'verification-expiry',
    agentId: 'agent-1',
    capabilityId: 'research_intelligence.01',
    verifierVersion: 'v1',
    evidenceDigest: 'd'.repeat(64),
    outcome: 'passed',
    issuedAt: new Date('2026-12-18T10:00:00.000Z'),
    expiresAt: new Date('2026-12-19T10:00:00.000Z'),
  }, SECRET);
  const expired = await listVerifiedOwnerCapabilityKeys(
    db.queryable, 'firebase-owner-A', SECRET, new Date('2026-12-20T12:00:00.000Z'),
  );
  assert.deepEqual([...expired], []);

  const stored = db.getVerification();
  assert.ok(stored);
  stored.signature = '0'.repeat(64);
  const tampered = await listVerifiedOwnerCapabilityKeys(
    db.queryable, 'firebase-owner-A', SECRET, new Date('2026-12-18T12:00:00.000Z'),
  );
  assert.deepEqual([...tampered], []);
});


test('Brain agent discovery is restricted to the authenticated owner and advisory agents', async () => {
  const db = makeDatabase(17);
  let ownerQueryValues: unknown[] | undefined;
  db.queryable.query = async (sql, values = []) => {
    if (sql.includes('SELECT id FROM users')) return { rows: [{ id: 17 }] };
    if (sql.includes('FROM jerry_agents')) {
      ownerQueryValues = values;
      assert.match(sql, /owner_id = \$1 AND status = 'available' AND execution_mode = 'advisory'/);
      return { rows: [{
        agent_id: 'agent-17', status: 'available',
        capability_tags: ['research_intelligence'],
      }] };
    }
    return { rows: [] };
  };
  const agents = await listAvailableOwnerWorkforceAgents(db.queryable, 'firebase-owner-17');
  assert.deepEqual(ownerQueryValues, [17]);
  assert.deepEqual(agents, [{
    id: 'agent-17', status: 'available',
    capabilityTags: ['research_intelligence'], executionMode: 'advisory',
  }]);
});

test('Brain agent discovery returns no agents for an owner with no available records', async () => {
  const db = makeDatabase(18);
  db.queryable.query = async (sql) => {
    if (sql.includes('SELECT id FROM users')) return { rows: [{ id: 18 }] };
    if (sql.includes('FROM jerry_agents')) return { rows: [] };
    return { rows: [] };
  };
  assert.deepEqual(await listAvailableOwnerWorkforceAgents(db.queryable, 'firebase-owner-18'), []);
});

test('Brain agent discovery fails closed when authenticated owner cannot be resolved', async () => {
  const db = makeDatabase(18);
  db.queryable.query = async (sql) => {
    if (sql.includes('SELECT id FROM users')) return { rows: [] };
    throw new Error('Unexpected query');
  };
  await assert.rejects(
    listAvailableOwnerWorkforceAgents(db.queryable, 'unknown-owner'),
    /does not resolve to exactly one/i,
  );
});
