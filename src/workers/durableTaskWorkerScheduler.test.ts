import test from 'node:test';
import assert from 'node:assert/strict';
import { createDurableTaskWorkerScheduler } from './durableTaskWorkerScheduler.ts';

test('durable task scheduler alternates successful task kinds under sustained load', async () => {
  const executed: string[] = [];
  const runner = (kind: string) => async () => {
    executed.push(kind);
    return true;
  };
  const schedule = createDurableTaskWorkerScheduler([runner('workspace_audit'), runner('income_opportunity_review')]);
  for (let i = 0; i < 4; i += 1) assert.equal(await schedule(), true);
  assert.deepEqual(executed, [
    'workspace_audit',
    'income_opportunity_review',
    'workspace_audit',
    'income_opportunity_review',
  ]);
});

test('scheduler tries the next kind when the preferred kind is empty', async () => {
  const executed: string[] = [];
  const schedule = createDurableTaskWorkerScheduler([
    async () => { executed.push('workspace_audit'); return false; },
    async () => { executed.push('income_opportunity_review'); return true; },
  ]);
  assert.equal(await schedule(), true);
  assert.deepEqual(executed, ['workspace_audit', 'income_opportunity_review']);
});
