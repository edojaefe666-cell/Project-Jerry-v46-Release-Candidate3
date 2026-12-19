import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const enabled = process.env.JERRY_PAYOUT_REQUEST_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';

test('payout requests reserve only posted cash and require a verified owner-bound destination', {
  skip: !enabled ? 'Set JERRY_PAYOUT_REQUEST_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async (t) => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');
  const { pool } = await import('./index.ts');
  const { getOrCreateUser } = await import('./users.ts');
  const { postJournalEntry } = await import('./journal.ts');
  const { createPayoutRequest, approvePayoutRequest } = await import('./payoutRequestStore.ts');
  const suffix = randomUUID();
  const uid = `payout-test-${suffix}`;
  const email = `payout-${suffix}@example.invalid`;
  const previous = {
    account: process.env.FLUTTERWAVE_ACCOUNT_REF,
    mode: process.env.FLUTTERWAVE_MODE,
    enabled: process.env.JERRY_FLUTTERWAVE_PAYOUT_REQUESTS_ENABLED,
  };
  process.env.FLUTTERWAVE_ACCOUNT_REF = `test-account-${suffix}`;
  process.env.FLUTTERWAVE_MODE = 'test';
  process.env.JERRY_FLUTTERWAVE_PAYOUT_REQUESTS_ENABLED = '1';
  t.after(() => {
    if (previous.account === undefined) delete process.env.FLUTTERWAVE_ACCOUNT_REF; else process.env.FLUTTERWAVE_ACCOUNT_REF = previous.account;
    if (previous.mode === undefined) delete process.env.FLUTTERWAVE_MODE; else process.env.FLUTTERWAVE_MODE = previous.mode;
    if (previous.enabled === undefined) delete process.env.JERRY_FLUTTERWAVE_PAYOUT_REQUESTS_ENABLED; else process.env.JERRY_FLUTTERWAVE_PAYOUT_REQUESTS_ENABLED = previous.enabled;
  });
  const owner = await getOrCreateUser(uid, email);
  const destinationTokenRef = `destination-${suffix}`;
  const journalKey = `payout-funding-${suffix}`;
  let journalId: string | undefined;
  t.after(async () => {
    await pool.query('DELETE FROM payout_request_events WHERE user_id=$1', [owner.id]);
    await pool.query('DELETE FROM payout_reservations WHERE user_id=$1', [owner.id]);
    await pool.query('DELETE FROM payout_requests WHERE user_id=$1', [owner.id]);
    await pool.query('DELETE FROM payout_destination_tokens WHERE user_id=$1', [owner.id]);
    if (journalId) {
      await pool.query('DELETE FROM journal_lines WHERE user_id=$1 AND journal_entry_id=$2', [owner.id, journalId]);
      await pool.query('DELETE FROM journal_entries WHERE user_id=$1 AND id=$2', [owner.id, journalId]);
    }
    await pool.query('DELETE FROM journal_accounts WHERE user_id=$1', [owner.id]);
    await pool.query('DELETE FROM users WHERE id=$1', [owner.id]);
  });

  await pool.query(
    `INSERT INTO payout_destination_tokens
      (user_id,destination_token_ref,provider,provider_account_ref,currency,status,verification_evidence_sha256,verified_at)
     VALUES ($1,$2,'flutterwave',$3,'USD','verified',$4,now())`,
    [owner.id, destinationTokenRef, process.env.FLUTTERWAVE_ACCOUNT_REF, 'a'.repeat(64)],
  );
  const journal = await postJournalEntry({
    uid, idempotencyKey: journalKey, description: 'Test-only settled cash funding',
    lines: [
      { accountCode: 'asset:cash:flutterwave:settlement:USD', asset: 'USD', debitUnits: '10000' },
      { accountCode: 'income:global-sales:flutterwave:USD', asset: 'USD', creditUnits: '10000' },
    ],
  });
  journalId = journal.id;

  const first = await createPayoutRequest({
    ownerUid: uid, idempotencyKey: `request-${suffix}`, destinationTokenRef,
    amountMinorUnits: '7000', currency: 'USD',
  });
  assert.equal(first.status, 'requested');
  assert.equal(first.availableMinorUnits, '3000');
  const replay = await createPayoutRequest({
    ownerUid: uid, idempotencyKey: `request-${suffix}`, destinationTokenRef,
    amountMinorUnits: '7000', currency: 'USD',
  });
  assert.equal(replay.id, first.id);
  assert.equal(replay.replayed, true);
  await assert.rejects(createPayoutRequest({
    ownerUid: uid, idempotencyKey: `overspend-${suffix}`, destinationTokenRef,
    amountMinorUnits: '4000', currency: 'USD',
  }), /exceeds/);

  await assert.rejects(createPayoutRequest({
    ownerUid: uid, idempotencyKey: `wrong-currency-${suffix}`, destinationTokenRef,
    amountMinorUnits: '1', currency: 'NGN',
  }), /verified destination/);

  const approved = await approvePayoutRequest({
    ownerUid: uid, payoutRequestId: first.id, approvalReference: `owner-approval-${suffix}`,
  });
  assert.equal(approved.status, 'owner_approved');
  const reservation = await pool.query(
    `SELECT status,amount_minor_units::text,currency FROM payout_reservations
      WHERE user_id=$1 AND payout_request_id=$2`,
    [owner.id, first.id],
  );
  assert.equal(reservation.rows[0].status, 'reserved');
  assert.equal(reservation.rows[0].amount_minor_units, '7000');
  assert.equal(reservation.rows[0].currency, 'USD');
  await assert.rejects(
    pool.query(`UPDATE payout_reservations SET amount_minor_units=7001 WHERE user_id=$1 AND payout_request_id=$2`, [owner.id, first.id]),
    /exactly match request amount and currency/,
  );
});
