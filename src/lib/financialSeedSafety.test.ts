import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_JERRY_STATE, OPERATING_CYCLE_STAGES } from './seedData';
import {
  buildIncomeProjection,
  buildVentureRoiSeries,
  calculateAuthoritativeRevenueUsd,
  calculateUnifiedPortfolio,
} from './jerryEngine';

test('Stage 2 targets one dollar per minute as an aspirational net-profit goal', () => {
  assert.equal(INITIAL_JERRY_STATE.owner.dailyProfitThresholdUsd, 1440);
  assert.equal(INITIAL_JERRY_STATE.owner.weeklyProfitMinimumUsd, 10080);
  assert.equal(INITIAL_JERRY_STATE.owner.monthlyProfitMinimumUsd, 43200);
  assert.equal((INITIAL_JERRY_STATE.dailyProfitHistory ?? []).length, 0);
});

test('fresh Jerry workspace contains no fabricated financial actuals', () => {
  assert.equal(INITIAL_JERRY_STATE.profitReserveUsd, 0);
  assert.deepEqual(INITIAL_JERRY_STATE.dailyProfitHistory, []);
  assert.deepEqual(INITIAL_JERRY_STATE.dailyDiscoveries, []);
  assert.deepEqual(INITIAL_JERRY_STATE.humanInsights, []);
  assert.deepEqual(INITIAL_JERRY_STATE.internetMastery, []);
  assert.equal(OPERATING_CYCLE_STAGES[0].status, 'active');
  assert.ok(OPERATING_CYCLE_STAGES.slice(1).every((stage) => stage.status === 'pending'));
  assert.deepEqual(INITIAL_JERRY_STATE.walletAssets, []);
  assert.deepEqual(INITIAL_JERRY_STATE.transactions, []);
  assert.deepEqual(INITIAL_JERRY_STATE.ventures, []);
  assert.deepEqual(INITIAL_JERRY_STATE.salesReports, []);
  assert.deepEqual(INITIAL_JERRY_STATE.incomeStreams, []);
  assert.deepEqual(INITIAL_JERRY_STATE.tasks, []);
  assert.deepEqual(INITIAL_JERRY_STATE.proactiveDiscussions, []);
  assert.deepEqual(INITIAL_JERRY_STATE.opportunities, []);
  assert.deepEqual(INITIAL_JERRY_STATE.opportunityAlerts, []);
  assert.deepEqual(INITIAL_JERRY_STATE.messages, []);
  assert.deepEqual(INITIAL_JERRY_STATE.visionHistory, []);
  assert.deepEqual(INITIAL_JERRY_STATE.selfUpgrades, []);
  assert.ok(INITIAL_JERRY_STATE.phoneIntegrations.every((integration) => !integration.enabled));
  assert.ok(INITIAL_JERRY_STATE.goals.every((goal) => goal.status === 'proposed'));
  for (const goal of INITIAL_JERRY_STATE.goals) {
    for (const phase of goal.phases) {
      for (const milestone of phase.milestones) {
        for (const task of milestone.tasks) {
          for (const subtask of task.subtasks) {
            for (const step of subtask.actionSteps) {
              assert.equal(step.execution.completed, false);
            }
          }
        }
      }
    }
  }
});

test('portfolio excludes wallet snapshots and income streams without verified evidence', () => {
  const result = calculateUnifiedPortfolio(
    [{
      id: 'sample-btc',
      symbol: 'BTC',
      network: 'Bitcoin Mainnet',
      balance: 0.145,
      usdPrice: 88400,
      source: 'Jerry Built-in',
      address: 'sample-address',
      isLiveOnChainBalance: false,
    }],
    [{
      id: 'sample-stream',
      name: 'Illustrative retainer',
      channel: 'Demo',
      monthlyRevenueUsd: 3200,
      monthlyExpenseUsd: 240,
      automationLevel: 'Manual',
      status: 'active',
      financialEvidenceStatus: 'unverified',
    }],
    0,
  );

  assert.equal(result.totalBalanceUsd, 0);
  assert.equal(result.monthlyGrossRevenueUsd, 0);
  assert.equal(result.monthlyNetProfitUsd, 0);
});

test('portfolio counts only live-synced assets and ledger-verified income', () => {
  const result = calculateUnifiedPortfolio(
    [{
      id: 'live-btc',
      symbol: 'BTC',
      network: 'Bitcoin Mainnet',
      balance: 0.1,
      usdPrice: 10000,
      source: 'Jerry Built-in',
      address: 'verified-public-address',
      lastSyncedAt: '2026-12-19T12:00:00.000Z',
      priceSource: 'verified-test-feed',
      isLiveOnChainBalance: true,
    }],
    [{
      id: 'verified-stream',
      name: 'Verified service revenue',
      channel: 'Provider settlement',
      monthlyRevenueUsd: 1200,
      monthlyExpenseUsd: 250,
      automationLevel: 'Manual',
      status: 'active',
      financialEvidenceStatus: 'verified_from_ledger',
    }],
    0,
  );

  assert.equal(result.totalBalanceUsd, 1000);
  assert.equal(result.monthlyGrossRevenueUsd, 1200);
  assert.equal(result.monthlyNetProfitUsd, 950);
});

test('unverified venture history cannot appear as actual ROI', () => {
  const [point] = buildVentureRoiSeries([{
    id: 'legacy-demo',
    name: 'Legacy demo venture',
    stage: 'Pilot',
    monthlyRevenueUsd: 3200,
    monthlyExpensesUsd: 240,
    activeCustomers: 2,
    projectedMonthlyRevenueUsd: 1500,
    projectedMonthlyExpensesUsd: 500,
    financialEvidenceStatus: 'unverified',
    businessPlanSummary: 'Illustrative plan',
    marketResearchSummary: 'Not validated',
    acquisitionChannel: 'Not set',
    targetCacUsd: 0,
    estimatedLtvUsd: 0,
    conversionRatePct: 0,
  }]);

  assert.equal(point.actualProfitUsd, 0);
  assert.equal(point.actualRoiPct, 0);
  assert.equal(point.monthlyRevenueUsd, 0);
  assert.equal(point.projectedProfitUsd, 1000);
  assert.equal(point.projectedRoiPct, 200);
});

test('income projection ignores unverified legacy sales rows', () => {
  const result = buildIncomeProjection([{
    id: 'legacy-sales',
    period: '2026-11',
    ventureName: 'Sample venture',
    dealsClosed: 6,
    pipelineValueUsd: 12450,
    closedRevenueUsd: 5246,
    expensesUsd: 515,
    financialEvidenceStatus: 'unverified',
  }]);

  assert.equal(result.lastRevenueUsd, 0);
  assert.equal(result.projectedRevenueUsd, 0);
  assert.deepEqual(result.points, []);
});

test('confirmed-looking BTC revenue without explicit chain verification is excluded', () => {
  const base = {
    id: 'btc-revenue',
    timestamp: '2026-12-19T12:00:00.000Z',
    type: 'business_revenue' as const,
    asset: 'BTC' as const,
    network: 'Bitcoin Mainnet',
    amount: 0.1,
    usdValue: 9000,
    fee: 0,
    counterparty: 'Test customer',
    status: 'confirmed' as const,
    note: 'Test settlement',
  };

  const unverified = calculateAuthoritativeRevenueUsd([{ ...base, isVerifiedOnChain: false }]);
  const missingProof = calculateAuthoritativeRevenueUsd([base]);
  const verified = calculateAuthoritativeRevenueUsd([{ ...base, isVerifiedOnChain: true }]);

  assert.equal(unverified.confirmedBusinessRevenueUsd, 0);
  assert.equal(missingProof.confirmedBusinessRevenueUsd, 0);
  assert.equal(verified.confirmedBusinessRevenueUsd, 9000);
});
