import { and, eq, desc, lt, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { drizzleForPoolClient } from './drizzlePoolClient.ts';
import type { WalletCommandTransactionContext } from './walletCommandTransaction.ts';
import { enqueueWalletJournalEvent } from './walletJournalOutbox.ts';
import { isEligibleWalletJournalEvent } from '../lib/walletJournalPolicy.ts';
import { dailySummaryReports, idempotencyKeys, ledgerTransactions, taskExecutions, users, workspaces } from './schema.ts';
import type { DailySummaryReport, JerryState, WalletTransaction } from '../lib/types.ts';
import { consumeAutonomousTaskApproval } from '../lib/taskApproval.ts';
import { verifyTaskArtifactPayload, verifyTaskExecutionEvidence, verifyStoredTaskExecutionResult, type TaskExecutionEvidence } from '../lib/taskExecutionEvidence.ts';
import { canCompleteTaskExecution, canRetryInterruptedTask } from '../lib/taskExecutionLifecyclePolicy.ts';
import crypto from 'node:crypto';

export async function getOrCreateUser(uid: string, email: string) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function getWorkspaceForUser(uid: string, email: string): Promise<JerryState | null> {
  try {
    const user = await getOrCreateUser(uid, email);
    const rows = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.userId, user.id))
      .limit(1);

    if (rows.length === 0) return null;
    return rows[0].stateJson as JerryState;
  } catch (error) {
    console.error('Database query failed in getWorkspaceForUser:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function saveWorkspaceForUser(
  uid: string,
  email: string,
  state: JerryState
): Promise<void> {
  try {
    const user = await getOrCreateUser(uid, email);
    await db
      .insert(workspaces)
      .values({
        userId: user.id,
        stateJson: state,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: workspaces.userId,
        set: {
          stateJson: state,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database write failed in saveWorkspaceForUser:', error);
    throw new Error('Database update failed. Please try again later.', { cause: error });
  }
}

export async function recordLedgerTransactionsForUser(
  uid: string,
  email: string,
  txs: WalletTransaction[]
): Promise<void> {
  if (txs.length === 0) return;
  try {
    const user = await getOrCreateUser(uid, email);
    // Upsert every supplied transaction, not only unseen IDs: a pending or
    // previously unverified row may have become confirmed or reorged since
    // the previous sync. The journal outbox event is committed atomically.
    await db.transaction(async (tx) => {
      await tx.insert(ledgerTransactions).values(
        txs.map((tx) => ({
          userId: user.id,
          txRef: tx.id,
          timestamp: tx.timestamp,
          txType: tx.type,
          asset: tx.asset,
          network: tx.network,
          amount: tx.amount,
          usdValue: tx.usdValue ?? null,
          usdValuationAt: tx.usdValuationAt ?? null,
          usdValuationSource: tx.usdValuationSource ?? null,
          fee: tx.fee,
          counterparty: tx.counterparty,
          status: tx.status,
          note: tx.note,
          txHash: tx.txHash ?? null,
          isVerifiedOnChain: Boolean(tx.isVerifiedOnChain),
          confirmationDepth: tx.confirmationDepth ?? null,
          verifiedBlockHeight: tx.verifiedBlockHeight ?? null,
          verifiedBlockHash: tx.verifiedBlockHash ?? null,
        }))
      ).onConflictDoUpdate({
        target: [ledgerTransactions.userId, ledgerTransactions.txRef],
        set: {
          timestamp: sql`excluded.timestamp`,
          txType: sql`excluded.tx_type`,
          asset: sql`excluded.asset`,
          network: sql`excluded.network`,
          amount: sql`excluded.amount`,
          usdValue: sql`excluded.usd_value`,
          usdValuationAt: sql`excluded.usd_valuation_at`,
          usdValuationSource: sql`excluded.usd_valuation_source`,
          fee: sql`excluded.fee`,
          counterparty: sql`excluded.counterparty`,
          status: sql`excluded.status`,
          note: sql`excluded.note`,
          txHash: sql`excluded.tx_hash`,
          isVerifiedOnChain: sql`excluded.is_verified_on_chain`,
          confirmationDepth: sql`excluded.confirmation_depth`,
          verifiedBlockHeight: sql`excluded.verified_block_height`,
          verifiedBlockHash: sql`excluded.verified_block_hash`,
        },
      });
      for (const txRow of txs) {
        if (isEligibleWalletJournalEvent(txRow)) await enqueueWalletJournalEvent(tx, user.id, txRow);
      }
    });
  } catch (error) {
    console.error('Database ledger sync failed:', error);
    throw new Error('Ledger persistence failed. Please try again later.', { cause: error });
  }
}


export async function updateWorkspaceForUserAtomic(
  uid: string,
  email: string,
  updater: (state: JerryState) => JerryState | Promise<JerryState>,
): Promise<JerryState> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${uid}))`);
      const userRows = await tx
        .insert(users)
        .values({ uid, email })
        .onConflictDoUpdate({ target: users.uid, set: { email } })
        .returning();
      const user = userRows[0];
      const rows = await tx
        .select()
        .from(workspaces)
        .where(eq(workspaces.userId, user.id))
        .limit(1);
      const current = rows[0]?.stateJson as JerryState | undefined;
      if (!current) {
        throw new Error('Workspace does not exist; initialize it through the normal workspace bootstrap path.');
      }
      const next = await updater(current);
      await tx
        .insert(workspaces)
        .values({ userId: user.id, stateJson: next, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: workspaces.userId,
          set: { stateJson: next, updatedAt: new Date() },
        });

      for (const txRow of next.transactions ?? []) {
        await tx.insert(ledgerTransactions).values({
          userId: user.id,
          txRef: txRow.id,
          timestamp: txRow.timestamp,
          txType: txRow.type,
          asset: txRow.asset,
          network: txRow.network,
          amount: txRow.amount,
          usdValue: txRow.usdValue ?? null,
          usdValuationAt: txRow.usdValuationAt ?? null,
          usdValuationSource: txRow.usdValuationSource ?? null,
          fee: txRow.fee,
          counterparty: txRow.counterparty,
          status: txRow.status,
          note: txRow.note,
          txHash: txRow.txHash ?? null,
          isVerifiedOnChain: Boolean(txRow.isVerifiedOnChain),
          confirmationDepth: txRow.confirmationDepth ?? null,
          verifiedBlockHeight: txRow.verifiedBlockHeight ?? null,
          verifiedBlockHash: txRow.verifiedBlockHash ?? null,
        }).onConflictDoUpdate({
          target: [ledgerTransactions.userId, ledgerTransactions.txRef],
          set: {
            timestamp: txRow.timestamp,
            txType: txRow.type,
            asset: txRow.asset,
            network: txRow.network,
            amount: txRow.amount,
            usdValue: txRow.usdValue ?? null,
            usdValuationAt: txRow.usdValuationAt ?? null,
            usdValuationSource: txRow.usdValuationSource ?? null,
            fee: txRow.fee,
            counterparty: txRow.counterparty,
            status: txRow.status,
            note: txRow.note,
            txHash: txRow.txHash ?? null,
            isVerifiedOnChain: Boolean(txRow.isVerifiedOnChain),
            confirmationDepth: txRow.confirmationDepth ?? null,
            verifiedBlockHeight: txRow.verifiedBlockHeight ?? null,
            verifiedBlockHash: txRow.verifiedBlockHash ?? null,
          },
        });
      }
      for (const txRow of next.transactions ?? []) {
        if (isEligibleWalletJournalEvent(txRow)) await enqueueWalletJournalEvent(tx, user.id, txRow);
      }
      return next;
    });
  } catch (error) {
    console.error('Atomic workspace update failed:', error);
    throw new Error('Workspace update failed. Please try again later.', { cause: error });
  }
}

export async function saveDailySummaryForUser(
  uid: string,
  email: string,
  report: DailySummaryReport
): Promise<void> {
  try {
    const user = await getOrCreateUser(uid, email);
    await db.insert(dailySummaryReports).values({
      userId: user.id,
      reportDate: report.reportDate,
      headline: report.headline,
      summaryText: report.summaryText,
      dailyProfitUsd: report.metrics.todayProfitUsd,
      activeTasksCount: report.metrics.activeTasksCount,
      insightsCount: report.metrics.newRevenueInsightsCount,
      chartDataJson: report.chartSeries,
    });
  } catch (error) {
    console.error('Database summary write failed:', error);
    throw new Error('Summary persistence failed. Please try again later.', { cause: error });
  }
}

export async function getRecentDailySummariesForUser(uid: string) {
  try {
    return await db
      .select({
        id: dailySummaryReports.id,
        reportDate: dailySummaryReports.reportDate,
        headline: dailySummaryReports.headline,
        summaryText: dailySummaryReports.summaryText,
        dailyProfitUsd: dailySummaryReports.dailyProfitUsd,
        activeTasksCount: dailySummaryReports.activeTasksCount,
        insightsCount: dailySummaryReports.insightsCount,
        chartDataJson: dailySummaryReports.chartDataJson,
        createdAt: dailySummaryReports.createdAt,
      })
      .from(dailySummaryReports)
      .innerJoin(users, eq(dailySummaryReports.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(dailySummaryReports.createdAt))
      .limit(10);
  } catch (error) {
    console.error('Database summary query failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}


/**
 * Read-only replay preflight for routes that must avoid repeating external
 * verification/quota work for an already committed idempotent command.
 * The authoritative replay check still runs inside the mutation transaction.
 */
export async function getIdempotentWorkspaceCommandReplay<T extends object>(
  uid: string,
  key: string,
  command: string,
): Promise<{ replayed: true; response: T } | null> {
  const ownerUid = typeof uid === 'string' ? uid.trim() : '';
  if (!ownerUid || ownerUid.length > 256) throw new Error('A valid authenticated owner UID is required.');
  if (!key || key.length > 200) throw new Error('A valid idempotency key is required.');
  const existing = await db.select({
    responseJson: idempotencyKeys.responseJson,
    command: idempotencyKeys.command,
  })
    .from(idempotencyKeys)
    .innerJoin(users, eq(idempotencyKeys.userId, users.id))
    .where(and(eq(users.uid, ownerUid), eq(idempotencyKeys.key, key)))
    .limit(1);
  if (!existing[0]) return null;
  if (existing[0].command !== command) {
    throw new Error('Idempotency key is already bound to another command.');
  }
  return { replayed: true, response: existing[0].responseJson as T };
}

type WorkspaceCommandExecutor = Pick<typeof db, 'select' | 'insert' | 'execute'>;

async function runIdempotentWorkspaceCommandCore<T extends object>(
  tx: WorkspaceCommandExecutor,
  userId: number,
  key: string,
  command: string,
  updater: (state: JerryState) => { state: JerryState; response: T } | Promise<{ state: JerryState; response: T }>,
): Promise<{ replayed: boolean; response: T }> {
  const existing = await tx.select({ responseJson: idempotencyKeys.responseJson, command: idempotencyKeys.command })
    .from(idempotencyKeys)
    .where(sql`${idempotencyKeys.userId} = ${userId} AND ${idempotencyKeys.key} = ${key}`)
    .limit(1);
  if (existing[0]) {
    if (existing[0].command !== command) throw new Error('Idempotency key is already bound to another command.');
    return { replayed: true, response: existing[0].responseJson as T };
  }

  const rows = await tx.select().from(workspaces).where(eq(workspaces.userId, userId)).limit(1);
  const current = rows[0]?.stateJson as JerryState | undefined;
  if (!current) throw new Error('Workspace does not exist; initialize it through the normal workspace bootstrap path.');
  const { state, response } = await updater(current);

  await tx.insert(workspaces).values({ userId, stateJson: state, updatedAt: new Date() })
    .onConflictDoUpdate({ target: workspaces.userId, set: { stateJson: state, updatedAt: new Date() } });
  for (const txRow of state.transactions ?? []) {
    await tx.insert(ledgerTransactions).values({
      userId, txRef: txRow.id, timestamp: txRow.timestamp, txType: txRow.type,
      asset: txRow.asset, network: txRow.network, amount: txRow.amount,
      usdValue: txRow.usdValue ?? null, usdValuationAt: txRow.usdValuationAt ?? null,
      usdValuationSource: txRow.usdValuationSource ?? null, fee: txRow.fee,
      counterparty: txRow.counterparty, status: txRow.status, note: txRow.note,
      txHash: txRow.txHash ?? null, isVerifiedOnChain: Boolean(txRow.isVerifiedOnChain),
      confirmationDepth: txRow.confirmationDepth ?? null,
      verifiedBlockHeight: txRow.verifiedBlockHeight ?? null,
      verifiedBlockHash: txRow.verifiedBlockHash ?? null,
    }).onConflictDoUpdate({
      target: [ledgerTransactions.userId, ledgerTransactions.txRef],
      set: {
        timestamp: txRow.timestamp, txType: txRow.type, asset: txRow.asset, network: txRow.network,
        amount: txRow.amount, usdValue: txRow.usdValue ?? null, usdValuationAt: txRow.usdValuationAt ?? null,
        usdValuationSource: txRow.usdValuationSource ?? null, fee: txRow.fee, counterparty: txRow.counterparty,
        status: txRow.status, note: txRow.note, txHash: txRow.txHash ?? null,
        isVerifiedOnChain: Boolean(txRow.isVerifiedOnChain), confirmationDepth: txRow.confirmationDepth ?? null,
        verifiedBlockHeight: txRow.verifiedBlockHeight ?? null, verifiedBlockHash: txRow.verifiedBlockHash ?? null,
      },
    });
  }
  for (const txRow of state.transactions ?? []) {
    if (isEligibleWalletJournalEvent(txRow)) await enqueueWalletJournalEvent(tx, userId, txRow);
  }
  await tx.insert(idempotencyKeys).values({ userId, key, command, responseJson: response });
  return { replayed: false, response };
}

/**
 * Caller-transaction variant for wallet mutations.
 *
 * The caller must pass the context from withWalletCommandTransaction and must
 * keep all work on that context's PoolClient. This function deliberately does
 * not begin/commit/release a transaction, acquire STOP or owner locks, or
 * resolve the owner again. The core checks idempotency before invoking updater,
 * so replay does not regenerate command IDs or repeat workspace side effects.
 */
export async function runIdempotentWorkspaceCommandInTransaction<T extends object>(
  context: WalletCommandTransactionContext,
  key: string,
  command: string,
  updater: (state: JerryState) => { state: JerryState; response: T } | Promise<{ state: JerryState; response: T }>,
): Promise<{ replayed: boolean; response: T }> {
  if (!key || key.length > 200) throw new Error('A valid idempotency key is required.');
  if (!Number.isSafeInteger(context.userId) || context.userId < 1) {
    throw new Error('A resolved owner ID from the protected wallet transaction is required.');
  }
  return runIdempotentWorkspaceCommandCore(
    drizzleForPoolClient(context.client),
    context.userId,
    key,
    command,
    updater,
  );
}

/**
 * Backwards-compatible wrapper for existing callers. It retains the existing
 * Drizzle transaction and owner-lock/resolution behavior while delegating all
 * idempotency, workspace, ledger and outbox semantics to the shared core.
 */
export async function runIdempotentWorkspaceCommand<T extends object>(
  uid: string,
  email: string,
  key: string,
  command: string,
  updater: (state: JerryState) => { state: JerryState; response: T } | Promise<{ state: JerryState; response: T }>,
): Promise<{ replayed: boolean; response: T }> {
  if (!key || key.length > 200) throw new Error('A valid idempotency key is required.');
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${uid}))`);
    const userRows = await tx.insert(users).values({ uid, email })
      .onConflictDoUpdate({ target: users.uid, set: { email } }).returning();
    const user = userRows[0];
    return runIdempotentWorkspaceCommandCore(tx, user.id, key, command, updater);
  });
}

export async function startTaskExecution(
  uid: string,
  email: string,
  taskId: string,
  idempotencyKey: string,
  approvalId?: string,
  allowedCategories?: readonly string[],
): Promise<{ replayed: boolean; executionId: string; status: string; result?: unknown; state: JerryState }> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${uid}))`);
    const userRows = await tx.insert(users).values({ uid, email })
      .onConflictDoUpdate({ target: users.uid, set: { email } }).returning();
    const user = userRows[0];
    const existing = await tx.select().from(taskExecutions)
      .where(sql`${taskExecutions.userId} = ${user.id} AND ${taskExecutions.taskId} = ${taskId} AND ${taskExecutions.idempotencyKey} = ${idempotencyKey}`)
      .limit(1);
    const workspaceRows = await tx.select().from(workspaces).where(eq(workspaces.userId, user.id)).limit(1);
    const current = workspaceRows[0]?.stateJson as JerryState | undefined;
    if (!current) throw new Error('Workspace does not exist.');
    if (existing[0]) {
      return { replayed: true, executionId: existing[0].executionId, status: existing[0].status, result: existing[0].resultJson, state: current };
    }
    const task = current.tasks.find((item) => item.id === taskId);
    if (!task) throw new Error('Task not found.');
    if (allowedCategories && !allowedCategories.includes(task.category)) {
      throw new Error('Task category is not supported by the registered execution adapter.');
    }
    if (task.status === 'completed') throw new Error('Task is already completed.');
    if (task.status === 'running') {
      throw new Error('Task execution is already active; wait for completion or interruption recovery.');
    }
    // The research adapter is read-only and idempotent with respect to user
    // accounts and external commitments. An owner may retry an interrupted
    // research task with a NEW idempotency key; every other category remains
    // blocked pending explicit reconciliation.
    if (task.status === 'interrupted' && !canRetryInterruptedTask(task.category, allowedCategories)) {
      throw new Error('Task execution is interrupted; reconcile the prior operation before retrying.');
    }

    // Re-check authorization inside the same per-user transaction/lock that
    // creates the durable execution. This closes the race where an approval
    // could be revoked after the HTTP handler's earlier read but before start.
    const taskRevenue = Math.max(0, Number(task.expectedRevenueUsd ?? task.projectedRevenueUsd ?? 0) || 0);
    const mustHaveApproval = task.requiresApproval || taskRevenue > 0 || task.financialImpactUsd > 0 || task.category === 'financial';
    let approvals = current.approvals ?? [];
    if (mustHaveApproval) {
      const consumedApprovals = consumeAutonomousTaskApproval(approvals, taskId, approvalId);
      if (!consumedApprovals) {
        throw new Error('A currently approved task authorization is required to start execution; it must be fresh and unused.');
      }
      approvals = consumedApprovals;
    }

    const executionId = `exec-${crypto.randomUUID()}`;
    const now = new Date();
    const next: JerryState = {
      ...current,
      approvals,
      tasks: current.tasks.map((item) => item.id === taskId ? {
        ...item,
        status: 'running',
        attempts: item.attempts + 1,
        lastCheckpoint: `Execution ${executionId} started under durable idempotency control.`,
        updatedAt: now.toISOString(),
      } : item),
    };
    await tx.insert(taskExecutions).values({
      userId: user.id,
      executionId,
      taskId,
      idempotencyKey,
      status: 'running',
      checkpoint: `Execution ${executionId} started under durable idempotency control.`,
      startedAt: now,
      updatedAt: now,
    });
    await tx.insert(workspaces).values({ userId: user.id, stateJson: next, updatedAt: now })
      .onConflictDoUpdate({ target: workspaces.userId, set: { stateJson: next, updatedAt: now } });
    return { replayed: false, executionId, status: 'running', state: next };
  });
}

export async function completeTaskExecution(
  uid: string,
  email: string,
  executionId: string,
  result: { deliverableOutput: string; artifactPayload: string; projectedRevenueUsd: number; evidence: TaskExecutionEvidence },
): Promise<JerryState> {
  if (typeof result.deliverableOutput !== 'string' || result.deliverableOutput.trim().length === 0 || result.deliverableOutput.length > 100_000) {
    throw new Error('A bounded non-empty task deliverable is required.');
  }
  if (typeof result.artifactPayload !== 'string' || result.artifactPayload.length === 0 || result.artifactPayload.length > 64_000) {
    throw new Error('A bounded durable research artifact payload is required.');
  }
  if (!verifyTaskArtifactPayload(result.artifactPayload, result.evidence.artifactSha256)) {
    throw new Error('Task completion rejected: persisted artifact bytes do not match the signed artifact digest.');
  }
  if (!Number.isFinite(result.projectedRevenueUsd) || result.projectedRevenueUsd < 0 || result.projectedRevenueUsd > 1_000_000_000) {
    throw new Error('Projected revenue must be a finite non-negative amount.');
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${uid}))`);
    const userRows = await tx.insert(users).values({ uid, email })
      .onConflictDoUpdate({ target: users.uid, set: { email } }).returning();
    const user = userRows[0];
    const executionRows = await tx.select().from(taskExecutions)
      .where(sql`${taskExecutions.userId} = ${user.id} AND ${taskExecutions.executionId} = ${executionId}`).limit(1);
    const execution = executionRows[0];
    if (!execution) throw new Error('Task execution record not found.');
    if (!verifyTaskExecutionEvidence(result.evidence, executionId, uid, execution.taskId, result.deliverableOutput, process.env.JERRY_TASK_EVIDENCE_SECRET, (process.env.JERRY_TASK_ADAPTER_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean))) {
      throw new Error('Task completion rejected: a valid server-signed adapter evidence receipt is required.');
    }
    if (execution.status !== 'running' && execution.status !== 'completed') {
      throw new Error('Task completion rejected: execution is not in a completable state.');
    }
    if (execution.status === 'completed') {
      if (!verifyStoredTaskExecutionResult(
        execution.resultJson, executionId, uid, execution.taskId,
        process.env.JERRY_TASK_EVIDENCE_SECRET,
        (process.env.JERRY_TASK_ADAPTER_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean),
      )) {
        throw new Error('Task replay rejected: stored execution evidence failed integrity verification.');
      }
      const rows = await tx.select().from(workspaces).where(eq(workspaces.userId, user.id)).limit(1);
      return rows[0]?.stateJson as JerryState;
    }
    const rows = await tx.select().from(workspaces).where(eq(workspaces.userId, user.id)).limit(1);
    const current = rows[0]?.stateJson as JerryState | undefined;
    if (!current) throw new Error('Workspace does not exist.');
    const currentTask = current.tasks.find((item) => item.id === execution.taskId);
    if (!canCompleteTaskExecution(currentTask, result.evidence.adapterId, result.projectedRevenueUsd)) {
      throw new Error('Task completion rejected: task state, category, adapter identity, or revenue policy does not match this execution.');
    }
    const now = new Date();
    const next: JerryState = {
      ...current,
      tasks: current.tasks.map((item) => item.id === execution.taskId ? {
        ...item,
        status: 'completed',
        projectedRevenueUsd: Math.max(0, Math.round(result.projectedRevenueUsd * 100) / 100),
        realizedRevenueUsd: undefined,
        deliverableOutput: result.deliverableOutput,
        lastCheckpoint: `Execution ${executionId} completed. Revenue remains projected until independent settlement evidence exists.`,
        updatedAt: now.toISOString(),
      } : item),
    };
    await tx.update(taskExecutions).set({
      status: 'completed',
      checkpoint: `Execution ${executionId} completed.`,
      resultJson: result,
      completedAt: now,
      updatedAt: now,
    }).where(eq(taskExecutions.id, execution.id));
    await tx.insert(workspaces).values({ userId: user.id, stateJson: next, updatedAt: now })
      .onConflictDoUpdate({ target: workspaces.userId, set: { stateJson: next, updatedAt: now } });
    return next;
  });
}

export async function getVerifiedTaskExecutionResult(
  uid: string,
  email: string,
  taskId: string,
): Promise<{ deliverableOutput: string; artifactPayload: string; projectedRevenueUsd: number; executionId: string } | null> {
  if (typeof taskId !== 'string' || taskId.length < 1 || taskId.length > 160) return null;
  const user = await getOrCreateUser(uid, email);
  const rows = await db.select().from(taskExecutions)
    .where(and(eq(taskExecutions.userId, user.id), eq(taskExecutions.taskId, taskId), eq(taskExecutions.status, 'completed')))
    .orderBy(desc(taskExecutions.completedAt))
    .limit(1);
  const execution = rows[0];
  if (!execution) return null;
  const allowedAdapterIds = (process.env.JERRY_TASK_ADAPTER_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean);
  if (!verifyStoredTaskExecutionResult(
    execution.resultJson, execution.executionId, uid, taskId,
    process.env.JERRY_TASK_EVIDENCE_SECRET, allowedAdapterIds,
  )) {
    throw new Error('Stored task evidence failed integrity verification.');
  }
  return {
    executionId: execution.executionId,
    deliverableOutput: execution.resultJson.deliverableOutput,
    artifactPayload: execution.resultJson.artifactPayload,
    projectedRevenueUsd: execution.resultJson.projectedRevenueUsd,
  };
}

export async function interruptTaskExecution(
  uid: string,
  email: string,
  executionId: string,
  reason = 'Execution did not complete; manual reconciliation is required before retry.',
): Promise<{ interrupted: boolean; state: JerryState }> {
  const safeReason = typeof reason === 'string'
    ? reason.replace(/[\\r\\n\\t]+/g, ' ').trim().slice(0, 240)
    : 'Execution did not complete; manual reconciliation is required before retry.';
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${uid}))`);
    const userRows = await tx.insert(users).values({ uid, email })
      .onConflictDoUpdate({ target: users.uid, set: { email } }).returning();
    const user = userRows[0];
    const executionRows = await tx.select().from(taskExecutions)
      .where(sql`${taskExecutions.userId} = ${user.id} AND ${taskExecutions.executionId} = ${executionId}`).limit(1);
    const execution = executionRows[0];
    const workspaceRows = await tx.select().from(workspaces).where(eq(workspaces.userId, user.id)).limit(1);
    const current = workspaceRows[0]?.stateJson as JerryState | undefined;
    if (!current) throw new Error('Workspace does not exist.');
    if (!execution || execution.status !== 'running') return { interrupted: false, state: current };
    const now = new Date();
    const checkpoint = `Execution ${executionId} interrupted: ${safeReason || 'manual reconciliation required'}`;
    const next: JerryState = {
      ...current,
      tasks: current.tasks.map((task) => task.id === execution.taskId && task.status === 'running' ? {
        ...task,
        status: 'interrupted',
        lastCheckpoint: checkpoint,
        updatedAt: now.toISOString(),
      } : task),
    };
    await tx.update(taskExecutions).set({
      status: 'interrupted',
      checkpoint,
      updatedAt: now,
    }).where(eq(taskExecutions.id, execution.id));
    await tx.insert(workspaces).values({ userId: user.id, stateJson: next, updatedAt: now })
      .onConflictDoUpdate({ target: workspaces.userId, set: { stateJson: next, updatedAt: now } });
    return { interrupted: true, state: next };
  });
}

export async function recoverAllStaleTaskExecutions(
  ownerUid: string,
  staleAfterMs = 10 * 60 * 1000,
  ownerLimit = 20,
): Promise<{ recoveredCount: number; ownersChecked: number }> {
  if (typeof ownerUid !== 'string' || ownerUid.trim().length === 0) {
    throw new Error('A configured owner UID is required for stale task recovery.');
  }
  if (!Number.isSafeInteger(ownerLimit) || ownerLimit < 1 || ownerLimit > 100) throw new Error('Recovery owner batch limit is invalid.');
  const configuredOwnerUid = ownerUid.trim();
  const cutoff = new Date(Date.now() - staleAfterMs);
  const owners = await db.select({ uid: users.uid, email: users.email })
    .from(users)
    .innerJoin(taskExecutions, eq(taskExecutions.userId, users.id))
    .where(and(eq(users.uid, configuredOwnerUid), eq(taskExecutions.status, 'running'), lt(taskExecutions.updatedAt, cutoff)))
    .groupBy(users.uid, users.email)
    .limit(ownerLimit);
  let recoveredCount = 0;
  for (const owner of owners) {
    const result = await recoverStaleTaskExecutions(owner.uid, owner.email, staleAfterMs);
    recoveredCount += result.recoveredCount;
  }
  return { recoveredCount, ownersChecked: owners.length };
}

export async function recoverStaleTaskExecutions(
  uid: string,
  email: string,
  staleAfterMs = 10 * 60 * 1000,
): Promise<{ recoveredCount: number; state: JerryState }> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${uid}))`);
    const userRows = await tx.insert(users).values({ uid, email })
      .onConflictDoUpdate({ target: users.uid, set: { email } }).returning();
    const user = userRows[0];
    const workspaceRows = await tx.select().from(workspaces).where(eq(workspaces.userId, user.id)).limit(1);
    const current = workspaceRows[0]?.stateJson as JerryState | undefined;
    if (!current) throw new Error('Workspace does not exist.');
    const cutoff = new Date(Date.now() - staleAfterMs);
    const stale = await tx.select().from(taskExecutions).where(sql`${taskExecutions.userId} = ${user.id} AND ${taskExecutions.status} = 'running' AND ${taskExecutions.updatedAt} < ${cutoff}`);
    if (stale.length === 0) return { recoveredCount: 0, state: current };
    const staleIds = new Set(stale.map((item) => item.taskId));
    const now = new Date();
    const next: JerryState = {
      ...current,
      tasks: current.tasks.map((task) => staleIds.has(task.id) && task.status === 'running' ? {
        ...task,
        status: 'interrupted',
        lastCheckpoint: `Execution interrupted after durable heartbeat timeout; external side effect must be reconciled before retry.`,
        updatedAt: now.toISOString(),
      } : task),
    };
    for (const execution of stale) {
      await tx.update(taskExecutions).set({
        status: 'interrupted',
        checkpoint: 'Execution heartbeat expired; reconcile external operation before retry.',
        updatedAt: now,
      }).where(eq(taskExecutions.id, execution.id));
    }
    await tx.insert(workspaces).values({ userId: user.id, stateJson: next, updatedAt: now })
      .onConflictDoUpdate({ target: workspaces.userId, set: { stateJson: next, updatedAt: now } });
    return { recoveredCount: stale.length, state: next };
  });
}
