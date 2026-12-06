import test from 'node:test';
import assert from 'node:assert/strict';
import { canRetryInterruptedTask } from './taskExecutionLifecyclePolicy.ts';

test('only allowlisted read-only research tasks can be retried after interruption', () => {
  assert.equal(canRetryInterruptedTask('research', ['research']), true);
  assert.equal(canRetryInterruptedTask('research', undefined), false);
  assert.equal(canRetryInterruptedTask('engineering', ['research']), false);
  assert.equal(canRetryInterruptedTask('financial', ['research', 'financial']), false);
  assert.equal(canRetryInterruptedTask('outreach', ['outreach']), false);
});
