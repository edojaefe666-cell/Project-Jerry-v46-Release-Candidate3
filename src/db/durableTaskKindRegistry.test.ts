import test from 'node:test';
import assert from 'node:assert/strict';
import { createDurableTaskKindRegistry } from './durableTaskKindRegistry.ts';

const adapter = (kind: string) => ({
  kind,
  async readSnapshot() { return { canonical: true }; },
  async execute() { return { result: true }; },
  async verify() { return { passed: true }; },
  async verifyAtCommit() { return true; },
});

test('durable task-kind registry resolves only explicitly registered server adapters', () => {
  const workspace = adapter('workspace_audit');
  const gsc = adapter('gsc_pipeline_audit');
  const registry = createDurableTaskKindRegistry([workspace, gsc]);
  assert.deepEqual(registry.kinds(), ['gsc_pipeline_audit', 'workspace_audit']);
  assert.notEqual(registry.resolve('workspace_audit'), workspace);
  assert.equal(registry.resolve('gsc_pipeline_audit').kind, 'gsc_pipeline_audit');
  assert.throws(() => registry.resolve('arbitrary_client_kind'), /TASK_KIND_UNSUPPORTED/);
});


test('income opportunity review is an explicitly supported durable task kind', () => {
  const workspace = adapter('workspace_audit');
  const incomeReview = adapter('income_opportunity_review');
  const registry = createDurableTaskKindRegistry([workspace, incomeReview]);
  assert.deepEqual(registry.kinds(), ['income_opportunity_review', 'workspace_audit']);
  assert.equal(registry.resolve('workspace_audit').kind, 'workspace_audit');
  assert.equal(registry.resolve('income_opportunity_review').kind, 'income_opportunity_review');
  assert.throws(() => registry.resolve('income_opportunity_apply'), /TASK_KIND_UNSUPPORTED/);
});

test('registered adapters are immutable snapshots of trusted methods', async () => {
  const original = adapter('workspace_audit');
  const registry = createDurableTaskKindRegistry([original]);
  const registered = registry.resolve('workspace_audit');
  const originalExecute = original.execute;
  (original as unknown as { execute: (...args: unknown[]) => Promise<unknown> }).execute =
    async () => ({ forged: true });
  assert.equal(Object.isFrozen(registered), true);
  assert.equal(registered.execute, originalExecute);
  assert.deepEqual(await registered.execute(undefined, undefined), { result: true });
  assert.throws(() => {
    (registered as unknown as { execute: typeof original.execute }).execute = originalExecute;
  }, TypeError);
  assert.throws(() => {
    (registry.kinds() as string[]).push('arbitrary_client_kind');
  }, TypeError);
});

test('durable task-kind registry rejects duplicate and noncanonical kinds', () => {
  assert.throws(
    () => createDurableTaskKindRegistry([adapter('workspace_audit'), adapter('workspace_audit')]),
    /TASK_KIND_REGISTRY_DUPLICATE/,
  );
  assert.throws(() => createDurableTaskKindRegistry([adapter('WorkspaceAudit')]), /TASK_KIND_REGISTRY_INVALID/);
  assert.throws(() => createDurableTaskKindRegistry([adapter(' workspace_audit')]), /TASK_KIND_REGISTRY_INVALID/);
  assert.throws(() => createDurableTaskKindRegistry([null as never]), /TASK_KIND_REGISTRY_INVALID/);
});

test('durable task-kind registry rejects incomplete lifecycle adapters', () => {
  const incomplete = { kind: 'workspace_audit', readSnapshot: async () => ({}) };
  assert.throws(
    () => createDurableTaskKindRegistry([incomplete as never]),
    /TASK_KIND_REGISTRY_INCOMPLETE/,
  );
});
