import test from 'node:test';
import assert from 'node:assert/strict';
import { hashTaskArtifact, signTaskExecutionEvidence, verifyTaskExecutionEvidence, verifyTaskArtifactPayload, verifyStoredTaskExecutionResult } from './taskExecutionEvidence.ts';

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


function storedResult() {
  const artifactPayload = JSON.stringify({ schemaVersion: 1, sources: [{ url: 'https://example.org' }] });
  const evidence = signTaskExecutionEvidence({
    ...base,
    artifactSha256: hashTaskArtifact(artifactPayload),
  }, secret);
  return { deliverableOutput: output, artifactPayload, projectedRevenueUsd: 0, evidence };
}

test('verifies complete stored evidence and its durable artifact bytes on readback', () => {
  const result = storedResult();
  assert.equal(verifyStoredTaskExecutionResult(result, base.executionId, base.ownerUid, base.taskId, secret, ['jerry.research']), true);
});

test('rejects altered stored artifact, digest and output', () => {
  const result = storedResult();
  assert.equal(verifyStoredTaskExecutionResult({ ...result, artifactPayload: result.artifactPayload + 'x' }, base.executionId, base.ownerUid, base.taskId, secret, ['jerry.research']), false);
  assert.equal(verifyStoredTaskExecutionResult({ ...result, evidence: { ...result.evidence, artifactSha256: '0'.repeat(64) } }, base.executionId, base.ownerUid, base.taskId, secret, ['jerry.research']), false);
  assert.equal(verifyStoredTaskExecutionResult({ ...result, deliverableOutput: 'changed output' }, base.executionId, base.ownerUid, base.taskId, secret, ['jerry.research']), false);
});

test('rejects receipt tampering and cross-owner, task or execution replay', () => {
  const result = storedResult();
  assert.equal(verifyStoredTaskExecutionResult({ ...result, evidence: { ...result.evidence, operationId: 'op-altered' } }, base.executionId, base.ownerUid, base.taskId, secret, ['jerry.research']), false);
  assert.equal(verifyStoredTaskExecutionResult(result, base.executionId, 'other-owner', base.taskId, secret, ['jerry.research']), false);
  assert.equal(verifyStoredTaskExecutionResult(result, base.executionId, base.ownerUid, 'other-task', secret, ['jerry.research']), false);
  assert.equal(verifyStoredTaskExecutionResult(result, 'exec-other', base.ownerUid, base.taskId, secret, ['jerry.research']), false);
});

test('rejects malformed receipts, missing signing configuration and future-dated evidence', () => {
  const result = storedResult();
  assert.equal(verifyStoredTaskExecutionResult({ ...result, evidence: { ...result.evidence, signature: 'not-a-digest' } }, base.executionId, base.ownerUid, base.taskId, secret, ['jerry.research']), false);
  assert.equal(verifyStoredTaskExecutionResult(result, base.executionId, base.ownerUid, base.taskId, undefined, ['jerry.research']), false);
  const future = signTaskExecutionEvidence({ ...base, startedAt: '2999-01-01T00:00:00.000Z', completedAt: '2999-01-01T00:01:00.000Z' }, secret);
  assert.equal(verifyTaskExecutionEvidence(future, base.executionId, base.ownerUid, base.taskId, output, secret, ['jerry.research']), false);
  assert.equal(verifyStoredTaskExecutionResult(null, base.executionId, base.ownerUid, base.taskId, secret, ['jerry.research']), false);
});
