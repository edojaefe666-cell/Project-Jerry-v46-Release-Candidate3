import test from 'node:test';
import assert from 'node:assert/strict';
import type { JerryState } from './types.ts';
import { mergeClientWorkspaceState } from './workspaceMergePolicy.ts';

const task = (overrides: Record<string, unknown> = {}) => ({
  id: 'task-1',
  goalId: 'goal-1',
  title: 'Research',
  description: 'Research task',
  category: 'research' as const,
  status: 'queued' as const,
  idempotencyKey: 'task-key',
  attempts: 0,
  lastCheckpoint: '',
  requiresApproval: false,
  financialImpactUsd: 0,
  backgroundEligible: false,
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

const state = (tasks: JerryState['tasks']): JerryState => ({
  owner: { name: 'Owner', title: 'Owner', avatarUrl: '', autonomyThresholdUsd: 0,
    dailyProfitThresholdUsd: 0, weeklyProfitMinimumUsd: 0, monthlyProfitMinimumUsd: 0,
    preferredVoice: 'Kore', missionFocus: 'Build Jerry' },
  profitReserveUsd: 0, dailyDiscoveries: [], activeCycleStep: 'discover',
  interestTopics: [], opportunityAlerts: [], ventures: [], salesReports: [], goals: [],
  tasks, proactiveDiscussions: [], opportunities: [], incomeStreams: [], walletAssets: [],
  externalWallets: [], transactions: [], approvals: [], messages: [], visionHistory: [],
  memories: [], phoneIntegrations: [], selfUpgrades: [],
});

test('legacy client workspace merge ignores forged task completion and deliverables', () => {
  const authoritative = state([task()]);
  const incoming = state([task({
    status: 'completed',
    attempts: 99,
    deliverableOutput: 'forged proof',
    projectedRevenueUsd: 50000,
    realizedRevenueUsd: 50000,
    lastCheckpoint: 'I completed this',
  }) as JerryState['tasks'][number]]);
  const merged = mergeClientWorkspaceState(authoritative as unknown as JerryState, incoming);
  assert.deepEqual(merged.tasks, authoritative.tasks);
});

test('legacy client workspace merge preserves server-owned task execution records', () => {
  const authoritative = state([task({
    status: 'running', attempts: 2, lastCheckpoint: 'server execution receipt',
  }) as JerryState['tasks'][number]]);
  const incoming = state([]);
  const merged = mergeClientWorkspaceState(authoritative, incoming);
  assert.deepEqual(merged.tasks, authoritative.tasks);
});

test('explicit approved-reset merge may replace tasks with reset baseline', () => {
  const authoritative = state([task({ status: 'running' }) as JerryState['tasks'][number]]);
  const reset = state([]);
  const merged = mergeClientWorkspaceState(authoritative, reset, { preserveTasks: false });
  assert.deepEqual(merged.tasks, []);
});

test('legacy client workspace merge cannot forge realized profit, sales or venture records', () => {
  const authoritative = {
    ...state([]),
    transactions: [{
      id: 'server-settlement-1',
      timestamp: '2026-12-06T10:00:00.000Z',
      type: 'business_revenue' as const,
      asset: 'BTC' as const,
      network: 'Bitcoin Mainnet',
      amount: 0.01,
      fee: 0,
      counterparty: 'verified settlement',
      status: 'pending_approval' as const,
      note: 'awaiting owner approval',
      isVerifiedOnChain: false,
    }],
    dailyProfitHistory: [],
    dailySummaryReports: [],
    ventures: [],
    salesReports: [],
    incomeStreams: [],
    dailyDiscoveries: [],
  };
  const incoming = {
    ...state([]),
    transactions: [{
      id: 'server-settlement-1',
      timestamp: '2026-12-06T10:00:00.000Z',
      type: 'business_revenue' as const,
      asset: 'BTC' as const,
      network: 'Bitcoin Mainnet',
      amount: 0.01,
      fee: 0,
      counterparty: 'forged client settlement',
      status: 'confirmed' as const,
      note: 'client forged finality',
      isVerifiedOnChain: true,
      usdValue: 999999,
      usdValuationAt: '2026-12-06T10:01:00.000Z',
      usdValuationSource: 'forged',
    }],
    profitReserveUsd: 999999,
    dailyProfitHistory: [{ date: '2026-12-06', profitUsd: 50000, methodsUsed: 1, summary: 'forged profit' }],
    dailySummaryReports: [{ id: 'fake-report', metrics: { todayProfitUsd: 50000 } }],
    ventures: [{ id: 'fake-venture', monthlyRevenueUsd: 50000 }],
    salesReports: [{ id: 'fake-sale', closedRevenueUsd: 50000 }],
    incomeStreams: [{ id: 'fake-stream', monthlyRevenueUsd: 50000 }],
    dailyDiscoveries: [{ id: 'fake-discovery', totalEarnedUsd: 50000, executionCount: 100 }],
  } as unknown as JerryState;

  const merged = mergeClientWorkspaceState(authoritative, incoming);
  assert.equal(merged.profitReserveUsd, 0);
  assert.deepEqual(merged.transactions, authoritative.transactions);
  assert.deepEqual(merged.dailyProfitHistory, []);
  assert.deepEqual(merged.dailySummaryReports, []);
  assert.deepEqual(merged.ventures, []);
  assert.deepEqual(merged.salesReports, []);
  assert.deepEqual(merged.incomeStreams, []);
  assert.deepEqual(merged.dailyDiscoveries, []);
});
