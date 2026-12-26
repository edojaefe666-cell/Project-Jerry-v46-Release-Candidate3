import { describe, expect, it } from 'bun:test';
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
    expect(calls).toEqual(['audit', 'income', 'income', 'audit']);
    expect(first).toEqual({ worked: false, nextIndex: 1 });
    expect(second).toEqual({ worked: false, nextIndex: 0 });
  });

  it('lets a later task kind run before a continuously busy earlier kind', async () => {
    const calls: string[] = [];
    const runners = [
      async () => { calls.push('audit'); return true; },
      async () => { calls.push('income'); return true; },
    ];
    const first = await runNextTaskFairly(runners, 0);
    const second = await runNextTaskFairly(runners, first.nextIndex);
    expect(calls).toEqual(['audit', 'income']);
    expect(first).toEqual({ worked: true, nextIndex: 1 });
    expect(second).toEqual({ worked: true, nextIndex: 0 });
  });

  it('propagates runner errors without claiming success', async () => {
    await expect(runNextTaskFairly([async () => { throw new Error('boom'); }]))
      .rejects.toThrow('boom');
  });

  it('rejects an invalid registry or cursor', async () => {
    await expect(runNextTaskFairly([])).rejects.toThrow('TASK_SCHEDULER_INVALID');
    await expect(runNextTaskFairly([async () => false], -1)).rejects.toThrow('TASK_SCHEDULER_INVALID');
  });
});
