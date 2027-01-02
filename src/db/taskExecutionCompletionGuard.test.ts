import test from 'node:test';
import assert from 'node:assert/strict';
import { completeTaskExecution } from './users.ts';

test('legacy task completion fails closed without independently verified worker evidence',async()=>{
  await assert.rejects(
    completeTaskExecution('owner-test','owner@test.invalid','execution-test',{
      deliverableOutput:'unverified output',projectedRevenueUsd:999,
    }),
    /UNVERIFIED_TASK_COMPLETION_BLOCKED/,
  );
});
