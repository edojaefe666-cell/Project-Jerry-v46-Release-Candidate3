import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeAutonomousTaskApproval } from './taskApproval.ts';
import type { ApprovalRequest } from './types.ts';

const approval = (overrides: Partial<ApprovalRequest> = {}): ApprovalRequest => ({
  id: 'approval-1',
  kind: 'autonomous_task',
  subjectId: 'task-1',
  title: 'Authorize task',
  reason: 'Owner approved this task',
  requestedAt: '2026-11-26T10:00:00.000Z',
  decision: 'approved',
  ...overrides,
});

test('consumes a matching approved task authorization exactly once', () => {
  const result = consumeAutonomousTaskApproval([approval()], 'task-1', 'approval-1', '2026-11-26T11:00:00.000Z');
  assert.ok(result);
  assert.equal(result[0].consumedAt, '2026-11-26T11:00:00.000Z');
  assert.equal(consumeAutonomousTaskApproval(result, 'task-1', 'approval-1'), null);
});

test('does not consume a rejected, pending, already consumed, or mismatched approval', () => {
  assert.equal(consumeAutonomousTaskApproval([approval({ decision: 'pending' })], 'task-1', 'approval-1'), null);
  assert.equal(consumeAutonomousTaskApproval([approval({ decision: 'rejected' })], 'task-1', 'approval-1'), null);
  assert.equal(consumeAutonomousTaskApproval([approval({ consumedAt: '2026-11-26T10:30:00.000Z' })], 'task-1', 'approval-1'), null);
  assert.equal(consumeAutonomousTaskApproval([approval()], 'task-2', 'approval-1'), null);
  assert.equal(consumeAutonomousTaskApproval([approval()], 'task-1', 'approval-2'), null);
  assert.equal(consumeAutonomousTaskApproval([approval({ kind: 'settlement' })], 'task-1', 'approval-1'), null);
});


test('task approval scope digest changes when reviewed task purpose or cost changes', async () => {
  const { buildAutonomousTaskApprovalScopeHash } = await import('./taskApproval.ts');
  const task = {
    id: 'task-1', goalId: 'goal-1', title: 'Research only', description: 'Read public sources',
    category: 'research', status: 'awaiting_approval', idempotencyKey: 'task-1',
    attempts: 0, lastCheckpoint: '', requiresApproval: true, financialImpactUsd: 0,
    backgroundEligible: false, updatedAt: '2026-11-30T00:00:00.000Z',
  } as const;
  const digest = buildAutonomousTaskApprovalScopeHash(task as any);
  assert.equal(digest.length, 64);
  assert.notEqual(buildAutonomousTaskApprovalScopeHash({ ...task, description: 'Different purpose' } as any), digest);
  assert.notEqual(buildAutonomousTaskApprovalScopeHash({ ...task, financialImpactUsd: 1 } as any), digest);
  assert.notEqual(buildAutonomousTaskApprovalScopeHash({ ...task, goalId: 'goal-2' } as any), digest);
  assert.notEqual(buildAutonomousTaskApprovalScopeHash({ ...task, title: 'Different task' } as any), digest);
  assert.notEqual(buildAutonomousTaskApprovalScopeHash({ ...task, category: 'outreach' } as any), digest);
  assert.notEqual(buildAutonomousTaskApprovalScopeHash({ ...task, expectedRevenueUsd: 25 } as any), digest);
  assert.notEqual(buildAutonomousTaskApprovalScopeHash({ ...task, requiresApproval: false } as any), digest);
});
