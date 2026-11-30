import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  bookPatchDeliveryIntegrityMatches,
  prepareBookPatchDelivery,
} from './bookCodeUpgradeDelivery.ts';

const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
const base = {
  deliveryId: 'delivery-1',
  proposalId: 'proposal-1',
  proposalDigest: digest('exact approved proposal'),
  approvedProposalDigest: digest('exact approved proposal'),
  ownerDecision: 'owner_approved_for_code_review' as const,
  source: 'export const answer = 42;',
  testCode: 'if (answer !== 42) throw new Error("incorrect");',
  patch: 'diff --git a/src/a.ts b/src/a.ts\n+export const answer = 42;',
  language: 'typescript',
  isolatedTest: {
    status: 'passed' as const,
    requestId: 'runner-request-1',
    durationMs: 125,
    report: 'Signed attestation verified; hashes matched.',
  },
  independentSecurityAudit: 'passed' as const,
  createdAt: '2026-11-29T16:00:00.000Z',
};

test('prepares a review-only patch when exact owner approval and all gates pass', () => {
  const result = prepareBookPatchDelivery(base);
  assert.equal(result.status, 'prepared_for_owner_review');
  assert.equal(result.requiresOwnerApproval, true);
  assert.equal(result.applied, false);
  assert.equal(result.deployed, false);
  assert.deepEqual(result.blockers, []);
  assert.equal(result.sourceSha256, digest(base.source));
  assert.equal(result.testSha256, digest(base.testCode));
  assert.equal(result.patchSha256, digest(base.patch));
});

test('blocks pending or rejected owner decisions', () => {
  for (const ownerDecision of ['pending_owner_approval', 'owner_rejected'] as const) {
    const result = prepareBookPatchDelivery({ ...base, ownerDecision });
    assert.equal(result.status, 'blocked');
    assert.ok(result.blockers.some(item => item.includes('owner')));
    assert.equal(result.applied, false);
  }
});

test('blocks a stale or mismatched proposal approval digest', () => {
  const result = prepareBookPatchDelivery({ ...base, approvedProposalDigest: digest('different proposal') });
  assert.equal(result.status, 'blocked');
  assert.ok(result.blockers.some(item => item.includes('digest')));
});

test('blocks unavailable, failed, unsigned-adapter and overlong test results', () => {
  const variants = [
    { ...base.isolatedTest, status: 'unavailable' as const },
    { ...base.isolatedTest, status: 'failed' as const },
    { ...base.isolatedTest, requestId: undefined },
    { ...base.isolatedTest, durationMs: 15_001 },
  ];
  for (const isolatedTest of variants) {
    const result = prepareBookPatchDelivery({ ...base, isolatedTest });
    assert.equal(result.status, 'blocked');
    assert.ok(result.blockers.some(item => item.includes('isolated')));
  }
});

test('blocks if the independent security audit is pending or failed', () => {
  for (const independentSecurityAudit of ['pending', 'failed'] as const) {
    const result = prepareBookPatchDelivery({ ...base, independentSecurityAudit });
    assert.equal(result.status, 'blocked');
    assert.ok(result.blockers.some(item => item.includes('security audit')));
  }
});

test('blocks empty and oversized source, tests, and patches', () => {
  const cases = [
    { source: '' },
    { testCode: '' },
    { patch: '' },
    { source: 'x'.repeat(256_001) },
    { testCode: 'x'.repeat(256_001) },
    { patch: 'x'.repeat(256_001) },
  ];
  for (const change of cases) {
    const result = prepareBookPatchDelivery({ ...base, ...change });
    assert.equal(result.status, 'blocked');
  }
});

test('integrity check binds proposal, source, tests, patch and runner request', () => {
  const delivery = prepareBookPatchDelivery(base);
  assert.equal(bookPatchDeliveryIntegrityMatches(delivery, base), true);
  assert.equal(bookPatchDeliveryIntegrityMatches(delivery, { ...base, patch: base.patch + '\n// changed' }), false);
  assert.equal(bookPatchDeliveryIntegrityMatches(delivery, { ...base, source: base.source + '\n// changed' }), false);
  assert.equal(bookPatchDeliveryIntegrityMatches(delivery, { ...base, testCode: base.testCode + '\n// changed' }), false);
  assert.equal(bookPatchDeliveryIntegrityMatches(delivery, { ...base, proposalDigest: digest('different') }), false);
  assert.equal(bookPatchDeliveryIntegrityMatches(delivery, {
    ...base, isolatedTest: { ...base.isolatedTest, requestId: 'different-runner-request' },
  }), false);
});

test('integrity check refuses a delivery that is not review-ready or has been applied', () => {
  const delivery = prepareBookPatchDelivery(base);
  assert.equal(bookPatchDeliveryIntegrityMatches({ ...delivery, status: 'blocked' }, base), false);
  // Deliberately malformed runtime payloads must be rejected; cast through unknown
  // because the public type correctly fixes these safety flags to literal false.
  assert.equal(bookPatchDeliveryIntegrityMatches({ ...delivery, applied: true } as unknown as typeof delivery, base), false);
  assert.equal(bookPatchDeliveryIntegrityMatches({ ...delivery, deployed: true } as unknown as typeof delivery, base), false);
});
