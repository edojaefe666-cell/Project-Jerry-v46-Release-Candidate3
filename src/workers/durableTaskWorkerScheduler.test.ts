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

test('scheduler falls through when preferred kind is empty and still rotates priority', async () => {
  const executed: string[] = [];
  let workspacePending = true;
  const schedule = createDurableTaskWorkerScheduler([
    async () => { executed.push('workspace_audit'); if (!workspacePending) return false; workspacePending = false; return true; },
    async () => { executed.push('income_opportunity_review'); return true; },
  ]);
  assert.equal(await schedule(), true);
  assert.equal(await schedule(), true);
  assert.deepEqual(executed, ['workspace_audit', 'income_opportunity_review', 'income_opportunity_review']);
});
