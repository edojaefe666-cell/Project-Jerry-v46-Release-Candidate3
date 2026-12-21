import test from 'node:test';
import assert from 'node:assert/strict';
import { activateOwnerWorkforceAgent, revokeOwnerWorkforceAgent } from './workforceActivationStore.ts';

const inertConnect = async () => {
  throw new Error('Database connection must not be requested by rejected input.');
};

test('activation rejects missing authenticated owner before touching the database', async () => {
  await assert.rejects(
    activateOwnerWorkforceAgent('', {
      agentId: 'agent-1', approvalId: 'approval-1',
      capabilityVerificationIds: ['verification-1'], stopEpoch: 1,
    }, 'a'.repeat(40), inertConnect),
    /authenticated owner UID/i,
  );
});

test('activation rejects duplicate or missing capability evidence before touching the database', async () => {
  const base = { agentId: 'agent-1', approvalId: 'approval-1', stopEpoch: 1 };
  await assert.rejects(
    activateOwnerWorkforceAgent('owner-1', {
      ...base, capabilityVerificationIds: ['verification-1', 'verification-1'],
    }, 'a'.repeat(40), inertConnect),
    /must be unique/i,
  );
  await assert.rejects(
    activateOwnerWorkforceAgent('owner-1', {
      ...base, capabilityVerificationIds: [],
    }, 'a'.repeat(40), inertConnect),
    /Between one and 32/i,
  );
});

test('activation rejects stale or malformed STOP epochs and missing verifier secrets before touching the database', async () => {
  const input = { agentId: 'agent-1', approvalId: 'approval-1', capabilityVerificationIds: ['verification-1'], stopEpoch: 0 };
  await assert.rejects(
    activateOwnerWorkforceAgent('owner-1', input, 'a'.repeat(40), inertConnect),
    /positive confirmed STOP epoch/i,
  );
  await assert.rejects(
    activateOwnerWorkforceAgent('owner-1', { ...input, stopEpoch: 1 }, 'short', inertConnect),
    /verifier is unavailable/i,
  );
});

test('revocation requires an authenticated owner and meaningful reason before touching the database', async () => {
  await assert.rejects(
    revokeOwnerWorkforceAgent('', { agentId: 'agent-1', reason: 'revoke this' }, inertConnect),
    /authenticated owner UID/i,
  );
  await assert.rejects(
    revokeOwnerWorkforceAgent('owner-1', { agentId: 'agent-1', reason: 'no' }, inertConnect),
    /meaningful revocation reason/i,
  );
});
