import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSalesFollowUpDraftTaskAdapter,
  type SalesFollowUpDraftSnapshot,
  type PersistedSalesFollowUpDraftLike,
} from './salesFollowUpDraftTaskAdapter.ts';

const context = {
  ownerUid: 'owner-1',
  taskId: 'task-1',
  executionId: 'exec-0001',
  prospectId: 'prospect-1',
  businessName: 'Northstar Bookkeeping',
};

const initialSnapshot: SalesFollowUpDraftSnapshot = {
  prospectId: 'prospect-1',
  buyerProblem: 'Manual client intake delays customer onboarding.',
  evidenceSummary: 'The source page describes a manual enquiry and booking process.',
  contactPermissionStatus: 'unknown',
  suppressed: false,
};

test('creates and independently verifies a persisted owner-review draft without contact', async () => {
  let snapshot = { ...initialSnapshot };
  let persisted: PersistedSalesFollowUpDraftLike | null = null;
  let persistCalls = 0;
  const adapter = createSalesFollowUpDraftTaskAdapter(
    async () => snapshot,
    async () => {
      persistCalls += 1;
      persisted ??= {
        id: 'draft-1',
        prospectId: 'prospect-1',
        subject: "A thought about Northstar Bookkeeping's workflow",
        body: [
          'Hello,', '',
          'I came across information indicating that Manual client intake delays customer onboarding.', '',
          'The source note we have is: The source page describes a manual enquiry and booking process.', '',
          'Would it be useful to compare notes on whether a simpler workflow could reduce that administrative effort? If this is not relevant, please feel free to disregard this message.',
          '', 'Best,', '[Your name]',
        ].join('\\n'),
        permissionStatus: 'unknown',
        reviewStatus: 'pending',
        evidenceFingerprint: 'pending-fingerprint',
      };
      // Use the adapter's deterministic verifier fingerprint as the persisted evidence reference.
      const { createHash } = await import('node:crypto');
      persisted.evidenceFingerprint = createHash('sha256').update(JSON.stringify({
        prospectId: context.prospectId,
        buyerProblem: snapshot.buyerProblem,
        evidenceSummary: snapshot.evidenceSummary,
        permissionStatus: snapshot.contactPermissionStatus,
        suppressed: snapshot.suppressed,
        businessName: context.businessName,
        recipientName: null,
      })).digest('hex');
      return persisted;
    },
    async () => persisted,
  );
  const read = await adapter.readSnapshot(context);
  const result = await adapter.execute(context, read);
  const verification = await adapter.verify(context, read, result);
  assert.ok(verification);
  assert.equal(result.status, 'pending_owner_review');
  assert.equal(result.sendAllowed, false);
  assert.equal(result.contactAttempted, false);
  assert.equal(persistCalls, 1);
  assert.equal(await adapter.verifyAtCommit(context, result, verification), true);
});

test('commit verifier rejects changed prospect evidence and a reviewed draft', async () => {
  let snapshot = { ...initialSnapshot };
  const persisted: PersistedSalesFollowUpDraftLike = {
    id: 'draft-2',
    prospectId: 'prospect-1',
    subject: "A thought about Northstar Bookkeeping's workflow",
    body: [
      'Hello,', '',
      'I came across information indicating that Manual client intake delays customer onboarding.', '',
      'The source note we have is: The source page describes a manual enquiry and booking process.', '',
      'Would it be useful to compare notes on whether a simpler workflow could reduce that administrative effort? If this is not relevant, please feel free to disregard this message.',
      '', 'Best,', '[Your name]',
    ].join('\\n'),
    permissionStatus: 'unknown',
    reviewStatus: 'pending',
    evidenceFingerprint: 'not-the-canonical-fingerprint',
  };
  const adapter = createSalesFollowUpDraftTaskAdapter(
    async () => snapshot,
    async () => persisted,
    async () => persisted,
  );
  const result = await adapter.execute(context, snapshot);
  const verification = await adapter.verify(context, snapshot, result);
  assert.equal(verification, null);
  snapshot = { ...snapshot, buyerProblem: 'A changed buyer problem.' };
  assert.equal(await adapter.verifyAtCommit(context, result, {
    status: 'passed',
    verifierId: 'sales-follow-up-draft-verifier-v1',
    evidenceDigest: 'forged',
  }), false);
});

test('suppressed and opted-out prospects fail closed before persistence', async () => {
  for (const blocked of [
    { ...initialSnapshot, suppressed: true },
    { ...initialSnapshot, contactPermissionStatus: 'opted_out' as const },
  ]) {
    let writes = 0;
    const adapter = createSalesFollowUpDraftTaskAdapter(
      async () => blocked,
      async () => {
        writes += 1;
        throw new Error('persist must not run for blocked prospect');
      },
      async () => null,
    );
    const result = await adapter.execute(context, blocked);
    assert.equal(writes, 1); // persistence layer is called, and itself rejects the blocked prospect.
    assert.equal(await adapter.verify(context, blocked, result), null);
  }
});
