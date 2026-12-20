import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';

const enabled = process.env.JERRY_TASK_EXECUTION_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';

test('task approval audit binds actor to owner and preserves append-only hash-linked history', {
  skip: !enabled ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');

  const { pool } = await import('./index.ts');
  const client = await pool.connect();
  const suffix = randomUUID();
  const ownerUid = `approval-audit-owner-${suffix}`;
  const otherOwnerUid = `approval-audit-other-${suffix}`;

  const expectRejected = async (query: string, values: unknown[], pattern: RegExp) => {
    await client.query('SAVEPOINT expected_approval_audit_rejection');
    try {
      await assert.rejects(client.query(query, values), pattern);
    } finally {
      await client.query('ROLLBACK TO SAVEPOINT expected_approval_audit_rejection');
      await client.query('RELEASE SAVEPOINT expected_approval_audit_rejection');
    }
  };

  try {
    await client.query('BEGIN');
    const owner = await client.query(
      'INSERT INTO users (uid,email) VALUES ($1,$2) RETURNING id',
      [ownerUid, `${suffix}@approval-audit.invalid`],
    );
    const otherOwner = await client.query(
      'INSERT INTO users (uid,email) VALUES ($1,$2) RETURNING id',
      [otherOwnerUid, `other-${suffix}@approval-audit.invalid`],
    );
    const userId = owner.rows[0].id as number;
    const otherUserId = otherOwner.rows[0].id as number;
    const occurredAt = new Date().toISOString();
    const firstPayload = {
      userId, approvalId: `approval-${suffix}`, subjectId: `task-${suffix}`,
      decision: 'approved', actorUid: ownerUid, commandKey: `key-${suffix}`,
      occurredAt, previousEventHash: null, detailsJson: { kind: 'autonomous_task' },
    };
    const firstHash = createHash('sha256').update(JSON.stringify(firstPayload)).digest('hex');
    await client.query(
      `INSERT INTO task_approval_events
        (user_id,approval_id,subject_id,decision,actor_uid,command_key,occurred_at,
         previous_event_hash,event_hash,details_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`,
      [userId, firstPayload.approvalId, firstPayload.subjectId, firstPayload.decision,
        firstPayload.actorUid, firstPayload.commandKey, occurredAt, null, firstHash,
        JSON.stringify(firstPayload.detailsJson)],
    );

    await expectRejected(
      `INSERT INTO task_approval_events
        (user_id,approval_id,subject_id,decision,actor_uid,command_key,occurred_at,event_hash)
       VALUES ($1,$2,$3,'rejected',$4,$5,now(),$6)`,
      [userId, firstPayload.approvalId, firstPayload.subjectId, ownerUid, `other-key-${suffix}`, 'b'.repeat(64)],
      /unique constraint/i,
    );
    await expectRejected(
      `INSERT INTO task_approval_events
        (user_id,approval_id,subject_id,decision,actor_uid,command_key,occurred_at,event_hash)
       VALUES ($1,$2,$3,'approved',$4,$5,now(),$6)`,
      [userId, `another-approval-${suffix}`, firstPayload.subjectId, ownerUid, firstPayload.commandKey, 'c'.repeat(64)],
      /unique constraint/i,
    );
    await expectRejected(
      `INSERT INTO task_approval_events
        (user_id,approval_id,subject_id,decision,actor_uid,command_key,occurred_at,event_hash)
       VALUES ($1,$2,$3,'approved',$4,$5,now(),$6)`,
      [userId, `forged-actor-${suffix}`, firstPayload.subjectId, otherOwnerUid, `forged-key-${suffix}`, 'd'.repeat(64)],
      /task approval actor must match|foreign key constraint/i,
    );
    await expectRejected(
      'UPDATE task_approval_events SET decision=$1 WHERE user_id=$2 AND approval_id=$3',
      ['rejected', userId, firstPayload.approvalId],
      /append-only/i,
    );
    await expectRejected(
      'DELETE FROM task_approval_events WHERE user_id=$1 AND approval_id=$2',
      [userId, firstPayload.approvalId],
      /append-only/i,
    );
    await expectRejected(
      `INSERT INTO task_approval_events
        (user_id,approval_id,subject_id,decision,actor_uid,command_key,occurred_at,event_hash)
       VALUES ($1,$2,$3,'approved',$4,$5,now(),$6)`,
      [otherUserId, `bad-hash-${suffix}`, `task-${suffix}`, otherOwnerUid, `bad-hash-key-${suffix}`, 'not-a-sha256'],
      /check constraint/i,
    );

    const secondPayload = {
      userId, approvalId: `approval-second-${suffix}`, subjectId: `task-second-${suffix}`,
      decision: 'rejected', actorUid: ownerUid, commandKey: `key-second-${suffix}`,
      occurredAt, previousEventHash: firstHash, detailsJson: { kind: 'autonomous_task' },
    };
    const secondHash = createHash('sha256').update(JSON.stringify(secondPayload)).digest('hex');
    await client.query(
      `INSERT INTO task_approval_events
        (user_id,approval_id,subject_id,decision,actor_uid,command_key,occurred_at,
         previous_event_hash,event_hash,details_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`,
      [userId, secondPayload.approvalId, secondPayload.subjectId, secondPayload.decision,
        secondPayload.actorUid, secondPayload.commandKey, occurredAt, firstHash, secondHash,
        JSON.stringify(secondPayload.detailsJson)],
    );

    const history = await client.query(
      'SELECT approval_id,decision,actor_uid,previous_event_hash,event_hash FROM task_approval_events WHERE user_id=$1 ORDER BY id',
      [userId],
    );
    assert.equal(history.rows.length, 2);
    assert.equal(history.rows[0].event_hash, firstHash);
    assert.equal(history.rows[1].previous_event_hash, firstHash);
    assert.equal(history.rows[1].event_hash, secondHash);

    await client.query('SAVEPOINT approval_audit_rollback');
    await client.query(
      `INSERT INTO task_approval_events
        (user_id,approval_id,subject_id,decision,actor_uid,command_key,occurred_at,event_hash)
       VALUES ($1,$2,$3,'approved',$4,$5,now(),$6)`,
      [userId, `rollback-${suffix}`, `rollback-task-${suffix}`, ownerUid, `rollback-key-${suffix}`, 'e'.repeat(64)],
    );
    await client.query('ROLLBACK TO SAVEPOINT approval_audit_rollback');
    const rolledBack = await client.query(
      'SELECT id FROM task_approval_events WHERE user_id=$1 AND approval_id=$2',
      [userId, `rollback-${suffix}`],
    );
    assert.equal(rolledBack.rowCount, 0);
  } finally {
    try { await client.query('ROLLBACK'); } finally { client.release(); }
  }
});


test('idempotent workspace approval command writes one audit event and rolls back atomically', {
  skip: !enabled ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');

  const { pool } = await import('./index.ts');
  const { runIdempotentWorkspaceCommand } = await import('./users.ts');
  const { INITIAL_JERRY_STATE } = await import('../lib/seedData.ts');
  const client = await pool.connect();
  const suffix = randomUUID();
  const ownerUid = `approval-command-owner-${suffix}`;
  const email = `${suffix}@approval-command.invalid`;
  const firstApprovalId = `approval-first-${suffix}`;
  const secondApprovalId = `approval-second-${suffix}`;
  const firstTaskId = `task-first-${suffix}`;
  const secondTaskId = `task-second-${suffix}`;
  const key = `approval-command-key-${suffix}`;
  const command = `approval-decision:${firstApprovalId}:approved`;

  const firstApproval = {
    id: firstApprovalId, kind: 'autonomous_task' as const, subjectId: firstTaskId,
    title: 'First task', reason: 'Owner authorization', requestedAt: new Date().toISOString(),
    decision: 'pending' as const,
  };
  const secondApproval = {
    id: secondApprovalId, kind: 'autonomous_task' as const, subjectId: secondTaskId,
    title: 'Second task', reason: 'Owner authorization', requestedAt: new Date().toISOString(),
    decision: 'pending' as const,
  };
  const initialState = structuredClone(INITIAL_JERRY_STATE);
  initialState.approvals = [firstApproval, secondApproval];

  try {
    await client.query('BEGIN');
    const owner = await client.query(
      'INSERT INTO users (uid,email) VALUES ($1,$2) RETURNING id',
      [ownerUid, email],
    );
    await client.query(
      'INSERT INTO workspaces (user_id,state_json,updated_at) VALUES ($1,$2::jsonb,now())',
      [owner.rows[0].id, JSON.stringify(initialState)],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  const decideFirst = () => runIdempotentWorkspaceCommand(
    ownerUid, email, key, command,
    async (current) => {
      const decidedAt = new Date().toISOString();
      const approvals = (current.approvals ?? []).map((item) =>
        item.id === firstApprovalId ? { ...item, decision: 'approved' as const, decidedAt } : item
      );
      const state = { ...current, approvals };
      return { state, response: { approval: approvals.find((item) => item.id === firstApprovalId)! } };
    },
    (_state, response) => ({
      approvalId: response.approval.id,
      subjectId: response.approval.subjectId,
      decision: response.approval.decision as 'approved' | 'rejected',
      occurredAt: response.approval.decidedAt!,
      detailsJson: { kind: response.approval.kind },
    }),
  );

  const first = await decideFirst();
  assert.equal(first.replayed, false);
  assert.equal(first.response.approval.decision, 'approved');

  const replay = await runIdempotentWorkspaceCommand(
    ownerUid, email, key, command,
    async () => { throw new Error('Idempotent replay must not run the updater.'); },
    () => { throw new Error('Idempotent replay must not append another audit event.'); },
  );
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.response, first.response);

  await assert.rejects(
    runIdempotentWorkspaceCommand(
      ownerUid, email, key, `approval-decision:${firstApprovalId}:rejected`,
      async (state) => ({ state, response: { ok: true } }),
    ),
    /Idempotency key is already bound to another command/,
  );

  await assert.rejects(
    runIdempotentWorkspaceCommand(
      ownerUid, email, `rollback-key-${suffix}`, `approval-decision:${secondApprovalId}:approved`,
      async (current) => {
        const decidedAt = new Date().toISOString();
        const approvals = (current.approvals ?? []).map((item) =>
          item.id === secondApprovalId ? { ...item, decision: 'approved' as const, decidedAt } : item
        );
        // The event is inserted before the workspace/ledger writes. This invalid
        // ledger row forces a later statement to fail and must roll both back.
        const invalidTransaction = {
          id: `invalid-ledger-${suffix}`, timestamp: decidedAt, type: 'incoming',
          asset: 'BTC', network: 'Bitcoin Mainnet', amount: null, fee: 0,
          counterparty: 'integration-test', status: 'confirmed', note: 'rollback probe',
        };
        return {
          state: { ...current, approvals, transactions: [invalidTransaction] } as unknown as typeof current,
          response: { approval: approvals.find((item) => item.id === secondApprovalId)! },
        };
      },
      (_state, response) => ({
        approvalId: response.approval.id,
        subjectId: response.approval.subjectId,
        decision: response.approval.decision as 'approved' | 'rejected',
        occurredAt: response.approval.decidedAt!,
        detailsJson: { kind: response.approval.kind },
      }),
    ),
    /not-null|amount/i,
  );

  const verify = await pool.connect();
  try {
    const workspace = await verify.query(
      'SELECT state_json FROM workspaces w JOIN users u ON u.id=w.user_id WHERE u.uid=$1',
      [ownerUid],
    );
    const state = workspace.rows[0].state_json;
    assert.equal(state.approvals.find((item: { id: string }) => item.id === firstApprovalId).decision, 'approved');
    assert.equal(state.approvals.find((item: { id: string }) => item.id === secondApprovalId).decision, 'pending');
    const events = await verify.query(
      'SELECT approval_id,decision FROM task_approval_events WHERE actor_uid=$1 ORDER BY id',
      [ownerUid],
    );
    assert.deepEqual(events.rows, [{ approval_id: firstApprovalId, decision: 'approved' }]);
  } finally {
    verify.release();
  }

  const cleanup = await pool.connect();
  try {
    await cleanup.query('BEGIN');
    await cleanup.query('DELETE FROM idempotency_keys WHERE user_id=(SELECT id FROM users WHERE uid=$1)', [ownerUid]);
    await cleanup.query('DELETE FROM workspaces WHERE user_id=(SELECT id FROM users WHERE uid=$1)', [ownerUid]);
    // The owner row and its audit event are intentionally retained: approval
    // evidence is append-only. This test requires a disposable database.
    await cleanup.query('COMMIT');
  } catch (error) {
    await cleanup.query('ROLLBACK');
    throw error;
  } finally {
    cleanup.release();
  }
});
