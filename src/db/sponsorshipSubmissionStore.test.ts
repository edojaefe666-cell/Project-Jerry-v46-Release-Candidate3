import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import {
  createPendingSponsorshipSubmission,
  SponsorshipSubmissionError,
} from './sponsorshipSubmissionStore.ts';

const input = {
  ownerUid: 'firebase-owner-uid',
  ownerEmail: 'owner@example.invalid',
  sponsorName: 'Example Sponsor',
  amount: '2500',
  currencyCode: 'USD',
  purpose: 'Research and development support',
  terms: { deliverable: 'Research report', schedule: { months: 3, start: '2027-01-01' } },
  evidenceObjectId: 'owner-evidence-object',
  idempotencyKey: 'sponsorship-offer-001',
};

function fakePool(options: {
  inserted?: boolean;
  existingHash?: string | null;
  legacyMismatch?: boolean;
  stopError?: Error;
  auditError?: Error;
  evidenceMissing?: boolean;
  missingUser?: boolean;
} = {}) {
  const calls: string[] = [];
  const row = {
    id: 'submission-1',
    sponsor_name: 'Example Sponsor',
    amount: '2500.0000',
    currency_code: 'USD',
    purpose: 'Research and development support',
    terms_json: options.legacyMismatch ? { different: true } : { deliverable: 'Research report', schedule: { months: 3, start: '2027-01-01' } },
    evidence_object_id: 'owner-evidence-object',
    status: 'pending',
    created_at: new Date('2026-12-17T12:00:00.000Z'),
    payload_hash: options.existingHash !== undefined ? options.existingHash : 'hash-not-used',
  };
  const client = {
    async query(sql: string) {
      calls.push(sql.trim().split(/\s+/).slice(0, 5).join(' '));
      if (sql.includes('jerry_acquire_execution_lease') && options.stopError) throw options.stopError;
      if (sql.startsWith('SELECT id FROM users WHERE uid=$1')) return { rows: options.missingUser ? [] : [{ id: 42 }] };
      if (sql.startsWith('INSERT INTO users')) return { rows: [{ id: 42 }] };
      if (sql.startsWith('SELECT id FROM storage_objects')) return { rows: options.evidenceMissing ? [] : [{ id: input.evidenceObjectId }] };
      if (sql.includes('INSERT INTO jerry_sponsorship_submissions')) {
        return { rows: options.inserted === false ? [] : [row] };
      }
      if (sql.includes('FROM jerry_sponsorship_submissions') && sql.includes('idempotency_key=$2')) {
        return { rows: [{ ...row, payload_hash: options.existingHash }] };
      }
      return { rows: [] };
    },
    release() { calls.push('RELEASE'); },
  };
  const pool = { connect: async () => client } as unknown as Pool;
  const audit = async () => {
    calls.push('AUDIT');
    if (options.auditError) throw options.auditError;
  };
  return { pool, calls, audit };
}

test('creates a pending submission with STOP lease and audit in one transaction', async () => {
  const fake = fakePool();
  const result = await createPendingSponsorshipSubmission(input, {
    pool: fake.pool,
    appendAudit: fake.audit,
  });
  assert.equal(result.replayed, false);
  assert.equal(result.submission.status, 'pending');
  assert.equal(result.submission.amount, '2500.0000');
  assert.ok(fake.calls[0] === 'BEGIN');
  assert.ok(fake.calls.some(call => call.includes('jerry_acquire_execution_lease')));
  assert.ok(fake.calls.indexOf('AUDIT') > fake.calls.findIndex(call => call.includes('INSERT INTO jerry_sponsorship_submissions')));
  assert.ok(fake.calls.includes('COMMIT'));
  assert.equal(fake.calls.at(-1), 'RELEASE');
});

test('same idempotency key and same payload returns the original pending record without another audit', async () => {
  // The fake reports the exact payload hash from the same canonical input.
  const first = fakePool();
  const created = await createPendingSponsorshipSubmission(input, {
    pool: first.pool,
    appendAudit: first.audit,
  });
  const replayFake = fakePool({ inserted: false, existingHash: (await import('node:crypto')).createHash('sha256')
    .update(JSON.stringify({
      sponsorName: 'Example Sponsor',
      amount: '2500.0000',
      currencyCode: 'USD',
      purpose: 'Research and development support',
      terms: { deliverable: 'Research report', schedule: { months: 3, start: '2027-01-01' } },
      evidenceObjectId: 'owner-evidence-object',
    })).digest('hex') });
  const replay = await createPendingSponsorshipSubmission(input, {
    pool: replayFake.pool,
    appendAudit: replayFake.audit,
  });
  assert.equal(created.submission.id, replay.submission.id);
  assert.equal(replay.replayed, true);
  assert.equal(replayFake.calls.includes('AUDIT'), false);
  assert.equal(replayFake.calls.includes('COMMIT'), true);
});

test('rejects a legacy unhashed row when its persisted payload does not exactly match', async () => {
  const fake = fakePool({ inserted: false, existingHash: null, legacyMismatch: true });
  await assert.rejects(
    createPendingSponsorshipSubmission(input, { pool: fake.pool, appendAudit: fake.audit }),
    (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 409,
  );
  assert.ok(fake.calls.includes('ROLLBACK'));
});

test('accepts an unhashed legacy row only when every persisted payload field matches', async () => {
  const fake = fakePool({ inserted: false, existingHash: null });
  const result = await createPendingSponsorshipSubmission(input, {
    pool: fake.pool,
    appendAudit: fake.audit,
  });
  assert.equal(result.replayed, true);
  assert.equal(fake.calls.includes('AUDIT'), false);
  assert.equal(fake.calls.includes('COMMIT'), true);
});

test('rolls back the submission transaction if the shared audit append fails', async () => {
  const fake = fakePool({ auditError: new Error('audit unavailable') });
  await assert.rejects(
    createPendingSponsorshipSubmission(input, { pool: fake.pool, appendAudit: fake.audit }),
    /audit unavailable/,
  );
  assert.ok(fake.calls.includes('ROLLBACK'));
  assert.equal(fake.calls.includes('COMMIT'), false);
  assert.equal(fake.calls.at(-1), 'RELEASE');
});

test('fails closed and rolls back when the shared STOP lease cannot be acquired', async () => {
  const fake = fakePool({ stopError: new Error('Jerry shared emergency stop is engaged.') });
  await assert.rejects(
    createPendingSponsorshipSubmission(input, { pool: fake.pool, appendAudit: fake.audit }),
    /emergency stop is engaged/,
  );
  assert.ok(fake.calls.includes('ROLLBACK'));
  assert.equal(fake.calls.some(call => call.startsWith('INSERT INTO jerry_sponsorship_submissions')), false);
});


test('rejects a changed payload under an existing idempotency key', async () => {
  const fake = fakePool({ inserted: false, existingHash: '0'.repeat(64) });
  await assert.rejects(
    createPendingSponsorshipSubmission(input, { pool: fake.pool, appendAudit: fake.audit }),
    (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 409,
  );
  assert.ok(fake.calls.includes('ROLLBACK'));
  assert.equal(fake.calls.includes('AUDIT'), false);
});

test('rejects evidence that is not owned by the authenticated Jerry user', async () => {
  const fake = fakePool({ evidenceMissing: true });
  await assert.rejects(
    createPendingSponsorshipSubmission(input, { pool: fake.pool, appendAudit: fake.audit }),
    (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 404,
  );
  assert.ok(fake.calls.includes('ROLLBACK'));
  assert.equal(fake.calls.some(call => call.includes('INSERT INTO jerry_sponsorship_submissions')), false);
});

test('validates decimal amount strings without JavaScript floating-point conversion', async () => {
  const fake = fakePool();
  await assert.rejects(
    createPendingSponsorshipSubmission({ ...input, amount: 0.1 }, {
      pool: fake.pool,
      appendAudit: fake.audit,
    }),
    (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 400,
  );
  assert.equal(fake.calls.length, 0);
});

test('creates a missing Jerry owner only with a valid account email', async () => {
  const fake = fakePool({ missingUser: true });
  const result = await createPendingSponsorshipSubmission(input, {
    pool: fake.pool,
    appendAudit: fake.audit,
  });
  assert.equal(result.replayed, false);
  assert.ok(fake.calls.some(call => call.startsWith('INSERT INTO users')));
});

test('rejects an invalid account email before creating a missing Jerry owner', async () => {
  const fake = fakePool({ missingUser: true });
  await assert.rejects(
    createPendingSponsorshipSubmission({ ...input, ownerEmail: 'not-an-email' }, {
      pool: fake.pool,
      appendAudit: fake.audit,
    }),
    (error: unknown) => error instanceof SponsorshipSubmissionError && error.statusCode === 400,
  );
  assert.equal(fake.calls.some(call => call.startsWith('INSERT INTO users')), false);
});
