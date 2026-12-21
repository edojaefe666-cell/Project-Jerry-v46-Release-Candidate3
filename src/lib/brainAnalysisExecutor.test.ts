import test from 'node:test';
import assert from 'node:assert/strict';
import { executeBrainAnalysis, verifyBrainAnalysis } from './brainAnalysisExecutor.ts';

const output = (title: string) => `## Objective\n${title}\n\n## Recommended plan\nBreak the objective into small, reversible steps. Confirm required access and dependencies before work begins.\n\n## Dependencies and risks\nIdentify missing inputs, authorization gates, operational risks and rollback requirements before any action.\n\n## Acceptance criteria\nDefine observable outcomes, measurable checks and explicit evidence required for each criterion.\n\n## Verification plan\nRun the relevant independent checks, preserve their outputs, compare results with the acceptance criteria and report unresolved failures honestly.`;

const state = (title: string) => ({
  tasks: [{ id: 'task-1', title, description: 'Plan the next engineering milestone.', status: 'running' }],
});

test('brain analysis executor generates a bounded internal plan through an injected provider adapter', async () => {
  let captured: unknown;
  const result = await executeBrainAnalysis({
    ownerUid: 'owner-1', taskId: 'task-1', executionId: 'exec-1',
    title: 'Plan: Prepare a safe execution plan', description: 'Plan the next engineering milestone.',
  }, {
    generate: async options => {
      captured = options;
      return { text: output('Plan: Prepare a safe execution plan'), provider: 'local', model: 'test-model' };
    },
  });
  assert.equal(result.taskId, 'task-1');
  assert.equal(result.executionId, 'exec-1');
  assert.equal(result.provider, 'local');
  assert.match(String(captured && (captured as { systemInstruction?: string }).systemInstruction), /Do not browse/);
  const configuration = (captured as { configuration: { google?: unknown; openai?: unknown; anthropic?: unknown } }).configuration;
  assert.equal(configuration.google, undefined);
  assert.equal(configuration.openai, undefined);
  assert.equal(configuration.anthropic, undefined);
  assert.match(result.deliverableOutput, /## Verification plan/);
});

test('independent contract verifier accepts a complete plan for the exact running objective', async () => {
  const title = 'Plan: Prepare a safe execution plan';
  const result = await executeBrainAnalysis({
    ownerUid: 'owner-1', taskId: 'task-1', executionId: 'exec-1', title,
    description: 'Plan the next engineering milestone.',
  }, {
    generate: async () => ({ text: output(title), provider: 'local', model: 'test-model' }),
  });
  const verified = verifyBrainAnalysis(state(title), result, 'task-1', 'exec-1');
  assert.equal(verified?.status, 'passed');
  assert.equal(verified?.verifierId, 'brain-analysis-contract-verifier-v1');
  assert.equal(verified?.criteriaResults.length, 5);
});

test('verifier rejects missing sections, mismatched task identity, stale task state and execution claims', async () => {
  const title = 'Plan: Prepare a safe execution plan';
  const result = await executeBrainAnalysis({
    ownerUid: 'owner-1', taskId: 'task-1', executionId: 'exec-1', title,
    description: 'Plan the next engineering milestone.',
  }, {
    generate: async () => ({ text: output(title), provider: 'local', model: 'test-model' }),
  });
  assert.equal(verifyBrainAnalysis(state(title), { ...result, deliverableOutput: result.deliverableOutput.replace('## Verification plan', '## Later') }, 'task-1', 'exec-1'), null);
  assert.equal(verifyBrainAnalysis(state(title), result, 'task-other', 'exec-1'), null);
  assert.equal(verifyBrainAnalysis({ tasks: [{ id: 'task-1', title, description: 'Changed after execution', status: 'running' }] }, result, 'task-1', 'exec-1'), null);
  assert.equal(verifyBrainAnalysis({ tasks: [{ id: 'task-1', title, status: 'queued' }] }, result, 'task-1', 'exec-1'), null);
  assert.equal(verifyBrainAnalysis(state(title), { ...result, deliverableOutput: result.deliverableOutput + '\nJerry has already deployed this.' }, 'task-1', 'exec-1'), null);
  assert.equal(verifyBrainAnalysis(state(title), { ...result, deliverableOutput: result.deliverableOutput + '\\nJerry deployed this.' }, 'task-1', 'exec-1'), null);
  assert.equal(verifyBrainAnalysis(state(title), { ...result, deliverableOutput: result.deliverableOutput + '\\nWe have already implemented this.' }, 'task-1', 'exec-1'), null);
});

test('executor rejects invalid or oversized owner objective input before provider invocation', async () => {
  let called = false;
  await assert.rejects(() => executeBrainAnalysis({
    ownerUid: '', taskId: 'task-1', executionId: 'exec-1', title: 'OK', description: 'A valid description',
  }, { generate: async () => { called = true; return { text: '', provider: 'local', model: 'x' }; } }), /valid owner-scoped objective brief/);
  assert.equal(called, false);
});
