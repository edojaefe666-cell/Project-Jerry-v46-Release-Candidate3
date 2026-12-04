import type { AutonomousTask, BusinessVenture, Goal, OpportunityProjectProposal } from './types';
import type { OwnerLedgerSummary } from './businessFinancialLedgerSummary';

export interface GoalRevenuePortfolioItem {
  goalId: string;
  title: string;
  status: Goal['status'];
  linkedProposalStatus: OpportunityProjectProposal['status'] | 'not_linked';
  linkedVentureCount: number;
  taskCounts: {
    total: number;
    queued: number;
    running: number;
    awaitingApproval: number;
    interrupted: number;
    completed: number;
    rejected: number;
  };
  planningProgress: {
    milestones: number;
    actionSteps: number;
    stepsMarkedComplete: number;
  };
  projectedMonthlyProfitUsd: number | null;
  verifiedGoalRevenueUsd: number | null;
  verifiedGoalGrossRevenueUsd: number | null;
  verifiedGoalReversedUsd: number | null;
  verifiedVentureRevenueUsd: number | null;
  verifiedVentureGrossRevenueUsd: number | null;
  verifiedVentureReversedUsd: number | null;
  revenueAttribution: 'verified_financial_evidence_attributed' | 'not_available_in_owner_ledger';
}

export interface GoalRevenuePortfolio {
  asOf: string;
  goals: GoalRevenuePortfolioItem[];
  ownerLedger: {
    reconciled: boolean;
    eventCount: number;
    verifiedSettledReceiptsUsd: number;
    operatingProfitUsd: number;
    availableSurplusUsd: number;
    pendingEventCount: number;
  };
  forecastDisclaimer: string;
  attributionDisclaimer: string;
}

const finiteUsd = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER;

function countPlanningSteps(goal: Goal): GoalRevenuePortfolioItem['planningProgress'] {
  let milestones = 0;
  let actionSteps = 0;
  let stepsMarkedComplete = 0;
  for (const phase of goal.phases ?? []) {
    for (const milestone of phase.milestones ?? []) {
      milestones += 1;
      for (const task of milestone.tasks ?? []) {
        for (const subtask of task.subtasks ?? []) {
          for (const step of subtask.actionSteps ?? []) {
            actionSteps += 1;
            if (step.execution?.completed === true) stepsMarkedComplete += 1;
          }
        }
      }
    }
  }
  return { milestones, actionSteps, stepsMarkedComplete };
}

/**
 * Read-only portfolio projection. Only the reconciled owner ledger supplies
 * realized financial totals; venture projections remain estimates and are
 * never added to receipts, profit, or available surplus.
 */
export function summarizeGoalRevenuePortfolio(input: {
  goals: Goal[];
  tasks: AutonomousTask[];
  ventures: BusinessVenture[];
  proposals: OpportunityProjectProposal[];
  ownerLedger: OwnerLedgerSummary;
  providerAttributions?: Array<{
    financialEventId: string;
    provider: string;
    goalId: string | null;
    ventureId: string | null;
    usdRevenue: number;
    grossUsdRevenue?: number;
    reversedUsdRevenue?: number;
  }>;
  attributedSettlements?: Array<{
    transactionId: string;
    goalId: string | null;
    ventureId: string | null;
    usdRevenue: number;
    journalEntryId: string;
  }>;
}): GoalRevenuePortfolio {
  const { goals, tasks, ventures, proposals, ownerLedger, attributedSettlements, providerAttributions } = input;
  const totals = ownerLedger?.totals;
  const ledgerAmounts = totals ? [
    totals.verifiedSettledReceiptsUsd, totals.refundsAndChargebacksUsd,
    totals.providerAndBankFeesUsd, totals.operatingExpensesUsd,
    totals.taxObligationsUsd, totals.protectedReservesUsd,
    totals.existingCommitmentsUsd, ownerLedger.operatingProfitUsd,
    ownerLedger.availableSurplusUsd,
  ] : [];
  if (![goals, tasks, ventures, proposals].every(Array.isArray) ||
      !ownerLedger || !totals || typeof totals.reconciled !== 'boolean' ||
      !Number.isSafeInteger(ownerLedger.eventCount) || ownerLedger.eventCount < 0 ||
      !Number.isSafeInteger(totals.pendingEventCount) || totals.pendingEventCount < 0 ||
      !Number.isFinite(Date.parse(ownerLedger.asOf)) ||
      ledgerAmounts.some(value => !finiteUsd(value)) ||
      (attributedSettlements !== undefined && !Array.isArray(attributedSettlements)) ||
      (providerAttributions !== undefined && !Array.isArray(providerAttributions))) {
    throw new Error('Goal revenue portfolio snapshot is invalid.');
  }

  const goalIds = new Set<string>();
  const taskIds = new Set<string>();
  const validTaskStatuses = new Set<AutonomousTask['status']>([
    'queued', 'running', 'awaiting_approval', 'interrupted', 'completed', 'rejected',
  ]);
  for (const task of tasks) {
    if (!task || typeof task.id !== 'string' || !task.id.trim() || taskIds.has(task.id) ||
        !validTaskStatuses.has(task.status)) {
      throw new Error('Goal portfolio contains a missing, duplicate or invalid task record.');
    }
    taskIds.add(task.id);
  }
  const ventureIds = new Set<string>();
  for (const venture of ventures) {
    if (!venture || typeof venture.id !== 'string' || !venture.id.trim() || ventureIds.has(venture.id)) {
      throw new Error('Venture portfolio contains a missing or duplicate venture ID.');
    }
    ventureIds.add(venture.id);
  }
  const attributedByGoal = new Map<string, number>();
  const attributedByVenture = new Map<string, number>();
  const grossByGoal = new Map<string, number>();
  const reversedByGoal = new Map<string, number>();
  const grossByVenture = new Map<string, number>();
  const reversedByVenture = new Map<string, number>();
  const attributedTransactionIds = new Set<string>();
  const attributedJournalEntryIds = new Set<string>();
  const attributedProviderEventIds = new Set<string>();
  if (attributedSettlements !== undefined) {
    for (const settlement of attributedSettlements) {
      if (!settlement || typeof settlement.transactionId !== 'string' || !settlement.transactionId.trim() ||
          attributedTransactionIds.has(settlement.transactionId) ||
          typeof settlement.journalEntryId !== 'string' || !settlement.journalEntryId.trim() ||
          attributedJournalEntryIds.has(settlement.journalEntryId) ||
          !finiteUsd(settlement.usdRevenue) || settlement.usdRevenue <= 0 ||
          !Number.isSafeInteger(Math.round(settlement.usdRevenue * 100)) ||
          (!settlement.goalId && !settlement.ventureId) ||
          (settlement.goalId && !goals.some(goal => goal.id === settlement.goalId)) ||
          (settlement.ventureId && !ventures.some(venture => venture.id === settlement.ventureId))) {
        throw new Error('Attributed revenue contains invalid or duplicate journal evidence.');
      }
      if (settlement.goalId && settlement.ventureId) {
        const linkedVenture = ventures.find(venture => venture.id === settlement.ventureId);
        if (linkedVenture?.linkedGoalId !== settlement.goalId) {
          throw new Error('Attributed revenue links a venture to a different goal or an unlinked venture.');
        }
      }
      attributedTransactionIds.add(settlement.transactionId);
      attributedJournalEntryIds.add(settlement.journalEntryId);
      const cents = Math.round(settlement.usdRevenue * 100);
      if (settlement.goalId) {
        const nextGross = (grossByGoal.get(settlement.goalId) ?? 0) + cents;
        if (!Number.isSafeInteger(nextGross)) throw new Error('Goal gross revenue total exceeds safe accounting precision.');
        grossByGoal.set(settlement.goalId, nextGross);
      }
      if (settlement.ventureId) {
        const nextGross = (grossByVenture.get(settlement.ventureId) ?? 0) + cents;
        if (!Number.isSafeInteger(nextGross)) throw new Error('Venture gross revenue total exceeds safe accounting precision.');
        grossByVenture.set(settlement.ventureId, nextGross);
      }
      if (settlement.goalId) {
        const next = (attributedByGoal.get(settlement.goalId) ?? 0) + cents;
        if (!Number.isSafeInteger(next)) throw new Error('Goal revenue total exceeds safe accounting precision.');
        attributedByGoal.set(settlement.goalId, next);
      }
      if (settlement.ventureId) {
        const next = (attributedByVenture.get(settlement.ventureId) ?? 0) + cents;
        if (!Number.isSafeInteger(next)) throw new Error('Venture revenue total exceeds safe accounting precision.');
        attributedByVenture.set(settlement.ventureId, next);
      }
    }
  }
  if (providerAttributions !== undefined) {
    for (const event of providerAttributions) {
      if (!event || typeof event.financialEventId !== 'string' || !event.financialEventId.trim() ||
          attributedProviderEventIds.has(event.financialEventId) ||
          !['paystack','flutterwave','stripe','paypal'].includes(event.provider) ||
          !finiteUsd(event.usdRevenue) || event.usdRevenue < 0 ||
          !Number.isSafeInteger(Math.round(event.usdRevenue * 100)) ||
          ((event.grossUsdRevenue === undefined) !== (event.reversedUsdRevenue === undefined)) ||
          (event.grossUsdRevenue !== undefined && (!finiteUsd(event.grossUsdRevenue) || event.grossUsdRevenue <= 0 || event.grossUsdRevenue < event.usdRevenue || !Number.isSafeInteger(Math.round(event.grossUsdRevenue * 100)))) ||
          (event.reversedUsdRevenue !== undefined && (!finiteUsd(event.reversedUsdRevenue) || event.reversedUsdRevenue < 0 || !Number.isSafeInteger(Math.round(event.reversedUsdRevenue * 100)))) ||
          (event.grossUsdRevenue !== undefined && event.reversedUsdRevenue !== undefined && Math.round((event.grossUsdRevenue - event.reversedUsdRevenue) * 100) !== Math.round(event.usdRevenue * 100)) ||
          (!event.goalId && !event.ventureId) ||
          (event.goalId && !goals.some(goal => goal.id === event.goalId)) ||
          (event.ventureId && !ventures.some(venture => venture.id === event.ventureId))) {
        throw new Error('Provider-attributed revenue contains invalid, duplicate or foreign evidence.');
      }
      if (event.goalId && event.ventureId) {
        const linkedVenture = ventures.find(venture => venture.id === event.ventureId);
        if (linkedVenture?.linkedGoalId !== event.goalId) {
          throw new Error('Provider-attributed revenue links a venture to a different goal.');
        }
      }
      attributedProviderEventIds.add(event.financialEventId);
      const cents = Math.round(event.usdRevenue * 100);
      const grossCents = Math.round((event.grossUsdRevenue ?? event.usdRevenue) * 100);
      const reversedCents = Math.round((event.reversedUsdRevenue ?? 0) * 100);
      if (event.goalId) {
        const nextGross = (grossByGoal.get(event.goalId) ?? 0) + grossCents;
        const nextReversed = (reversedByGoal.get(event.goalId) ?? 0) + reversedCents;
        if (!Number.isSafeInteger(nextGross) || !Number.isSafeInteger(nextReversed)) throw new Error('Goal gross or reversal total exceeds safe accounting precision.');
        grossByGoal.set(event.goalId, nextGross);
        reversedByGoal.set(event.goalId, nextReversed);
      }
      if (event.ventureId) {
        const nextGross = (grossByVenture.get(event.ventureId) ?? 0) + grossCents;
        const nextReversed = (reversedByVenture.get(event.ventureId) ?? 0) + reversedCents;
        if (!Number.isSafeInteger(nextGross) || !Number.isSafeInteger(nextReversed)) throw new Error('Venture gross or reversal total exceeds safe accounting precision.');
        grossByVenture.set(event.ventureId, nextGross);
        reversedByVenture.set(event.ventureId, nextReversed);
      }
      if (event.goalId) {
        const next = (attributedByGoal.get(event.goalId) ?? 0) + cents;
        if (!Number.isSafeInteger(next)) throw new Error('Goal provider revenue total exceeds safe accounting precision.');
        attributedByGoal.set(event.goalId, next);
      }
      if (event.ventureId) {
        const next = (attributedByVenture.get(event.ventureId) ?? 0) + cents;
        if (!Number.isSafeInteger(next)) throw new Error('Venture provider revenue total exceeds safe accounting precision.');
        attributedByVenture.set(event.ventureId, next);
      }
    }
  }
  const items = goals.map((goal): GoalRevenuePortfolioItem => {
    if (!goal || typeof goal.id !== 'string' || !goal.id.trim() || goalIds.has(goal.id)) {
      throw new Error('Goal portfolio contains a missing or duplicate goal ID.');
    }
    goalIds.add(goal.id);
    const linkedProposals = proposals.filter(proposal => proposal.goalId === goal.id);
    if (linkedProposals.length > 1) throw new Error('A goal cannot be linked to multiple opportunity proposals.');
    const goalTasks = tasks.filter(task => task.goalId === goal.id);
    const taskCounts = {
      total: goalTasks.length,
      queued: 0, running: 0, awaitingApproval: 0, interrupted: 0, completed: 0, rejected: 0,
    };
    for (const task of goalTasks) {
      switch (task.status) {
        case 'queued': taskCounts.queued += 1; break;
        case 'running': taskCounts.running += 1; break;
        case 'awaiting_approval': taskCounts.awaitingApproval += 1; break;
        case 'interrupted': taskCounts.interrupted += 1; break;
        case 'completed': taskCounts.completed += 1; break;
        case 'rejected': taskCounts.rejected += 1; break;
      }
    }
    const linkedVentures = ventures.filter(venture => venture.linkedGoalId === goal.id);
    const forecasts = linkedVentures
      .map(venture => venture.projectedMonthlyProfitUsd)
      .filter(finiteUsd);
    const forecastTotal = forecasts.reduce((sum, value) => sum + value, 0);
    const projectedMonthlyProfitUsd = linkedVentures.length > 0 &&
      forecasts.length === linkedVentures.length && finiteUsd(forecastTotal)
      ? forecastTotal
      : null;
    return {
      goalId: goal.id,
      title: goal.title,
      status: goal.status,
      linkedProposalStatus: linkedProposals[0]?.status ?? 'not_linked',
      linkedVentureCount: linkedVentures.length,
      taskCounts,
      planningProgress: countPlanningSteps(goal),
      projectedMonthlyProfitUsd,
      verifiedGoalRevenueUsd: attributedSettlements === undefined && providerAttributions === undefined ? null : (attributedByGoal.get(goal.id) ?? 0) / 100,
      verifiedGoalGrossRevenueUsd: attributedSettlements === undefined && providerAttributions === undefined ? null : (grossByGoal.get(goal.id) ?? 0) / 100,
      verifiedGoalReversedUsd: attributedSettlements === undefined && providerAttributions === undefined ? null : (reversedByGoal.get(goal.id) ?? 0) / 100,
      verifiedVentureRevenueUsd: attributedSettlements === undefined && providerAttributions === undefined ? null :
        (() => {
          const totalCents = linkedVentures.reduce((sum, venture) => {
            const next = sum + (attributedByVenture.get(venture.id) ?? 0);
            if (!Number.isSafeInteger(next)) throw new Error('Goal venture revenue total exceeds safe accounting precision.');
            return next;
          }, 0);
          return totalCents / 100;
        })(),
      verifiedVentureGrossRevenueUsd: attributedSettlements === undefined && providerAttributions === undefined ? null : (() => {
        const total = linkedVentures.reduce((sum, venture) => sum + (grossByVenture.get(venture.id) ?? 0), 0);
        if (!Number.isSafeInteger(total)) throw new Error('Goal venture gross revenue exceeds safe accounting precision.');
        return total / 100;
      })(),
      verifiedVentureReversedUsd: attributedSettlements === undefined && providerAttributions === undefined ? null : (() => {
        const total = linkedVentures.reduce((sum, venture) => sum + (reversedByVenture.get(venture.id) ?? 0), 0);
        if (!Number.isSafeInteger(total)) throw new Error('Goal venture reversal total exceeds safe accounting precision.');
        return total / 100;
      })(),
      revenueAttribution: attributedSettlements === undefined && providerAttributions === undefined
        ? 'not_available_in_owner_ledger'
        : 'verified_financial_evidence_attributed',
    };
  });

  return {
    asOf: ownerLedger.asOf,
    goals: items,
    ownerLedger: {
      reconciled: totals.reconciled,
      eventCount: ownerLedger.eventCount,
      verifiedSettledReceiptsUsd: totals.reconciled ? totals.verifiedSettledReceiptsUsd : 0,
      operatingProfitUsd: totals.reconciled ? ownerLedger.operatingProfitUsd : 0,
      availableSurplusUsd: totals.reconciled ? ownerLedger.availableSurplusUsd : 0,
      pendingEventCount: totals.pendingEventCount,
    },
    forecastDisclaimer: 'Projected venture profit is an estimate, not realized revenue. It is excluded from all verified ledger totals.',
    attributionDisclaimer: attributedSettlements === undefined && providerAttributions === undefined
      ? 'Goal-level verified revenue is unavailable until owner-scoped attribution evidence is loaded.'
      : 'Goal and venture revenue combines independently verified Bitcoin journal receipts and verified provider receipts with durable USD valuation evidence. It excludes pending, reversed, unvalued and forecast amounts.',
  };
}
