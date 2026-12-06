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
  const merged = mergeClientWorkspaceState(authoritative, incoming);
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
