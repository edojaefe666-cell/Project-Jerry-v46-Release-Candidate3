import { eq, desc, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { enqueueWalletJournalEvent } from './walletJournalOutbox.ts';
import { isEligibleWalletJournalEvent } from '../lib/walletJournalPolicy.ts';
import { dailySummaryReports, idempotencyKeys, ledgerTransactions, taskExecutions, taskExecutionEvents, taskApprovalEvents, users, workspaces } from './schema.ts';
import type { DailySummaryReport, JerryState, WalletTransaction } from '../lib/types.ts';
import { consumeAutonomousTaskApproval } from '../lib/taskApproval.ts';
import crypto from 'node:crypto';
import { withSharedExecutionLease } from './executionControl.ts';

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


export async function runIdempotentWorkspaceCommand<T extends object>(
  uid: string,
  email: string,
  key: string,
  command: string,
  updater: (state: JerryState) => { state: JerryState; response: T } | Promise<{ state: JerryState; response: T }>,
  auditEventFactory?: (state: JerryState, response: T) => {
    approvalId: string;
    subjectId: string;
    decision: 'approved' | 'rejected';
    occurredAt: string;
    detailsJson?: Record<string, unknown>;
  } | null,
): Promise<{ replayed: boolean; response: T }> {
  if (!key || key.length > 200) throw new Error('A valid idempotency key is required.');
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${uid}))`);
    const userRows = await tx.insert(users).values({ uid, email })
      .onConflictDoUpdate({ target: users.uid, set: { email } }).returning();
    const user = userRows[0];
    const existing = await tx.select({ responseJson: idempotencyKeys.responseJson, command: idempotencyKeys.command })
      .from(idempotencyKeys)
      .where(sql`${idempotencyKeys.userId} = ${user.id} AND ${idempotencyKeys.key} = ${key}`)
      .limit(1);
    if (existing[0]) {
      if (existing[0].command !== command) throw new Error('Idempotency key is already bound to another command.');
      return { replayed: true, response: existing[0].responseJson as T };
    }

    const rows = await tx.select().from(workspaces).where(eq(workspaces.userId, user.id)).limit(1);
    const current = rows[0]?.stateJson as JerryState | undefined;
    if (!current) throw new Error('Workspace does not exist; initialize it through the normal workspace bootstrap path.');
    const { state, response } = await updater(current);

    const auditEvent = auditEventFactory?.(state, response) ?? null;
    if (auditEvent) {
      if (!auditEvent.approvalId.trim() || !auditEvent.subjectId.trim() ||
          !Number.isFinite(Date.parse(auditEvent.occurredAt))) {
        throw new Error('Task approval audit event is invalid.');
      }
      const previousRows = await tx.select({ eventHash: taskApprovalEvents.eventHash })
        .from(taskApprovalEvents)
        .where(eq(taskApprovalEvents.userId, user.id))
        .orderBy(desc(taskApprovalEvents.id))
        .limit(1);
      const previousEventHash = previousRows[0]?.eventHash ?? null;
      const occurredAt = new Date(auditEvent.occurredAt);
      const eventPayload = {
        userId: user.id,
        approvalId: auditEvent.approvalId,
        subjectId: auditEvent.subjectId,
        decision: auditEvent.decision,
        actorUid: uid,
        commandKey: key,
        occurredAt: occurredAt.toISOString(),
        previousEventHash,
        detailsJson: auditEvent.detailsJson ?? {},
      };
      const eventHash = crypto.createHash('sha256').update(JSON.stringify(eventPayload)).digest('hex');
      await tx.execute(sql`INSERT INTO task_approval_events
        (user_id, approval_id, subject_id, decision, actor_uid, command_key,
         occurred_at, previous_event_hash, event_hash, details_json)
        VALUES (
          ${eventPayload.userId}, ${eventPayload.approvalId}, ${eventPayload.subjectId},
          ${eventPayload.decision}, ${eventPayload.actorUid}, ${eventPayload.commandKey},
          ${occurredAt}, ${previousEventHash}, ${eventHash},
          ${JSON.stringify(eventPayload.detailsJson)}::jsonb
        )`);
    }

    await tx.insert(workspaces).values({ userId: user.id, stateJson: state, updatedAt: new Date() })
      .onConflictDoUpdate({ target: workspaces.userId, set: { stateJson: state, updatedAt: new Date() } });
    for (const txRow of state.transactions ?? []) {
      await tx.insert(ledgerTransactions).values({
        userId: user.id, txRef: txRow.id, timestamp: txRow.timestamp, txType: txRow.type,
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
      if (isEligibleWalletJournalEvent(txRow)) {
        await enqueueWalletJournalEvent(tx, user.id, txRow);
      }
    }
    await tx.insert(idempotencyKeys).values({ userId: user.id, key, command, responseJson: response });
    return { replayed: false, response };
  });
}


export async function startTaskExecution(
  uid: string,
  email: string,
  taskId: string,
  idempotencyKey: string,
  approvalId?: string,
): Promise<{ replayed: boolean; executionId: string; status: string; result?: unknown; state: JerryState }> {
  const ownerUid = uid.trim();
  const normalizedTaskId = taskId.trim();
  const normalizedKey = idempotencyKey.trim();
  if (!ownerUid || !normalizedTaskId || !normalizedKey || normalizedKey.length > 200) {
    throw new Error('A valid owner, task ID and bounded idempotency key are required.');
  }

  // The shared database lease makes emergency STOP and task admission mutually exclusive.
  return withSharedExecutionLease(async (lease) => db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${ownerUid}))`);
    const userRows = await tx.insert(users).values({ uid: ownerUid, email })
      .onConflictDoUpdate({ target: users.uid, set: { email } }).returning();
    const user = userRows[0];
    const workspaceRows = await tx.select().from(workspaces).where(eq(workspaces.userId, user.id)).limit(1);
    const current = workspaceRows[0]?.stateJson as JerryState | undefined;
    if (!current) throw new Error('Workspace does not exist.');
    const task = current.tasks.find((item) => item.id === normalizedTaskId);
    if (!task) throw new Error('Task not found.');
    if (task.executionKind !== 'workspace_audit' || task.category !== 'operations' ||
        task.backgroundEligible !== true || task.requiresApproval ||
        Number(task.financialImpactUsd ?? 0) !== 0 ||
        Number(task.expectedRevenueUsd ?? task.projectedRevenueUsd ?? 0) !== 0) {
      throw new Error('AUTONOMOUS_EXECUTOR_UNAVAILABLE: only explicitly typed, zero-spend, read-only workspace_audit tasks may enter the current worker.');
    }

    // Hash only immutable task-command fields; lifecycle status and checkpoints change during execution.
    const requestHash = crypto.createHash('sha256').update(JSON.stringify({
      taskId: normalizedTaskId,
      approvalId: approvalId ?? null,
      task: {
        goalId: task.goalId,
        title: task.title,
        description: task.description,
        category: task.category,
        requiresApproval: task.requiresApproval,
        approvalReason: task.approvalReason ?? null,
        financialImpactUsd: task.financialImpactUsd,
        expectedRevenueUsd: task.expectedRevenueUsd ?? null,
        backgroundEligible: task.backgroundEligible,
        executionKind: task.executionKind,
      },
    })).digest('hex');

    const existing = await tx.select().from(taskExecutions)
      .where(sql`${taskExecutions.userId} = ${user.id} AND ${taskExecutions.taskId} = ${normalizedTaskId} AND ${taskExecutions.idempotencyKey} = ${normalizedKey}`)
      .limit(1);
    if (existing[0]) {
      if (!existing[0].requestHash || existing[0].requestHash !== requestHash) {
        throw new Error('IDEMPOTENCY_CONFLICT: this task key was already used with a different or legacy-unverifiable command payload.');
      }
      return { replayed: true, executionId: existing[0].executionId, status: existing[0].status, result: existing[0].resultJson, state: current };
    }
    if (task.status === 'completed') throw new Error('Task is already completed.');
    if (task.status === 'running' || task.status === 'interrupted') {
      throw new Error('Task execution is already active or interrupted; reconcile the prior external operation before retrying.');
    }

    // Re-check authorization inside the same per-user transaction/lock that
    // creates the durable execution. This closes the race where an approval
    // could be revoked after the HTTP handler's earlier read but before start.
    const taskRevenue = Math.max(0, Number(task.expectedRevenueUsd ?? task.projectedRevenueUsd ?? 0) || 0);
    const mustHaveApproval = task.requiresApproval || taskRevenue > 0 || task.financialImpactUsd > 0 || task.category === 'financial';
    let approvals = current.approvals ?? [];
    if (mustHaveApproval) {
      const consumedApprovals = consumeAutonomousTaskApproval(approvals, normalizedTaskId, approvalId);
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
      tasks: current.tasks.map((item) => item.id === normalizedTaskId ? {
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
      idempotencyKey: normalizedKey,
      requestHash,
      status: 'running',
      checkpoint: `Execution ${executionId} started under durable idempotency control.`,
      startedAt: now,
      updatedAt: now,
    });
    await tx.insert(taskExecutionEvents).values({
      userId: user.id,
      executionId,
      taskId: normalizedTaskId,
      actorUid: ownerUid,
      eventType: 'started',
      fromStatus: null,
      toStatus: 'running',
      detailsJson: { requestHash, executionEpoch: lease.epoch, approvalRequired: mustHaveApproval },
      createdAt: now,
    });
    const queueId = crypto.randomUUID();
    await tx.execute(sql`INSERT INTO jerry_task_execution_queue
      (queue_id,owner_id,execution_id,task_id,execution_kind,idempotency_key,request_hash,
       status,priority,attempt_count,max_attempts,available_at,stop_epoch,created_at,updated_at)
      VALUES (${queueId},${user.id},${executionId},${normalizedTaskId},${task.executionKind},
       ${normalizedKey},${requestHash},'queued',0,0,3,${now},${lease.epoch},${now},${now})`);
    await tx.execute(sql`INSERT INTO jerry_task_execution_queue_events
      (owner_id,queue_id,execution_id,actor_id,event_type,details_json,created_at)
      VALUES (${user.id},${queueId},${executionId},${ownerUid},'enqueued',
        ${JSON.stringify({ executionKind: task.executionKind, stopEpoch: lease.epoch, maxAttempts: 3 })}::jsonb,${now})`);
    await tx.insert(workspaces).values({ userId: user.id, stateJson: next, updatedAt: now })
      .onConflictDoUpdate({ target: workspaces.userId, set: { stateJson: next, updatedAt: now } });
    return { replayed: false, executionId, status: 'running', state: next };
  }));
}

export async function completeTaskExecution(
  uid: string,
  email: string,
  executionId: string,
  result: { deliverableOutput: string; projectedRevenueUsd: number },
): Promise<JerryState> {
  if (!executionId.trim() || typeof result.deliverableOutput !== 'string' ||
      result.deliverableOutput.length > 100_000 ||
      !Number.isFinite(result.projectedRevenueUsd) || result.projectedRevenueUsd < 0) {
    throw new Error('Task completion result is invalid or exceeds its allowed bounds.');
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
    if (execution.status === 'completed') {
      const rows = await tx.select().from(workspaces).where(eq(workspaces.userId, user.id)).limit(1);
      return rows[0]?.stateJson as JerryState;
    }
    if (execution.status !== 'running') {
      throw new Error('Only a currently running task execution can be completed; interrupted or terminal work requires reconciliation.');
    }
    const rows = await tx.select().from(workspaces).where(eq(workspaces.userId, user.id)).limit(1);
    const current = rows[0]?.stateJson as JerryState | undefined;
    if (!current) throw new Error('Workspace does not exist.');
    if (!current.tasks.some((item) => item.id === execution.taskId)) {
      throw new Error('Task execution references a task that no longer exists in the owner workspace.');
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
    await tx.insert(taskExecutionEvents).values({
      userId: user.id,
      executionId,
      taskId: execution.taskId,
      actorUid: uid,
      eventType: 'completed',
      fromStatus: 'running',
      toStatus: 'completed',
      detailsJson: { projectedRevenueUsd: Math.round(result.projectedRevenueUsd * 100) / 100 },
      createdAt: now,
    });
    await tx.insert(workspaces).values({ userId: user.id, stateJson: next, updatedAt: now })
      .onConflictDoUpdate({ target: workspaces.userId, set: { stateJson: next, updatedAt: now } });
    return next;
  });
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
      await tx.insert(taskExecutionEvents).values({
        userId: user.id,
        executionId: execution.executionId,
        taskId: execution.taskId,
        actorUid: uid,
        eventType: 'interrupted',
        fromStatus: 'running',
        toStatus: 'interrupted',
        detailsJson: { reason: 'heartbeat_expired', externalOperationRequiresReconciliation: true },
        createdAt: now,
      });
    }
    await tx.insert(workspaces).values({ userId: user.id, stateJson: next, updatedAt: now })
      .onConflictDoUpdate({ target: workspaces.userId, set: { stateJson: next, updatedAt: now } });
    return { recoveredCount: stale.length, state: next };
  });
}
