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
  const { createPayoutRequest, approvePayoutRequest } = await import('./payoutRequestStore.ts');
  const { preparePayoutTransfer, recordPayoutTransferOutcome } = await import('./payoutTransferStore.ts');
  // This disposable-database integration test exercises the atomic journal
  // transaction without changing the shared emergency-stop control row.
  const recordOutcome = (input: Parameters<typeof recordPayoutTransferOutcome>[0]) =>
    recordPayoutTransferOutcome(input, async <T>(
      work: (lease: { epoch: number; release: () => Promise<void> }) => Promise<T>,
    ) => work({ epoch: 1, release: async () => undefined }));
  const { hashPayoutDestination } = await import('../lib/flutterwavePayout.ts');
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
  t.after(() => {
    if (previous.account === undefined) delete process.env.FLUTTERWAVE_ACCOUNT_REF; else process.env.FLUTTERWAVE_ACCOUNT_REF = previous.account;
    if (previous.mode === undefined) delete process.env.FLUTTERWAVE_MODE; else process.env.FLUTTERWAVE_MODE = previous.mode;
    if (previous.enabled === undefined) delete process.env.JERRY_FLUTTERWAVE_PAYOUT_REQUESTS_ENABLED; else process.env.JERRY_FLUTTERWAVE_PAYOUT_REQUESTS_ENABLED = previous.enabled;
  });

  await pool.query(
    `INSERT INTO payout_destination_tokens
      (user_id,destination_token_ref,provider,provider_account_ref,currency,status,verification_evidence_sha256,verified_at,destination_details_sha256,environment)
     VALUES ($1,$2,'flutterwave',$3,'USD','verified',$4,now(),$5,'test')`,
    [owner.id, destinationTokenRef, process.env.FLUTTERWAVE_ACCOUNT_REF, 'a'.repeat(64), hashPayoutDestination({
      accountNumber: '0123456789', bankCode: '044', beneficiaryName: 'Test Beneficiary',
    })],
  );
  // Seed an immutable, balanced posted journal fixture directly. This payout
  // store test must remain independent of the shared emergency-stop state and
  // must not attempt to resume global execution merely to create test cash.
  await pool.query('BEGIN');
  try {
    const cashAccount = await pool.query(
      `INSERT INTO journal_accounts (user_id,account_code,asset)
       VALUES ($1,'asset:cash:flutterwave:settlement:test:USD','USD')
       ON CONFLICT (user_id,account_code,asset) DO UPDATE SET account_code=EXCLUDED.account_code
       RETURNING id`,
      [owner.id],
    );
    const incomeAccount = await pool.query(
      `INSERT INTO journal_accounts (user_id,account_code,asset)
       VALUES ($1,'income:global-sales:flutterwave:USD','USD')
       ON CONFLICT (user_id,account_code,asset) DO UPDATE SET account_code=EXCLUDED.account_code
       RETURNING id`,
      [owner.id],
    );
    const entry = await pool.query(
      `INSERT INTO journal_entries (user_id,idempotency_key,description,status)
       VALUES ($1,$2,'Test-only settled cash funding','draft') RETURNING id`,
      [owner.id, journalKey],
    );
    await pool.query(
      `INSERT INTO journal_lines (user_id,journal_entry_id,account_id,asset,debit_units,credit_units)
       VALUES ($1,$2,$3,'USD',10000,0),($1,$2,$4,'USD',0,10000)`,
      [owner.id, entry.rows[0].id, cashAccount.rows[0].id, incomeAccount.rows[0].id],
    );
    await pool.query(`UPDATE journal_entries SET status='posted' WHERE user_id=$1 AND id=$2`, [owner.id, entry.rows[0].id]);
    await pool.query('COMMIT');
  } catch (error) {
    await pool.query('ROLLBACK');
    throw error;
  }

  const destinationEnvironment = await pool.query('SELECT environment FROM payout_destination_tokens WHERE user_id=$1 AND destination_token_ref=$2', [owner.id, destinationTokenRef]);
  assert.equal(destinationEnvironment.rows[0].environment, 'test');

  const first = await createPayoutRequest({
    ownerUid: uid, idempotencyKey: `request-${suffix}`, destinationTokenRef,
    amountMinorUnits: '7000', currency: 'USD',
  });
  assert.equal(first.status, 'requested');
  assert.equal(first.availableMinorUnits, '3000');
  const payoutEnvironment = await pool.query('SELECT environment FROM payout_requests WHERE user_id=$1 AND id=$2', [owner.id, first.id]);
  assert.equal(payoutEnvironment.rows[0].environment, 'test');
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

  const liveDestinationTokenRef = `destination-live-${suffix}`;
  await pool.query(
    `INSERT INTO payout_destination_tokens
      (user_id,destination_token_ref,provider,provider_account_ref,currency,status,verification_evidence_sha256,verified_at,destination_details_sha256,environment)
     VALUES ($1,$2,'flutterwave',$3,'USD','verified',$4,now(),$5,'live')`,
    [owner.id, liveDestinationTokenRef, process.env.FLUTTERWAVE_ACCOUNT_REF, 'b'.repeat(64), hashPayoutDestination({
      accountNumber: '9876543210', bankCode: '044', beneficiaryName: 'Live Test Beneficiary',
    })],
  );
  process.env.FLUTTERWAVE_MODE = 'live';
  await assert.rejects(createPayoutRequest({
    ownerUid: uid, idempotencyKey: `live-cannot-use-test-cash-${suffix}`,
    destinationTokenRef: liveDestinationTokenRef, amountMinorUnits: '1', currency: 'USD',
  }), /exceeds the reconciled available balance/);
  await assert.rejects(preparePayoutTransfer({ ownerUid: uid, payoutRequestId: first.id }), /environment differs/);
  process.env.FLUTTERWAVE_MODE = 'test';
  const transferIntent = await preparePayoutTransfer({ ownerUid: uid, payoutRequestId: first.id });
  assert.equal(transferIntent.providerTransferRef.startsWith('jerry-payout-'), true);
  assert.equal(transferIntent.destinationDetailsSha256.length, 64);
  assert.equal(transferIntent.providerAccountRef, process.env.FLUTTERWAVE_ACCOUNT_REF);
  const transferEnvironment = await pool.query('SELECT environment FROM payout_transfer_attempts WHERE user_id=$1 AND payout_request_id=$2', [owner.id, first.id]);
  assert.equal(transferEnvironment.rows[0].environment, 'test');
  await assert.rejects(
    preparePayoutTransfer({ ownerUid: uid, payoutRequestId: first.id }),
    /already exists/,
  );

  const successEvidence = {
    id: '901', reference: transferIntent.providerTransferRef, status: 'SUCCESSFUL' as const,
    currency: 'USD' as const, amountMinorUnits: '7000',
    accountNumber: '0123456789', bankCode: '044', fullName: 'Test Beneficiary',
    completeMessage: 'Provider reports successful transfer',
  };
  await recordOutcome({
    ownerUid: uid, payoutRequestId: first.id, attemptId: transferIntent.attemptId,
    transfer: successEvidence, outcome: 'successful',
  });
  const successState = await pool.query(
    `SELECT p.status AS payout_status,a.status AS transfer_status,a.journal_entry_id::text AS journal_entry_id,r.status AS reservation_status
       FROM payout_requests p
       JOIN payout_transfer_attempts a ON a.user_id=p.user_id AND a.payout_request_id=p.id
       JOIN payout_reservations r ON r.user_id=p.user_id AND r.payout_request_id=p.id
      WHERE p.user_id=$1 AND p.id=$2`,
    [owner.id, first.id],
  );
  assert.equal(successState.rows[0].payout_status, 'paid');
  assert.equal(successState.rows[0].transfer_status, 'successful');
  assert.equal(successState.rows[0].reservation_status, 'consumed');
  assert.ok(successState.rows[0].journal_entry_id, 'verified provider success must link its atomic payout journal entry');
  const payoutJournal = await pool.query(
    `SELECT a.account_code,l.debit_units::text,l.credit_units::text
       FROM journal_lines l JOIN journal_accounts a
         ON a.user_id=l.user_id AND a.id=l.account_id
      WHERE l.user_id=$1 AND l.journal_entry_id=$2 ORDER BY a.account_code`,
    [owner.id, successState.rows[0].journal_entry_id],
  );
  assert.deepEqual(payoutJournal.rows, [
    { account_code: 'asset:cash:flutterwave:settlement:test:USD', debit_units: '0', credit_units: '7000' },
    { account_code: 'equity:owner-distributions:flutterwave:USD', debit_units: '7000', credit_units: '0' },
  ]);
  const replayedSuccess = await recordOutcome({
    ownerUid: uid, payoutRequestId: first.id, attemptId: transferIntent.attemptId,
    transfer: successEvidence, outcome: 'successful',
  });
  assert.equal(replayedSuccess.journalEntryId, successState.rows[0].journal_entry_id);
  const payoutJournalCount = await pool.query(
    `SELECT count(*)::text AS count FROM journal_entries
      WHERE user_id=$1 AND idempotency_key=$2`,
    [owner.id, `flutterwave-payout-transfer:${transferIntent.attemptId}`],
  );
  assert.equal(payoutJournalCount.rows[0].count, '1');

  const second = await createPayoutRequest({
    ownerUid: uid, idempotencyKey: `failed-request-${suffix}`, destinationTokenRef,
    amountMinorUnits: '1000', currency: 'USD',
  });
  const secondApproved = await approvePayoutRequest({
    ownerUid: uid, payoutRequestId: second.id, approvalReference: `failed-approval-${suffix}`,
  });
  assert.equal(secondApproved.status, 'owner_approved');
  const failedIntent = await preparePayoutTransfer({ ownerUid: uid, payoutRequestId: second.id });
  await recordOutcome({
    ownerUid: uid, payoutRequestId: second.id, attemptId: failedIntent.attemptId,
    transfer: {
      id: '902', reference: failedIntent.providerTransferRef, status: 'FAILED',
      currency: 'USD', amountMinorUnits: '1000', accountNumber: '0123456789',
      bankCode: '044', fullName: 'Test Beneficiary', completeMessage: 'Provider reports failed transfer',
    },
    outcome: 'failed',
  });
  const failedState = await pool.query(
    `SELECT p.status AS payout_status,a.status AS transfer_status,r.status AS reservation_status
       FROM payout_requests p
       JOIN payout_transfer_attempts a ON a.user_id=p.user_id AND a.payout_request_id=p.id
       JOIN payout_reservations r ON r.user_id=p.user_id AND r.payout_request_id=p.id
      WHERE p.user_id=$1 AND p.id=$2`,
    [owner.id, second.id],
  );
  assert.equal(failedState.rows[0].payout_status, 'failed');
  assert.equal(failedState.rows[0].transfer_status, 'failed');
  assert.equal(failedState.rows[0].reservation_status, 'released');

  const ambiguous = await createPayoutRequest({
    ownerUid: uid, idempotencyKey: `ambiguous-request-${suffix}`, destinationTokenRef,
    amountMinorUnits: '1000', currency: 'USD',
  });
  await approvePayoutRequest({
    ownerUid: uid, payoutRequestId: ambiguous.id, approvalReference: `ambiguous-approval-${suffix}`,
  });
  const ambiguousIntent = await preparePayoutTransfer({ ownerUid: uid, payoutRequestId: ambiguous.id });
  await recordOutcome({
    ownerUid: uid, payoutRequestId: ambiguous.id, attemptId: ambiguousIntent.attemptId,
    outcome: 'ambiguous', message: 'Provider lookup unavailable after submission timeout.',
  });
  const ambiguousState = await pool.query(
    `SELECT p.status AS payout_status,a.status AS transfer_status,r.status AS reservation_status
       FROM payout_requests p
       JOIN payout_transfer_attempts a ON a.user_id=p.user_id AND a.payout_request_id=p.id
       JOIN payout_reservations r ON r.user_id=p.user_id AND r.payout_request_id=p.id
      WHERE p.user_id=$1 AND p.id=$2`,
    [owner.id, ambiguous.id],
  );
  assert.equal(ambiguousState.rows[0].payout_status, 'submitted');
  assert.equal(ambiguousState.rows[0].transfer_status, 'ambiguous');
  assert.equal(ambiguousState.rows[0].reservation_status, 'reserved');
  await assert.rejects(
    preparePayoutTransfer({ ownerUid: uid, payoutRequestId: ambiguous.id }),
    /already exists/,
  );


  const mismatch = await createPayoutRequest({
    ownerUid: uid, idempotencyKey: `mismatch-request-${suffix}`, destinationTokenRef,
    amountMinorUnits: '500', currency: 'USD',
  });
  await approvePayoutRequest({
    ownerUid: uid, payoutRequestId: mismatch.id, approvalReference: `mismatch-approval-${suffix}`,
  });
  const mismatchIntent = await preparePayoutTransfer({ ownerUid: uid, payoutRequestId: mismatch.id });
  await assert.rejects(recordOutcome({
    ownerUid: uid, payoutRequestId: mismatch.id, attemptId: mismatchIntent.attemptId,
    transfer: {
      id: '903', reference: mismatchIntent.providerTransferRef, status: 'SUCCESSFUL',
      currency: 'USD', amountMinorUnits: '499', accountNumber: '0123456789',
      bankCode: '044', fullName: 'Test Beneficiary', completeMessage: 'Mismatched amount',
    },
    outcome: 'successful',
  }), /does not exactly match/);
  const mismatchState = await pool.query(
    `SELECT p.status AS payout_status,a.status AS transfer_status,r.status AS reservation_status
       FROM payout_requests p
       JOIN payout_transfer_attempts a ON a.user_id=p.user_id AND a.payout_request_id=p.id
       JOIN payout_reservations r ON r.user_id=p.user_id AND r.payout_request_id=p.id
      WHERE p.user_id=$1 AND p.id=$2`,
    [owner.id, mismatch.id],
  );
  assert.equal(mismatchState.rows[0].payout_status, 'submitted');
  assert.equal(mismatchState.rows[0].transfer_status, 'submission_started');
  assert.equal(mismatchState.rows[0].reservation_status, 'reserved');


  const underfunded = await createPayoutRequest({
    ownerUid: uid, idempotencyKey: `underfunded-request-${suffix}`, destinationTokenRef,
    amountMinorUnits: '1000', currency: 'USD',
  });
  await approvePayoutRequest({
    ownerUid: uid, payoutRequestId: underfunded.id, approvalReference: `underfunded-approval-${suffix}`,
  });
  const underfundedIntent = await preparePayoutTransfer({ ownerUid: uid, payoutRequestId: underfunded.id });
  // Simulate a separately reconciled cash reduction after reservations were made.
  // The immutable fixture is balanced and exists only in this disposable test DB.
  await pool.query('BEGIN');
  try {
    const cashAccount = await pool.query(
      `SELECT id FROM journal_accounts
        WHERE user_id=$1 AND account_code='asset:cash:flutterwave:settlement:test:USD' AND asset='USD'`,
      [owner.id],
    );
    const expenseAccount = await pool.query(
      `INSERT INTO journal_accounts (user_id,account_code,asset)
       VALUES ($1,'expense:test-cash-adjustment:USD','USD')
       ON CONFLICT (user_id,account_code,asset) DO UPDATE SET account_code=EXCLUDED.account_code
       RETURNING id`,
      [owner.id],
    );
    const entry = await pool.query(
      `INSERT INTO journal_entries (user_id,idempotency_key,description,status)
       VALUES ($1,$2,'Test-only reconciled cash adjustment','draft') RETURNING id`,
      [owner.id, `payout-cash-adjustment-${suffix}`],
    );
    await pool.query(
      `INSERT INTO journal_lines (user_id,journal_entry_id,account_id,asset,debit_units,credit_units)
       VALUES ($1,$2,$3,'USD',1000,0),($1,$2,$4,'USD',0,1000)`,
      [owner.id, entry.rows[0].id, expenseAccount.rows[0].id, cashAccount.rows[0].id],
    );
    await pool.query(`UPDATE journal_entries SET status='posted' WHERE user_id=$1 AND id=$2`, [owner.id, entry.rows[0].id]);
    await pool.query('COMMIT');
  } catch (error) {
    await pool.query('ROLLBACK');
    throw error;
  }
  await assert.rejects(recordOutcome({
    ownerUid: uid, payoutRequestId: underfunded.id, attemptId: underfundedIntent.attemptId,
    transfer: {
      id: '904', reference: underfundedIntent.providerTransferRef, status: 'SUCCESSFUL',
      currency: 'USD', amountMinorUnits: '1000', accountNumber: '0123456789',
      bankCode: '044', fullName: 'Test Beneficiary', completeMessage: 'Provider success but cash is reserved elsewhere',
    },
    outcome: 'successful',
  }), /Active payout reservations exceed reconciled ledger cash/);
  const underfundedState = await pool.query(
    `SELECT p.status AS payout_status,a.status AS transfer_status,
            a.journal_entry_id::text AS journal_entry_id,r.status AS reservation_status
       FROM payout_requests p
       JOIN payout_transfer_attempts a ON a.user_id=p.user_id AND a.payout_request_id=p.id
       JOIN payout_reservations r ON r.user_id=p.user_id AND r.payout_request_id=p.id
      WHERE p.user_id=$1 AND p.id=$2`,
    [owner.id, underfunded.id],
  );
  assert.equal(underfundedState.rows[0].payout_status, 'submitted');
  assert.equal(underfundedState.rows[0].transfer_status, 'submission_started');
  assert.equal(underfundedState.rows[0].journal_entry_id, null);
  assert.equal(underfundedState.rows[0].reservation_status, 'reserved');


});
