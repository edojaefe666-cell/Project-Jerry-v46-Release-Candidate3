import test from 'node:test';
import assert from 'node:assert/strict';
import { runRegisteredTaskAdapter } from './taskAdapterRegistry.ts';

const context = {
  ownerUid: 'owner-123',
  executionId: 'exec-registry-001',
  task: { id: 'task-1', title: 'Research topic', description: 'Find source material.', category: 'research' as const },
  startedAt: '2026-12-06T00:00:00.000Z',
};

test('registry fails closed unless adapter ID, provider key and signing secret are configured', async () => {
  await assert.rejects(() => runRegisteredTaskAdapter(context, {}), /not explicitly enabled/);
  await assert.rejects(() => runRegisteredTaskAdapter(context, { enabledAdapterIds: 'jerry.research' }), /API key/);
  await assert.rejects(() => runRegisteredTaskAdapter(context, {
    enabledAdapterIds: 'jerry.research', tavilyApiKey: 'key', evidenceSecret: 'short',
  }), /signing secret/);
});

test('registry does not route unsupported categories to research adapter', async () => {
  await assert.rejects(() => runRegisteredTaskAdapter({
    ...context, task: { ...context.task, category: 'financial' as const },
  }, {
    enabledAdapterIds: 'jerry.research', tavilyApiKey: 'key',
    evidenceSecret: 'registry-test-secret-that-is-longer-than-32-chars',
  }), /No registered adapter/);
});
