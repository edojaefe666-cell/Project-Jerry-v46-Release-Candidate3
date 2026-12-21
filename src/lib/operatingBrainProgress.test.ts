import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveTaskProgress, OPERATING_STAGES, summarizeTaskProgress } from './operatingBrainProgress';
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
