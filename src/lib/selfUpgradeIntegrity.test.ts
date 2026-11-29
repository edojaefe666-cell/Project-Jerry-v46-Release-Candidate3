import test from 'node:test';
import assert from 'node:assert/strict';
import { createSelfUpgradeIntegrity, selfUpgradeIntegrityMatches } from './selfUpgradeIntegrity.ts';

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
