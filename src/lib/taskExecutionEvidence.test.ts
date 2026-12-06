import test from 'node:test';
import assert from 'node:assert/strict';
import { hashTaskArtifact, signTaskExecutionEvidence, verifyTaskExecutionEvidence, verifyTaskArtifactPayload } from './taskExecutionEvidence.ts';

const secret = 'test-only-task-evidence-secret-with-32-plus-characters';
const output = 'A reproducible task artifact.';
const base = {
  ownerUid: 'owner-123',
  taskId: 'task-123',
  executionId: 'exec-123456',
  adapterId: 'jerry.research',
  adapterVersion: 'v1',
  operationId: 'op-123456',
  artifactSha256: hashTaskArtifact('artifact bytes'),
  outputSha256: hashTaskArtifact(output),
  startedAt: '2026-12-06T00:00:00.000Z',
  completedAt: '2026-12-06T00:01:00.000Z',
};

test('accepts signed evidence bound to owner, task, execution and output', () => {
  const receipt = signTaskExecutionEvidence(base, secret);
  assert.equal(verifyTaskExecutionEvidence(receipt, base.executionId, base.ownerUid, base.taskId, output, secret, ['jerry.research']), true);
});

test('rejects missing secret, unapproved adapter, or mismatched owner and task', () => {
  const receipt = signTaskExecutionEvidence(base, secret);
  assert.equal(verifyTaskExecutionEvidence(receipt, base.executionId, base.ownerUid, base.taskId, output, undefined, ['jerry.research']), false);
  assert.equal(verifyTaskExecutionEvidence(receipt, base.executionId, base.ownerUid, base.taskId, output, secret), false);
  assert.equal(verifyTaskExecutionEvidence(receipt, base.executionId, 'other-owner', base.taskId, output, secret, ['jerry.research']), false);
  assert.equal(verifyTaskExecutionEvidence(receipt, base.executionId, base.ownerUid, 'other-task', output, secret, ['jerry.research']), false);
  assert.throws(() => signTaskExecutionEvidence(base, 'short'));
});

test('rejects receipt replayed against another execution or altered output', () => {
  const receipt = signTaskExecutionEvidence(base, secret);
  assert.equal(verifyTaskExecutionEvidence(receipt, 'exec-other', base.ownerUid, base.taskId, output, secret, ['jerry.research']), false);
  assert.equal(verifyTaskExecutionEvidence(receipt, base.executionId, base.ownerUid, base.taskId, 'altered output', secret, ['jerry.research']), false);
});

test('rejects tampered metadata and invalid time order', () => {
  const receipt = signTaskExecutionEvidence(base, secret);
  assert.equal(verifyTaskExecutionEvidence({ ...receipt, operationId: 'op-tampered' }, base.executionId, base.ownerUid, base.taskId, output, secret, ['jerry.research']), false);
  const reversed = signTaskExecutionEvidence({ ...base, completedAt: '2026-12-05T23:59:00.000Z' }, secret);
  assert.equal(verifyTaskExecutionEvidence(reversed, base.executionId, base.ownerUid, base.taskId, output, secret, ['jerry.research']), false);
});

test('durable artifact payload must match the signed SHA-256 digest and size bound', () => {
  const payload = JSON.stringify([{ title: 'Source', url: 'https://example.org' }]);
  const digest = hashTaskArtifact(payload);
  assert.equal(verifyTaskArtifactPayload(payload, digest), true);
  assert.equal(verifyTaskArtifactPayload(payload + 'tampered', digest), false);
  assert.equal(verifyTaskArtifactPayload(payload, digest, 2), false);
  assert.equal(verifyTaskArtifactPayload('', digest), false);
});
