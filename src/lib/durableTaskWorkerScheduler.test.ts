import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runNextTaskFairly } from './durableTaskWorkerScheduler.ts';

describe('runNextTaskFairly', () => {
  it('rotates the first executor after every idle poll', async () => {
    const calls: string[] = [];
    const runners = [
      async () => { calls.push('audit'); return false; },
      async () => { calls.push('income'); return false; },
    ];
    const first = await runNextTaskFairly(runners, 0);
    const second = await runNextTaskFairly(runners, first.nextIndex);
    assert.deepEqual(calls, ['audit', 'income', 'income', 'audit']);
    assert.deepEqual(first, { worked: false, nextIndex: 1 });
    assert.deepEqual(second, { worked: false, nextIndex: 0 });
  });

  it('lets a later task kind run before a continuously busy earlier kind', async () => {
    const calls: string[] = [];
    const runners = [
      async () => { calls.push('audit'); return true; },
      async () => { calls.push('income'); return true; },
    ];
    const first = await runNextTaskFairly(runners, 0);
    const second = await runNextTaskFairly(runners, first.nextIndex);
    assert.deepEqual(calls, ['audit', 'income']);
    assert.deepEqual(first, { worked: true, nextIndex: 1 });
    assert.deepEqual(second, { worked: true, nextIndex: 0 });
  });

  it('propagates runner errors without claiming success', async () => {
    await assert.rejects(
      runNextTaskFairly([async () => { throw new Error('boom'); }]),
      /boom/,
    );
  });

  it('rejects an invalid registry or cursor', async () => {
    await assert.rejects(runNextTaskFairly([]), /TASK_SCHEDULER_INVALID/);
    await assert.rejects(
      runNextTaskFairly([async () => false], -1),
      /TASK_SCHEDULER_INVALID/,
    );
  });
});
