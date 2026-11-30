import test from 'node:test';
import assert from 'node:assert/strict';
import { createSelfUpgradeIntegrity, selfUpgradeIntegrityMatches, isSelfUpgradeApprovalReady } from './selfUpgradeIntegrity.ts';

test('binds verification to exact source and exact tests', () => {
  const source = 'export const answer = 42;';
  const tests = 'if (answer !== 42) throw new Error("wrong");';
  const integrity = createSelfUpgradeIntegrity(source, tests);
  assert.equal(selfUpgradeIntegrityMatches(source, tests, integrity), true);
  assert.equal(selfUpgradeIntegrityMatches(source + '\n', tests, integrity), false);
  assert.equal(selfUpgradeIntegrityMatches(source, tests + '\n', integrity), false);
});

test('rejects missing, malformed and oversized integrity material', () => {
  assert.equal(selfUpgradeIntegrityMatches('x', 'y', null), false);
  assert.equal(selfUpgradeIntegrityMatches('x', 'y', { sourceSha256: 'bad', testSha256: 'bad', verificationDigest: 'bad' }), false);
  assert.throws(() => createSelfUpgradeIntegrity('', 'test'), /non-empty/);
  assert.throws(() => createSelfUpgradeIntegrity('x'.repeat(256_001), 'test'), /256 KB/);
});

test('verification digest cannot be replayed with a different source/test pair', () => {
  const integrity = createSelfUpgradeIntegrity('source A', 'tests A');
  assert.equal(selfUpgradeIntegrityMatches('source B', 'tests A', integrity), false);
  assert.equal(selfUpgradeIntegrityMatches('source A', 'tests B', integrity), false);
});

test('owner approval is blocked unless security, isolated tests, timestamp and exact digests all pass', () => {
  const source = 'const feature = true;';
  const testCode = 'if (!feature) throw new Error("failed");';
  const integrity = createSelfUpgradeIntegrity(source, testCode);
  const base = {
    code: source, testCode, securityAuditPassed: true as const,
    testStatus: 'passed' as const, verifiedAt: '2026-11-29T15:00:00.000Z',
    ...integrity,
  };
  assert.equal(isSelfUpgradeApprovalReady(base), true);
  assert.equal(isSelfUpgradeApprovalReady({ ...base, securityAuditPassed: false }), false);
  assert.equal(isSelfUpgradeApprovalReady({ ...base, testStatus: 'pending' }), false);
  assert.equal(isSelfUpgradeApprovalReady({ ...base, verifiedAt: undefined }), false);
  assert.equal(isSelfUpgradeApprovalReady({ ...base, code: source + ' ' }), false);
});
