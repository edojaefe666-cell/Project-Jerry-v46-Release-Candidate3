import assert from 'node:assert/strict';
import test from 'node:test';
import type { AutonomousTask, BusinessVenture, Goal, OpportunityProjectProposal } from './types';
import { summarizeOwnerLedgerRows } from './businessFinancialLedgerSummary.ts';
import { summarizeGoalRevenuePortfolio } from './goalRevenuePortfolio.ts';

const goal: Goal = {
  id: 'goal-1', title: 'Build a digital product', strategy: 'Validate before scaling',
  category: 'Revenue', status: 'in_progress', origin: 'owner_assigned',
  evaluation: {
    availableCapitalUsd: 0, requiredSkills: 'Existing skills', weeklyHoursRequired: 5,
    technologyStack: 'Free-first', marketDemandSummary: 'Unverified',
    profitabilityPotential: 'Estimate only',
  },
  phases: [{
    id: 'phase-1', title: 'Validation', milestones: [{
      id: 'milestone-1', title: 'Evidence', targetDate: '',
      tasks: [{
        id: 'task-node-1', title: 'Research', subtasks: [{
          id: 'subtask-1', title: 'Sources', actionSteps: [{
            id: 'step-1', title: 'Review sources',
            execution: {
              tools: [], resources: [], instructions: 'Research only', dependencies: [],
              deadline: '', completionCheck: 'Evidence recorded', completed: true,
            },
          }],
        }],
      }],
    }],
  }],
  createdAt: '2026-12-03T00:00:00.000Z',
};

const task = (id: string, status: AutonomousTask['status']): AutonomousTask => ({
  id, goalId: goal.id, title: id, description: 'Portfolio test',
  category: 'engineering', status, idempotencyKey: id, attempts: 0,
  lastCheckpoint: '', requiresApproval: false, financialImpactUsd: 0,
  backgroundEligible: false, updatedAt: '2026-12-03T00:00:00.000Z',
});

const venture: BusinessVenture = {
  id: 'venture-1', name: 'Digital product', stage: 'Planning',
  monthlyRevenueUsd: 0, monthlyExpensesUsd: 0, activeCustomers: 0,
  businessPlanSummary: '', marketResearchSummary: '', acquisitionChannel: '',
  targetCacUsd: 0, estimatedLtvUsd: 0, conversionRatePct: 0,
  projectedMonthlyProfitUsd: 450, linkedGoalId: goal.id,
};

const proposal: OpportunityProjectProposal = {
  id: 'proposal-1', opportunityId: 'alert-1', title: 'Opportunity',
  objective: 'Validate demand', strategy: 'Research first', validationPlan: [],
  resourceRequirements: [], risksAndAssumptions: [], evidenceStatus: 'unverified',
  sourceReferences: [], status: 'accepted', goalId: goal.id,
  createdAt: '2026-12-03T00:00:00.000Z',
};

const ledger = summarizeOwnerLedgerRows([
  { eventType: 'receipt', status: 'verified', currency: 'USD', usdAmountMinor: '10000' },
  { eventType: 'receipt', status: 'pending', currency: 'NGN', usdAmountMinor: null },
], 2, '2026-12-03T01:00:00.000Z');

test('joins goals, linked ventures, proposals and tasks without inventing goal revenue attribution', () => {
  const result = summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [task('queued-1', 'queued'), task('running-1', 'running'), task('waiting-1', 'awaiting_approval')],
    ventures: [venture], proposals: [proposal], ownerLedger: ledger,
  });
  assert.equal(result.goals[0].linkedProposalStatus, 'accepted');
  assert.equal(result.goals[0].linkedVentureCount, 1);
  assert.deepEqual(result.goals[0].taskCounts, {
    total: 3, queued: 1, running: 1, awaitingApproval: 1, interrupted: 0, completed: 0, rejected: 0,
  });
  assert.deepEqual(result.goals[0].planningProgress, { milestones: 1, actionSteps: 1, stepsMarkedComplete: 1 });
  assert.equal(result.goals[0].projectedMonthlyProfitUsd, 450);
  assert.equal(result.goals[0].verifiedGoalRevenueUsd, null);
  assert.equal(result.goals[0].revenueAttribution, 'not_available_in_owner_ledger');
  assert.equal(result.ownerLedger.verifiedSettledReceiptsUsd, 100);
  assert.equal(result.ownerLedger.pendingEventCount, 1);
  assert.match(result.forecastDisclaimer, /estimate/);
  assert.match(result.attributionDisclaimer, /unavailable until the owner-scoped journal attribution query is loaded/);
});

test('never combines venture forecasts with reconciled owner ledger receipts or profit', () => {
  const result = summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [], ventures: [venture], proposals: [], ownerLedger: ledger,
  });
  assert.equal(result.ownerLedger.verifiedSettledReceiptsUsd, 100);
  assert.equal(result.ownerLedger.operatingProfitUsd, 100);
  assert.equal(result.goals[0].projectedMonthlyProfitUsd, 450);
});

test('marks a venture forecast unavailable if any linked venture forecast is missing or invalid', () => {
  const result = summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [],
    ventures: [venture, { ...venture, id: 'venture-2', projectedMonthlyProfitUsd: undefined }],
    proposals: [], ownerLedger: ledger,
  });
  assert.equal(result.goals[0].projectedMonthlyProfitUsd, null);
});

test('fails closed for duplicate goals, duplicate proposal links and invalid snapshots', () => {
  assert.throws(() => summarizeGoalRevenuePortfolio({
    goals: [goal, goal], tasks: [], ventures: [], proposals: [], ownerLedger: ledger,
  }), /duplicate goal ID/);
  assert.throws(() => summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [], ventures: [],
    proposals: [proposal, { ...proposal, id: 'proposal-2' }], ownerLedger: ledger,
  }), /multiple opportunity proposals/);
  assert.throws(() => summarizeGoalRevenuePortfolio({
    goals: [], tasks: [], ventures: [], proposals: [],
    ownerLedger: { ...ledger, eventCount: -1 },
  }), /snapshot is invalid/);
});

test('rejects duplicate task identifiers and malformed task statuses before counting progress', () => {
  assert.throws(() => summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [task('duplicate-task', 'queued'), task('duplicate-task', 'completed')],
    ventures: [], proposals: [], ownerLedger: ledger,
  }), /missing, duplicate or invalid task record/);
  assert.throws(() => summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [{ ...task('unknown-status', 'queued'), status: 'settled' as AutonomousTask['status'] }],
    ventures: [], proposals: [], ownerLedger: ledger,
  }), /missing, duplicate or invalid task record/);
});

test('does not expose financial totals from an unreconciled owner ledger', () => {
  const unreconciled = { ...ledger, totals: { ...ledger.totals, reconciled: false } };
  const result = summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [], ventures: [venture], proposals: [], ownerLedger: unreconciled,
  });
  assert.equal(result.ownerLedger.reconciled, false);
  assert.equal(result.ownerLedger.verifiedSettledReceiptsUsd, 0);
  assert.equal(result.ownerLedger.operatingProfitUsd, 0);
  assert.equal(result.ownerLedger.availableSurplusUsd, 0);
  assert.equal(result.goals[0].projectedMonthlyProfitUsd, 450);
});


test('reports attributed revenue only from unique posted-journal evidence and keeps forecasts separate', () => {
  const result = summarizeGoalRevenuePortfolio({
    goals: [goal],
    tasks: [],
    ventures: [venture],
    proposals: [proposal],
    ownerLedger: ledger,
    attributedSettlements: [{
      transactionId: 'btc-receipt-1',
      goalId: goal.id,
      ventureId: venture.id,
      usdRevenue: 125.75,
      journalEntryId: 'journal-1',
    }],
  });
  assert.equal(result.goals[0].verifiedGoalRevenueUsd, 125.75);
  assert.equal(result.goals[0].verifiedVentureRevenueUsd, 125.75);
  assert.equal(result.goals[0].projectedMonthlyProfitUsd, 450);
  assert.equal(result.goals[0].revenueAttribution, 'verified_financial_evidence_attributed');
  assert.match(result.attributionDisclaimer, /independently verified Bitcoin journal receipts/);
});

test('rejects duplicate, unlinked, malformed or unsafe attributed settlement evidence', () => {
  const base = {
    transactionId: 'btc-receipt-1', goalId: goal.id, ventureId: venture.id,
    usdRevenue: 10, journalEntryId: 'journal-1',
  };
  const summarize = (rows: typeof base[]) => summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [], ventures: [venture], proposals: [proposal],
    ownerLedger: ledger, attributedSettlements: rows,
  });
  assert.throws(() => summarize([base, { ...base, journalEntryId: 'journal-2' }]), /duplicate journal evidence/);
  assert.throws(() => summarize([{ ...base, goalId: 'foreign-goal' }]), /duplicate journal evidence/);
  assert.throws(() => summarize([{ ...base, usdRevenue: Number.MAX_SAFE_INTEGER }]), /duplicate journal evidence/);
  assert.throws(() => summarize([{ ...base, journalEntryId: '' }]), /duplicate journal evidence/);
  assert.throws(() => summarize([base, { ...base, transactionId: 'btc-receipt-2' }]), /duplicate journal evidence/);
  assert.throws(() => summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [], ventures: [venture, { ...venture, id: 'venture-unlinked', linkedGoalId: undefined }],
    proposals: [proposal], ownerLedger: ledger,
    attributedSettlements: [{ ...base, ventureId: 'venture-unlinked' }],
  }), /different goal or an unlinked venture/);
});

test('combines provider receipts with Bitcoin goal attribution without mixing forecasts into receipts', () => {
  const result = summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [], ventures: [venture], proposals: [proposal], ownerLedger: ledger,
    attributedSettlements: [{
      transactionId: 'btc-receipt-1', goalId: goal.id, ventureId: venture.id,
      usdRevenue: 125.75, journalEntryId: 'journal-1',
    }],
    providerAttributions: [{
      financialEventId: 'provider-event-1', provider: 'paystack',
      goalId: goal.id, ventureId: venture.id, usdRevenue: 20.25, grossUsdRevenue: 24.25, reversedUsdRevenue: 4,
    }],
  });
  assert.equal(result.goals[0].verifiedGoalRevenueUsd, 146);
  assert.equal(result.goals[0].verifiedGoalGrossRevenueUsd, 150);
  assert.equal(result.goals[0].verifiedGoalReversedUsd, 4);
  assert.equal(result.goals[0].verifiedVentureRevenueUsd, 146);
  assert.equal(result.goals[0].verifiedVentureGrossRevenueUsd, 150);
  assert.equal(result.goals[0].verifiedVentureReversedUsd, 4);
  assert.equal(result.goals[0].projectedMonthlyProfitUsd, 450);
  assert.equal(result.ownerLedger.verifiedSettledReceiptsUsd, 100);
});

test('rejects duplicate and foreign provider attribution evidence', () => {
  const base = {
    financialEventId: 'provider-event-1', provider: 'stripe',
    goalId: goal.id, ventureId: venture.id, usdRevenue: 10,
  };
  const summarize = (providerAttributions: typeof base[]) => summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [], ventures: [venture], proposals: [proposal], ownerLedger: ledger,
    providerAttributions,
  });
  assert.throws(() => summarize([base, base]), /invalid, duplicate or foreign evidence/);
  assert.throws(() => summarize([{ ...base, goalId: 'foreign' }]), /invalid, duplicate or foreign evidence/);
  assert.throws(() => summarize([{ ...base, provider: 'manual_owner_verified' }]), /invalid, duplicate or foreign evidence/);
});


test('rejects inconsistent provider gross, reversal and net revenue amounts', () => {
  assert.throws(() => summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [], ventures: [venture], proposals: [proposal], ownerLedger: ledger,
    providerAttributions: [{ financialEventId: 'provider-event-bad', provider: 'stripe', goalId: goal.id, ventureId: venture.id, usdRevenue: 20, grossUsdRevenue: 24, reversedUsdRevenue: 3 }],
  }), /invalid, duplicate or foreign evidence/);
});


test('keeps a fully reversed attributed provider receipt at zero net without erasing gross or reversal totals', () => {
  const result = summarizeGoalRevenuePortfolio({
    goals: [goal], tasks: [], ventures: [venture], proposals: [proposal], ownerLedger: ledger,
    providerAttributions: [{
      financialEventId: 'provider-event-fully-reversed', provider: 'stripe',
      goalId: goal.id, ventureId: venture.id, usdRevenue: 0, grossUsdRevenue: 50, reversedUsdRevenue: 50,
    }],
  });
  assert.equal(result.goals[0].verifiedGoalRevenueUsd, 0);
  assert.equal(result.goals[0].verifiedGoalGrossRevenueUsd, 50);
  assert.equal(result.goals[0].verifiedGoalReversedUsd, 50);
  assert.equal(result.goals[0].verifiedVentureRevenueUsd, 0);
});
