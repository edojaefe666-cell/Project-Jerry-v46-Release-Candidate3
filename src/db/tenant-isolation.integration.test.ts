import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { INITIAL_JERRY_STATE } from '../lib/seedData.ts';
import type { ApprovalRequest, DailySummaryReport, JerryState, WalletTransaction } from '../lib/types';

const databaseOptIn = process.env.JERRY_TENANT_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';
const databaseConfigured = Boolean(
  process.env.SQL_HOST && process.env.SQL_USER && databaseName && /test|tenant/i.test(databaseName)
);
test('PostgreSQL tenant isolation: workspace, approvals, idempotency, tasks, ledger and summaries', {
  skip: !databaseOptIn
    ? 'Set JERRY_TENANT_TEST_DATABASE=1 to run against an explicitly disposable test database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production', 'Tenant integration tests must never run in production.');
  assert.ok(databaseConfigured, 'Tenant integration was requested, but SQL_HOST, SQL_USER, or a safe SQL_DB_NAME containing test/tenant is missing.');
  const { createPool } = await import('./index.ts');
  const { readSharedExecutionControl, transitionSharedExecutionControl, updateSharedExecutionControl } = await import('./executionControl.ts');
  const { saveMemoryEntryForUser, searchMemoryForUser } = await import('./memoryStore.ts');
  const { createOwnerMemoryRecoveryEnvelopeForUser, getOwnerMemoryRecoveryEnvelopeForUser } = await import('./memoryRecoveryEnvelopeStore.ts');
  const {
    getWorkspaceForUser,
    saveWorkspaceForUser,
    recordLedgerTransactionsForUser,
    runIdempotentWorkspaceCommand,
    startTaskExecution,
    recoverStaleTaskExecutions,
    saveDailySummaryForUser,
    getRecentDailySummariesForUser,
  } = await import('./users.ts');
  const pool = createPool();
  // This suite runs against a disposable shared PostgreSQL test database. Earlier
  // integration suites may have intentionally left the global stop latch engaged.
  // Resume only against the exact STOP epoch observed here, using the same
  // compare-and-transition protocol as the owner-facing resume flow.
  const control = await readSharedExecutionControl(pool);
  if (control.stopped) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await transitionSharedExecutionControl(client, {
        stopped: false,
        actorUid: 'tenant-isolation-integration-test',
        reason: 'Reset disposable tenant integration database to a deterministic test baseline.',
        requireStoppedForResume: true,
        expectedEpoch: control.epoch,
      });
      await client.query('COMMIT');
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
      throw error;
    } finally {
      client.release();
    }
  }
  const suffix = randomUUID();
  const userA = { uid: `tenant-test-A-${suffix}`, email: `tenant-a-${suffix}@example.invalid` };
  const userB = { uid: `tenant-test-B-${suffix}`, email: `tenant-b-${suffix}@example.invalid` };
  const taskId = `shared-looking-task-${suffix}`;
  const auditTaskId = `shared-looking-audit-task-${suffix}`;
  const approvalId = `approval-A-${suffix}`;
  const approvalIdB = `approval-B-${suffix}`;
  const idempotencyKey = `same-key-${suffix}`;

  const task = {
    ...INITIAL_JERRY_STATE.tasks[0],
    id: taskId,
    category: 'research' as const,
    status: 'queued' as const,
    requiresApproval: true,
    financialImpactUsd: 0,
    expectedRevenueUsd: 0,
    projectedRevenueUsd: 0,
    attempts: 0,
  };
  const auditTask = {
    ...task,
    id: auditTaskId,
    title: 'Read-only workspace integrity audit',
    description: 'Read-only owner workspace audit for tenant-isolation integration coverage.',
    category: 'operations' as const,
    status: 'queued' as const,
    requiresApproval: false,
    backgroundEligible: true,
    executionKind: 'workspace_audit' as const,
  };
  const approval: ApprovalRequest = {
    id: approvalId,
    kind: 'autonomous_task',
    subjectId: taskId,
    title: 'Tenant A task approval',
    reason: 'Integration test authorization',
    requestedAt: new Date().toISOString(),
    decision: 'approved',
  };
  const approvalB: ApprovalRequest = {
    ...approval,
    id: approvalIdB,
    title: 'Tenant B task approval',
  };

  const makeState = (ownerName: string, approvals: ApprovalRequest[] = []): JerryState => ({
    ...structuredClone(INITIAL_JERRY_STATE),
    owner: { ...INITIAL_JERRY_STATE.owner, name: ownerName },
    tasks: [{ ...task }, { ...auditTask }],
    approvals,
    transactions: [],
  });

  try {
    const memoryA = {
      id: `memory-A-${suffix}`, category: 'lesson' as const, title: 'Tenant A private discovery',
      content: 'quartz-lighthouse insight must remain private to tenant A', outcome: 'insight' as const,
      tags: ['tenant-a', 'private'], createdAt: new Date().toISOString(),
    };
    const memoryB = {
      ...memoryA, id: `memory-B-${suffix}`, title: 'Tenant B private discovery',
      content: 'cobalt-orchid insight must remain private to tenant B', tags: ['tenant-b', 'private'],
    };
    await Promise.all([
      saveMemoryEntryForUser(userA.uid, userA.email, memoryA),
      saveMemoryEntryForUser(userB.uid, userB.email, memoryB),
    ]);
    const memoryProfileA = {
      id: `memory-profile-A-${suffix}`, category: 'preference' as const,
      title: 'Tenant A owner preference', content: 'Owner profile preference must be searchable.',
      outcome: 'insight' as const, tags: ['owner-profile'], createdAt: new Date().toISOString(),
    };
    const memoryProjectA = {
      id: `memory-project-A-${suffix}`, category: 'goal' as const,
      title: 'Tenant A project goal', content: 'Mission project goal must be searchable.',
      outcome: 'insight' as const, tags: ['mission-project'], createdAt: new Date().toISOString(),
    };
    await Promise.all([
      saveMemoryEntryForUser(userA.uid, userA.email, memoryProfileA),
      saveMemoryEntryForUser(userA.uid, userA.email, memoryProjectA),
    ]);
    const [memoriesA, memoriesB, queryAFromB, ownerProfileA, projectsA, knowledgeAFromB] = await Promise.all([
      searchMemoryForUser(userA.uid, userA.email, { query: 'quartz-lighthouse' }),
      searchMemoryForUser(userB.uid, userB.email, { query: 'cobalt-orchid' }),
      searchMemoryForUser(userB.uid, userB.email, { query: 'quartz-lighthouse' }),
      searchMemoryForUser(userA.uid, userA.email, { area: 'owner_profile' }),
      searchMemoryForUser(userA.uid, userA.email, { area: 'mission_projects' }),
      searchMemoryForUser(userB.uid, userB.email, { area: 'knowledge_experience' }),
    ]);
    assert.ok(memoriesA.some((entry) => entry.id === memoryA.id));
    assert.ok(memoriesB.some((entry) => entry.id === memoryB.id));
    assert.equal(queryAFromB.some((entry) => entry.id === memoryA.id), false,
      'Memory search must not expose another tenant entry even when its unique content is queried.');
    assert.ok(ownerProfileA.some((entry) => entry.id === memoryProfileA.id));
    assert.equal(ownerProfileA.some((entry) => entry.id === memoryA.id), false);
    assert.ok(projectsA.some((entry) => entry.id === memoryProjectA.id));
    assert.equal(projectsA.some((entry) => entry.id === memoryA.id), false);
    assert.equal(knowledgeAFromB.some((entry) => entry.id === memoryA.id), false,
      'Area-filtered memory search must remain tenant-scoped.');

    const recoveryEnvelopeA = {
      version: 1 as const,
      algorithm: 'HKDF-SHA256-AES-256-GCM' as const,
      context: { ownerUid: userA.uid, keyVersion: 1 },
      salt: 'A'.repeat(43), iv: 'B'.repeat(16), ciphertext: 'C'.repeat(64),
    };
    const recoveryEnvelopeB = {
      ...recoveryEnvelopeA,
      context: { ownerUid: userB.uid, keyVersion: 1 },
      ciphertext: 'D'.repeat(64),
    };
    await Promise.all([
      createOwnerMemoryRecoveryEnvelopeForUser(userA.uid, userA.email, recoveryEnvelopeA),
      createOwnerMemoryRecoveryEnvelopeForUser(userB.uid, userB.email, recoveryEnvelopeB),
    ]);
    const [recoveryReadA, recoveryReadB] = await Promise.all([
      getOwnerMemoryRecoveryEnvelopeForUser(userA.uid, userA.email, 1),
      getOwnerMemoryRecoveryEnvelopeForUser(userB.uid, userB.email, 1),
    ]);
    assert.equal(recoveryReadA?.context.ownerUid, userA.uid);
    assert.equal(recoveryReadA?.ciphertext, recoveryEnvelopeA.ciphertext);
    assert.equal(recoveryReadB?.context.ownerUid, userB.uid);
    assert.equal(recoveryReadB?.ciphertext, recoveryEnvelopeB.ciphertext);
    assert.notEqual(recoveryReadA?.ciphertext, recoveryReadB?.ciphertext,
      'Recovery-envelope retrieval must remain isolated by owner, even for the same key version.');
    await assert.rejects(
      createOwnerMemoryRecoveryEnvelopeForUser(userA.uid, userA.email, recoveryEnvelopeB),
      /owner or key-version context is invalid/i,
      'A tenant must not persist a recovery envelope bound to another owner.',
    );

    await saveWorkspaceForUser(userA.uid, userA.email, makeState('Tenant A', [approval]));
    await saveWorkspaceForUser(userB.uid, userB.email, makeState('Tenant B', [approvalB]));
    await updateSharedExecutionControl({
      stopped: false,
      actorUid: userA.uid,
      reason: 'Enable controlled task lifecycle integration assertions.',
    });

    const [stateA, stateB] = await Promise.all([
      getWorkspaceForUser(userA.uid, userA.email),
      getWorkspaceForUser(userB.uid, userB.email),
    ]);
    assert.equal(stateA?.owner.name, 'Tenant A');
    assert.equal(stateB?.owner.name, 'Tenant B');
    assert.equal(stateB?.approvals?.some((item) => item.id === approvalId), false,
      'User B must not see User A approval even when the identifier is known.');

    await assert.rejects(
      startTaskExecution(userB.uid, userB.email, taskId, `unauthorized-${suffix}`, approvalId),
      /currently approved task authorization is required/i,
      'User B must not execute User A task using User A approval ID.'
    );

    const revokedState = makeState('Tenant A', [{ ...approval, decision: 'rejected' }]);
    await saveWorkspaceForUser(userA.uid, userA.email, revokedState);
    await assert.rejects(
      startTaskExecution(userA.uid, userA.email, taskId, `revoked-${suffix}`, approvalId),
      /currently approved task authorization is required/i,
      'Task execution persistence must reject an approval that is no longer approved.'
    );
    await saveWorkspaceForUser(userA.uid, userA.email, makeState('Tenant A', [approval]));

    const [executionA, executionB] = await Promise.all([
      startTaskExecution(userA.uid, userA.email, auditTaskId, `exec-${suffix}`),
      startTaskExecution(userB.uid, userB.email, auditTaskId, `exec-${suffix}`),
    ]);
    assert.notEqual(executionA.executionId, executionB.executionId,
      'Execution identities must be tenant-specific even for matching task/key values.');

    const replayA = await startTaskExecution(userA.uid, userA.email, auditTaskId, `exec-${suffix}`);
    assert.equal(replayA.replayed, true, 'An identical task command must replay its original execution.');
    assert.equal(replayA.executionId, executionA.executionId);

    const changedPayloadState = {
      ...executionA.state,
      tasks: executionA.state.tasks.map((item) => item.id === auditTaskId
        ? { ...item, description: item.description + ' changed after initial admission' }
        : item),
    };
    await saveWorkspaceForUser(userA.uid, userA.email, changedPayloadState);
    await assert.rejects(
      startTaskExecution(userA.uid, userA.email, auditTaskId, `exec-${suffix}`),
      /IDEMPOTENCY_CONFLICT/i,
      'Reusing a task key with a changed immutable payload must be rejected.',
    );
    await saveWorkspaceForUser(userA.uid, userA.email, executionA.state);

    const auditRows = await pool.query(
      'SELECT user_id, execution_id, event_type FROM task_execution_events WHERE execution_id = ANY($1::text[]) ORDER BY execution_id',
      [[executionA.executionId, executionB.executionId]],
    );
    assert.equal(auditRows.rows.length, 2, 'Each owner execution must have exactly one atomic started event.');
    assert.equal(auditRows.rows.filter((row: { execution_id: string }) => row.execution_id === executionA.executionId).length, 1);
    assert.equal(auditRows.rows.filter((row: { execution_id: string }) => row.execution_id === executionB.executionId).length, 1);
    await assert.rejects(
      pool.query('UPDATE task_execution_events SET details_json = \'{}\'::jsonb WHERE execution_id = $1', [executionA.executionId]),
      /append-only/i,
      'Task transition audit rows must reject mutation.',
    );

    const commandA = await runIdempotentWorkspaceCommand(
      userA.uid, userA.email, idempotencyKey, 'tenant-test-command',
      (current) => ({ state: current, response: { owner: 'A', nonce: suffix } }),
    );
    const commandB = await runIdempotentWorkspaceCommand(
      userB.uid, userB.email, idempotencyKey, 'tenant-test-command',
      (current) => ({ state: current, response: { owner: 'B', nonce: suffix } }),
    );
    assert.equal((commandA.response as { owner: string }).owner, 'A');
    assert.equal((commandB.response as { owner: string }).owner, 'B',
      'User B must not replay User A response for the same idempotency key.');

    const txA: WalletTransaction = {
      id: `ledger-A-${suffix}`, timestamp: new Date().toISOString(), type: 'incoming',
      asset: 'BTC', network: 'Bitcoin Mainnet', amount: 0.001, fee: 0,
      counterparty: 'tenant A test', status: 'pending_approval', note: 'isolated test row',
    };
    const txB: WalletTransaction = { ...txA, id: `ledger-B-${suffix}`, counterparty: 'tenant B test' };
    await Promise.all([
      recordLedgerTransactionsForUser(userA.uid, userA.email, [txA]),
      recordLedgerTransactionsForUser(userB.uid, userB.email, [txB]),
    ]);
    const ledgerRows = await pool.query(
      `SELECT u.uid, l.tx_ref FROM ledger_transactions l JOIN users u ON u.id = l.user_id WHERE u.uid = ANY($1::text[])`,
      [[userA.uid, userB.uid]],
    );
    assert.deepEqual(new Set(ledgerRows.rows.map((row: { uid: string; tx_ref: string }) => `${row.uid}:${row.tx_ref}`)),
      new Set([`${userA.uid}:${txA.id}`, `${userB.uid}:${txB.id}`]));

    const summaryFor = (owner: string): DailySummaryReport => ({
      id: `summary-${owner}-${suffix}`, reportDate: '2099-01-01', generatedAt: new Date().toISOString(),
      headline: owner, summaryText: `private ${owner} summary`, notificationTitle: owner,
      notificationRead: false, modelUsed: 'integration-test',
      metrics: { todayProfitUsd: 0, previousDayProfitUsd: 0, activeTasksCount: 0, completedTasksCount: 0, newRevenueInsightsCount: 0, internetAuthorityScore: 0 },
      chartSeries: [], taskBreakdown: [], financialDataStatus: 'unavailable_not_loaded_from_verified_ledger',
    });
    await saveDailySummaryForUser(userA.uid, userA.email, summaryFor('A'));
    await saveDailySummaryForUser(userB.uid, userB.email, summaryFor('B'));
    const [summariesA, summariesB] = await Promise.all([
      getRecentDailySummariesForUser(userA.uid),
      getRecentDailySummariesForUser(userB.uid),
    ]);
    assert.ok(summariesA.some((item) => item.headline === 'A'));
    assert.equal(summariesA.some((item) => item.headline === 'B'), false);
    assert.ok(summariesB.some((item) => item.headline === 'B'));
    assert.equal(summariesB.some((item) => item.headline === 'A'), false);

    await new Promise((resolve) => setTimeout(resolve, 10));
    const recoveryA = await recoverStaleTaskExecutions(userA.uid, userA.email, 0);
    const afterB = await getWorkspaceForUser(userB.uid, userB.email);
    assert.equal(recoveryA.recoveredCount, 0,
      'Legacy recovery must leave durable-queue executions to the queue lease recovery path.');
    const executionStateA = await pool.query(
      `SELECT e.status AS execution_status, q.status AS queue_status
         FROM task_executions e
         JOIN jerry_task_execution_queue q
           ON q.owner_id = e.user_id AND q.execution_id = e.execution_id
        WHERE e.execution_id = $1`,
      [executionA.executionId],
    );
    assert.deepEqual(
      [executionStateA.rows[0]?.execution_status, executionStateA.rows[0]?.queue_status],
      ['running', 'queued'],
      'Legacy recovery must not interrupt a queue-managed execution or desynchronize its queue row.',
    );
    assert.equal(afterB?.tasks.find((item) => item.id === auditTaskId)?.status, 'running',
      'User A recovery must not change User B audit task state.');
  } finally {
    // Restore the global emergency stop before cleaning up disposable test rows.
    let stopRestoreError: unknown;
    try {
      await updateSharedExecutionControl({
        stopped: true,
        actorUid: userA.uid,
        reason: 'Restore fail-closed execution state after integration test.',
      });
    } catch (error) {
      stopRestoreError = error;
    }
    // Delete only the uniquely named test identities and their dependent rows.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('TRUNCATE TABLE task_execution_events');
      await client.query('TRUNCATE TABLE jerry_task_execution_queue_events');
      await client.query('DELETE FROM jerry_task_execution_queue WHERE execution_id IN (SELECT execution_id FROM task_executions WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[])))', [[userA.uid, userB.uid]]);
      await client.query('DELETE FROM task_executions WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[userA.uid, userB.uid]]);
      await client.query('DELETE FROM idempotency_keys WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[userA.uid, userB.uid]]);
      await client.query('DELETE FROM ledger_transactions WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[userA.uid, userB.uid]]);
      await client.query('DELETE FROM memory_recovery_envelopes WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[userA.uid, userB.uid]]);
      await client.query('DELETE FROM daily_summary_reports WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[userA.uid, userB.uid]]);
      await client.query('DELETE FROM workspaces WHERE user_id IN (SELECT id FROM users WHERE uid = ANY($1::text[]))', [[userA.uid, userB.uid]]);
      await client.query('DELETE FROM users WHERE uid = ANY($1::text[])', [[userA.uid, userB.uid]]);
      await client.query('COMMIT');
      // Leave the disposable database in its normal test baseline for later suites.
      await updateSharedExecutionControl({
        stopped: false,
        actorUid: 'tenant-isolation-integration-test',
        reason: 'Restore disposable tenant integration database test baseline.',
      });
    } catch (cleanupError) {
      await client.query('ROLLBACK');
      throw cleanupError;
    } finally {
      client.release();
    }
    if (stopRestoreError) throw stopRestoreError;
  }
});
