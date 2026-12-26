import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createIncomeOpportunityReviewAdapter,
  type IncomeOpportunityReviewSnapshot,
} from './incomeOpportunityReviewAdapter.ts';
import type { IncomeOpportunityCandidate } from './incomeOpportunityChannels.ts';

const candidate: IncomeOpportunityCandidate = {
  title: 'SME automation contract',
  channel: 'contract_and_procurement',
  sourceUrl: 'https://buyer.example/opportunity/123',
  sourceTitle: 'Official buyer portal',
  sourceTrust: 'unknown',
  discoveredAt: '2026-12-26T10:00:00.000Z',
  eligibleCountries: ['NG'],
  upfrontFeeUsd: 0,
  estimatedGrossUsd: 500,
  estimatedDirectCostUsd: 50,
  estimatedHours: 10,
  evidence: ['Official listing retained in source capture.'],
  buyerOrProvider: 'Example buyer',
  payoutTermsKnown: false,
  applicationOrContactRequired: true,
};
const original: IncomeOpportunityReviewSnapshot = {
  ownerUid: 'owner-1',
  applicantCountry: 'NG',
  capturedAt: '2026-12-26T10:00:00.000Z',
  candidates: [candidate],
};
const context = { ownerUid: 'owner-1', taskId: 'task-1', executionId: 'exec-1' };

test('adapter reads canonical snapshot and returns owner-review-only deterministic assessment', async () => {
  const adapter = createIncomeOpportunityReviewAdapter(async () => original);
  const snapshot = await adapter.readSnapshot(context);
  const result = await adapter.execute(context, snapshot);
  const verification = await adapter.verify(context, snapshot, result);
  assert.ok(verification);
  assert.equal(result.ownerUid, 'owner-1');
  assert.equal(result.summary.total, 1);
  assert.equal(result.summary.requiresOwnerAuthorization, 1);
  assert.equal(result.assessments[0].executionBoundary, 'owner_authorization_required');
  assert.equal(verification.status, 'passed');
});

test('commit verifier re-reads canonical snapshot and rejects stale evidence', async () => {
  let current = original;
  const adapter = createIncomeOpportunityReviewAdapter(async () => current);
  const snapshot = await adapter.readSnapshot(context);
  const result = await adapter.execute(context, snapshot);
  const verification = await adapter.verify(context, snapshot, result);
  assert.ok(verification);
  current = { ...original, capturedAt: '2026-12-26T11:00:00.000Z' };
  assert.equal(await adapter.verifyAtCommit(context, result, verification), false);
});

test('adapter rejects cross-owner snapshots and forged result identity', async () => {
  const adapter = createIncomeOpportunityReviewAdapter(async () => ({ ...original, ownerUid: 'owner-2' }));
  const snapshot = await adapter.readSnapshot(context);
  await assert.rejects(() => adapter.execute(context, snapshot), /OWNER_MISMATCH/);
  const good = createIncomeOpportunityReviewAdapter(async () => original);
  const validSnapshot = await good.readSnapshot(context);
  const result = await good.execute(context, validSnapshot);
  const verification = await good.verify(context, validSnapshot, result);
  assert.ok(verification);
  assert.equal(await good.verifyAtCommit(context, { ...result, ownerUid: 'owner-2' }, verification), false);
});
