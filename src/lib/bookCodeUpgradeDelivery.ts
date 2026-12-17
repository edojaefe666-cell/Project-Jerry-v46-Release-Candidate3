import { createHash, timingSafeEqual } from 'node:crypto';
import type { IsolatedTestResult } from './isolatedSelfUpgradeRunner.ts';

export type BookPatchDeliveryStatus = 'blocked' | 'prepared_for_owner_review';

export interface BookPatchDeliveryInput {
  deliveryId: string;
  proposalId: string;
  proposalDigest: string;
  approvedProposalDigest: string;
  ownerDecision: 'pending_owner_approval' | 'owner_approved_for_code_review' | 'owner_rejected';
  source: string;
  testCode: string;
  patch: string;
  language: string;
  isolatedTest: IsolatedTestResult;
  independentSecurityAudit: 'pending' | 'passed' | 'failed';
  createdAt: string;
}

export interface BookPatchDelivery {
  schemaVersion: 1;
  id: string;
  proposalId: string;
  proposalDigest: string;
  status: BookPatchDeliveryStatus;
  requiresOwnerApproval: true;
  applied: false;
  deployed: false;
  sourceSha256: string;
  testSha256: string;
  patchSha256: string;
  verificationDigest: string;
  runnerRequestId: string;
  testDurationMs: number;
  language: string;
  patch: string;
  createdAt: string;
  blockers: string[];
}

const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

function validDigest(value: string): boolean {
  return /^[a-f0-9]{64}$/.test(value);
}

function constantTimeEqual(left: string, right: string): boolean {
  if (!validDigest(left) || !validDigest(right)) return false;
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

/**
 * Prepare a hash-bound patch handoff from a book proposal.
 *
 * This function does not execute code, write repository files, create commits,
 * merge, deploy, or spend money. A signed pass from the isolated runner is
 * necessary but not sufficient: an independent security audit must also pass.
 * The result is still only a review artifact and never an authorization to apply.
 */
export function prepareBookPatchDelivery(input: BookPatchDeliveryInput): BookPatchDelivery {
  const blockers: string[] = [];
  if (!input.deliveryId.trim() || !input.proposalId.trim()) blockers.push('Delivery and proposal identifiers are required.');
  if (!validDigest(input.proposalDigest) || !validDigest(input.approvedProposalDigest) ||
      !constantTimeEqual(input.proposalDigest, input.approvedProposalDigest)) {
    blockers.push('The approved proposal digest does not match the exact proposal being delivered.');
  }
  if (input.ownerDecision !== 'owner_approved_for_code_review') {
    blockers.push('The owner has not approved this exact proposal for code review.');
  }
  if (typeof input.source !== 'string' || !input.source.length || Buffer.byteLength(input.source, 'utf8') > 256_000) {
    blockers.push('Source must be non-empty and no larger than 256 KB.');
  }
  if (typeof input.testCode !== 'string' || !input.testCode.length || Buffer.byteLength(input.testCode, 'utf8') > 256_000) {
    blockers.push('Test code must be non-empty and no larger than 256 KB.');
  }
  if (typeof input.patch !== 'string' || !input.patch.trim() || Buffer.byteLength(input.patch, 'utf8') > 256_000) {
    blockers.push('Patch must be non-empty and no larger than 256 KB.');
  }
  if (!input.language.trim() || input.language.length > 40) blockers.push('A supported language identifier is required.');
  if (input.isolatedTest.status !== 'passed' || !input.isolatedTest.requestId ||
      !Number.isFinite(input.isolatedTest.durationMs) || (input.isolatedTest.durationMs ?? -1) < 0 ||
      (input.isolatedTest.durationMs ?? Infinity) > 15_000) {
    blockers.push('A verified, successful isolated test-runner result is required.');
  }
  if (input.independentSecurityAudit !== 'passed') {
    blockers.push('An independent security audit must pass before patch delivery.');
  }
  const timestamp = Date.parse(input.createdAt);
  if (!Number.isFinite(timestamp)) blockers.push('A valid creation timestamp is required.');

  const sourceSha256 = typeof input.source === 'string' ? sha256(input.source) : sha256('');
  const testSha256 = typeof input.testCode === 'string' ? sha256(input.testCode) : sha256('');
  const patchSha256 = typeof input.patch === 'string' ? sha256(input.patch) : sha256('');
  const verificationDigest = sha256([
    'jerry-book-patch-delivery-v1',
    input.proposalId,
    input.proposalDigest,
    sourceSha256,
    testSha256,
    patchSha256,
    input.isolatedTest.requestId ?? '',
  ].join('\\n'));

  return {
    schemaVersion: 1,
    id: input.deliveryId,
    proposalId: input.proposalId,
    proposalDigest: input.proposalDigest,
    status: blockers.length ? 'blocked' : 'prepared_for_owner_review',
    requiresOwnerApproval: true,
    applied: false,
    deployed: false,
    sourceSha256,
    testSha256,
    patchSha256,
    verificationDigest,
    runnerRequestId: input.isolatedTest.requestId ?? '',
    testDurationMs: input.isolatedTest.durationMs ?? 0,
    language: input.language,
    patch: input.patch,
    createdAt: input.createdAt,
    blockers,
  };
}

/** Detect changed source, tests, patch, proposal identity or runner binding before review. */
export function bookPatchDeliveryIntegrityMatches(
  delivery: BookPatchDelivery,
  input: Pick<BookPatchDeliveryInput, 'proposalId' | 'proposalDigest' | 'source' | 'testCode' | 'patch' | 'isolatedTest'>,
): boolean {
  if (!delivery || delivery.schemaVersion !== 1 || delivery.status !== 'prepared_for_owner_review' ||
      delivery.applied !== false || delivery.deployed !== false ||
      delivery.proposalId !== input.proposalId || delivery.proposalDigest !== input.proposalDigest ||
      !input.isolatedTest.requestId || delivery.runnerRequestId !== input.isolatedTest.requestId ||
      input.isolatedTest.status !== 'passed') return false;
  const sourceSha256 = sha256(input.source);
  const testSha256 = sha256(input.testCode);
  const patchSha256 = sha256(input.patch);
  const verificationDigest = sha256([
    'jerry-book-patch-delivery-v1',
    input.proposalId,
    input.proposalDigest,
    sourceSha256,
    testSha256,
    patchSha256,
    input.isolatedTest.requestId,
  ].join('\\n'));
  return constantTimeEqual(delivery.sourceSha256, sourceSha256) &&
    constantTimeEqual(delivery.testSha256, testSha256) &&
    constantTimeEqual(delivery.patchSha256, patchSha256) &&
    constantTimeEqual(delivery.verificationDigest, verificationDigest);
}
