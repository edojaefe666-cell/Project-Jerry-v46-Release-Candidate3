import test from 'node:test';
import assert from 'node:assert/strict';
import { canCompleteTaskExecution, canRetryInterruptedTask } from './taskExecutionLifecyclePolicy.ts';

test('only allowlisted read-only research tasks can be retried after interruption', () => {
  assert.equal(canRetryInterruptedTask('research', ['research']), true);
  assert.equal(canRetryInterruptedTask('research', undefined), false);
  assert.equal(canRetryInterruptedTask('engineering', ['research']), false);
  assert.equal(canRetryInterruptedTask('financial', ['research', 'financial']), false);
  assert.equal(canRetryInterruptedTask('outreach', ['outreach']), false);
});

test('completion requires the matching running research task and research adapter evidence', () => {
  const running = { id: 'task-1', category: 'research', status: 'running' };
  assert.equal(canCompleteTaskExecution(running, 'jerry.research', 0), true);
  assert.equal(canCompleteTaskExecution(undefined, 'jerry.research', 0), false);
  assert.equal(canCompleteTaskExecution({ ...running, status: 'interrupted' }, 'jerry.research', 0), false);
  assert.equal(canCompleteTaskExecution({ ...running, status: 'queued' }, 'jerry.research', 0), false);
  assert.equal(canCompleteTaskExecution({ ...running, category: 'financial' }, 'jerry.research', 0), false);
  assert.equal(canCompleteTaskExecution(running, 'unregistered.adapter', 0), false);
  assert.equal(canCompleteTaskExecution(running, 'jerry.research', 1), false);
  assert.equal(canCompleteTaskExecution(running, 'jerry.research', Number.NaN), false);
});
