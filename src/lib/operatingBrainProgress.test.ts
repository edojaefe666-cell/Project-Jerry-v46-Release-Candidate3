import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveGoalProgress, deriveTaskProgress, OPERATING_STAGES, summarizeTaskProgress } from './operatingBrainProgress';
import { searchWorkforceCapabilities, WORKFORCE_CAPABILITIES, WORKFORCE_DOMAINS } from './agentWorkforceRegistry';
import type { AutonomousTask, Goal } from './types';

const goal = { id: 'goal-1', title: 'Ship Jerry', status: 'in_progress' } as Goal;
const task = (overrides: Partial<AutonomousTask> = {}): AutonomousTask => ({
  id: 'task-1', goalId: 'goal-1', title: 'Build worker', description: 'Implement worker',
  category: 'engineering', status: 'completed', idempotencyKey: 'key-1', attempts: 1,
  lastCheckpoint: 'Verified', requiresApproval: false, financialImpactUsd: 0,
  backgroundEligible: true, updatedAt: '2026-12-21T00:00:00.000Z', ...overrides,
});

test('only completed tasks with a non-empty deliverable are checked', () => {
  const rows = deriveTaskProgress([
    task({ id: 'verified', deliverableOutput: 'Build and tests passed.' }),
    task({ id: 'missing-evidence', deliverableOutput: '   ' }),
    task({ id: 'running', status: 'running', deliverableOutput: 'Not final evidence.' }),
    task({ id: 'interrupted', status: 'interrupted', deliverableOutput: 'Partial output.' }),
  ], [goal]);
  assert.deepEqual(rows.map(row => row.checked), [true, false, false, false]);
  assert.equal(rows[0].goalTitle, 'Ship Jerry');
  assert.equal(rows[1].evidence, null);
});

test('unknown goal links are shown honestly as unlinked objectives', () => {
  const rows = deriveTaskProgress([task({ goalId: 'missing-goal' })], []);
  assert.equal(rows[0].goalTitle, 'Unlinked objective');
});

test('summary counts active, approval and recovery states separately', () => {
  const result = summarizeTaskProgress([
    task({ id: 'done', deliverableOutput: 'Evidence' }),
    task({ id: 'queued', status: 'queued' }),
    task({ id: 'running', status: 'running' }),
    task({ id: 'approval', status: 'awaiting_approval' }),
    task({ id: 'interrupted', status: 'interrupted' }),
    task({ id: 'rejected', status: 'rejected' }),
  ]);
  assert.deepEqual(result, { total: 6, verified: 1, blocked: 2, active: 2, awaitingApproval: 1 });
});

test('roadmap contains all twelve operating stages and never treats partial work as complete', () => {
  assert.equal(OPERATING_STAGES.length, 12);
  assert.equal(OPERATING_STAGES.filter(stage => stage.status === 'foundation').length, 4);
  assert.ok(OPERATING_STAGES.filter(stage => stage.status !== 'foundation').every(stage => stage.status !== 'foundation'));
});

test('full workforce register exposes every capability and its owning domain', () => {
  assert.equal(WORKFORCE_DOMAINS.length, 15);
  assert.ok(WORKFORCE_CAPABILITIES.length > 150);
  assert.equal(searchWorkforceCapabilities('').length, WORKFORCE_CAPABILITIES.length);
  assert.ok(WORKFORCE_CAPABILITIES.every(capability =>
    WORKFORCE_DOMAINS.some(domain => domain.id === capability.domainId)));
});

test('capability search narrows the register without inventing or dropping matching records', () => {
  const results = searchWorkforceCapabilities('security');
  assert.ok(results.length > 0);
  assert.ok(results.every(capability =>
    capability.name.toLowerCase().includes('security') ||
    capability.domainId.includes('security') ||
    WORKFORCE_DOMAINS.find(domain => domain.id === capability.domainId)?.name.toLowerCase().includes('security')));
});

test('goal checkbox requires completed goal state and evidence-backed completion of every linked task', () => {
  const completedGoal = { ...goal, id: 'complete', title: 'Verified goal', status: 'completed' } as Goal;
  const openGoal = { ...goal, id: 'open', title: 'Open goal', status: 'in_progress' } as Goal;
  const noTaskGoal = { ...goal, id: 'empty', title: 'Empty goal', status: 'completed' } as Goal;
  const rows = deriveGoalProgress(
    [completedGoal, openGoal, noTaskGoal],
    [
      task({ id: 'complete-a', goalId: 'complete', deliverableOutput: 'Verified output A' }),
      task({ id: 'complete-b', goalId: 'complete', deliverableOutput: 'Verified output B' }),
      task({ id: 'open-a', goalId: 'open', deliverableOutput: 'Verified output' }),
    ],
  );
  assert.deepEqual(rows.map(row => row.checked), [true, false, false]);
  assert.equal(rows[0].taskCount, 2);
  assert.equal(rows[0].verifiedTaskCount, 2);
});

test('a completed task without deliverable evidence cannot complete its goal checkbox', () => {
  const completedGoal = { ...goal, status: 'completed' } as Goal;
  const rows = deriveGoalProgress([completedGoal], [task({ deliverableOutput: '' })]);
  assert.equal(rows[0].checked, false);
  assert.equal(rows[0].verifiedTaskCount, 0);
});

test('a planning-only task cannot mark a build objective complete', () => {
  const buildGoal = { ...goal, id: 'build', title: 'Build a feature', status: 'completed' } as Goal;
  const planGoal = { ...goal, id: 'plan', title: 'Plan: Build a feature', status: 'completed' } as Goal;
  const rows = deriveGoalProgress([buildGoal, planGoal], [
    task({ id: 'build-plan', goalId: 'build', executionKind: 'brain_analysis', deliverableOutput: 'A verified plan.' }),
    task({ id: 'plan-plan', goalId: 'plan', executionKind: 'brain_analysis', deliverableOutput: 'A verified plan.' }),
  ]);
  assert.deepEqual(rows.map(row => row.checked), [false, true]);
});
