import { createHash, randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { withSharedExecutionLease } from './executionControl.ts';
import { postJournalEntryInTransaction } from './journal.ts';
import { calculateWithdrawableBalance } from '../lib/financialFlowPolicy.ts';
import type { FlutterwaveTransfer } from '../lib/flutterwavePayout.ts';

type Currency = 'USD' | 'NGN';
type AttemptStatus = 'submitted' | 'successful' | 'failed' | 'review' | 'ambiguous';

export type PreparedPayoutTransfer = {
  payoutRequestId: string;
  attemptId: string;
  providerTransferRef: string;
  beneficiaryId: string;
  destinationDetailsSha256: string;
  providerAccountRef: string;
  amountMinorUnits: string;
  currency: Currency;
  ownerUid: string;
};

export async function preparePayoutTransfer(input: {
  ownerUid: string; payoutRequestId: string;
}): Promise<PreparedPayoutTransfer> {
  if (!/^[0-9a-f-]{36}$/i.test(input.payoutRequestId)) throw new Error('A valid payout request ID is required.');
  const client = await createPool().connect();
  try {
    await client.query('BEGIN');
    const owner = await client.query<{ id: number }>('SELECT id FROM users WHERE uid=$1', [input.ownerUid]);
    if (!owner.rowCount) throw new Error('Payout owner account does not exist.');
    const userId = Number(owner.rows[0].id);
    const request = await client.query<{
      id: string; status: string; destination_token_ref: string; amount_minor_units: string; currency: Currency;
      provider_account_ref: string; destination_details_sha256: string; environment: string;
    }>(
      `SELECT p.id::text,p.status,p.destination_token_ref,p.amount_minor_units::text,p.currency,p.provider_account_ref,p.environment,
              d.destination_details_sha256
         FROM payout_requests p
         JOIN payout_destination_tokens d
           ON d.user_id=p.user_id AND d.destination_token_ref=p.destination_token_ref
          AND d.provider=p.provider AND d.provider_account_ref=p.provider_account_ref
          AND d.currency=p.currency AND d.status='verified' AND d.environment=p.environment
        WHERE p.user_id=$1 AND p.id=$2 AND d.destination_details_sha256 IS NOT NULL
        FOR UPDATE OF p,d`,
      [userId, input.payoutRequestId],
    );
    if (!request.rowCount) throw new Error('Payout request was not found for this owner.');
    const row = request.rows[0];
    const existing = await client.query(
      `SELECT 1 FROM payout_transfer_attempts WHERE user_id=$1 AND payout_request_id=$2`,
      [userId, row.id],
    );
    if (existing.rowCount) throw new Error('A transfer intent already exists; reconcile its unique reference instead of submitting another transfer.');
    if (row.status !== 'owner_approved') throw new Error('Only an explicitly owner-approved payout can be submitted.');
    const environment = process.env.FLUTTERWAVE_MODE;
    if (environment !== 'test' && environment !== 'live') throw new Error('Flutterwave environment must be explicitly configured as test or live.');
    if (row.environment !== environment) throw new Error('Payout request environment differs from the active Flutterwave environment; transfer is blocked.');
    const attemptId = randomUUID();
    const providerTransferRef = `jerry-payout-${randomUUID()}`;
    await client.query(
      `INSERT INTO payout_transfer_attempts
        (id,user_id,payout_request_id,provider,provider_account_ref,provider_transfer_ref,
         amount_minor_units,currency,status,environment)
       VALUES ($1,$2,$3,'flutterwave',$4,$5,$6::bigint,$7,'submission_started',$8)`,
      [attemptId, userId, row.id, row.provider_account_ref, providerTransferRef, row.amount_minor_units, row.currency, environment],
    );
    await client.query(
      `UPDATE payout_requests SET status='submitted',provider_payout_ref=$3,updated_at=now()
        WHERE user_id=$1 AND id=$2 AND status='owner_approved'`,
      [userId, row.id, providerTransferRef],
    );
    await client.query(
      `INSERT INTO payout_request_events
        (user_id,payout_request_id,event_type,actor_uid,audit_reference,details)
       VALUES ($1,$2,'submitted',$3,$4,$5::jsonb)`,
      [userId, row.id, input.ownerUid, providerTransferRef, JSON.stringify({ provider: 'flutterwave', submissionIntentPersisted: true })],
    );
    await client.query('COMMIT');
    return {
      payoutRequestId: row.id, attemptId, providerTransferRef,
      beneficiaryId: row.destination_token_ref, destinationDetailsSha256: row.destination_details_sha256,
      providerAccountRef: row.provider_account_ref, amountMinorUnits: row.amount_minor_units,
      currency: row.currency, ownerUid: input.ownerUid,
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

async function recordPayoutTransferOutcomeWithinLease(input: {
  ownerUid: string; payoutRequestId: string; attemptId: string;
  transfer?: FlutterwaveTransfer; outcome: AttemptStatus; message?: string;
}): Promise<{ status: AttemptStatus; evidenceSha256: string | null; journalEntryId: string | null }> {
  const client = await createPool().connect();
  try {
    await client.query('BEGIN');
    const owner = await client.query<{ id: number }>('SELECT id FROM users WHERE uid=$1', [input.ownerUid]);
    if (!owner.rowCount) throw new Error('Payout owner account does not exist.');
    const userId = Number(owner.rows[0].id);
    const selected = await client.query<{
      status: string; provider_transfer_ref: string; provider_account_ref: string;
      amount_minor_units: string; currency: Currency; provider_transfer_id: string | null;
      journal_entry_id: string | null; request_status: string; request_amount: string;
      request_currency: Currency; request_provider_ref: string | null; request_provider_account_ref: string;
      environment: string; request_environment: string;
    }>(
      `SELECT a.status,a.provider_transfer_ref,a.provider_account_ref,
              a.amount_minor_units::text,a.currency,a.provider_transfer_id,a.journal_entry_id::text,
              p.status AS request_status,p.amount_minor_units::text AS request_amount,
              p.currency AS request_currency,p.provider_payout_ref AS request_provider_ref,
              p.provider_account_ref AS request_provider_account_ref,
              a.environment,p.environment AS request_environment
         FROM payout_transfer_attempts a
         JOIN payout_requests p ON p.user_id=a.user_id AND p.id=a.payout_request_id
        WHERE a.user_id=$1 AND a.payout_request_id=$2 AND a.id=$3
        FOR UPDATE OF a,p`,
      [userId, input.payoutRequestId, input.attemptId],
    );
    if (!selected.rowCount) throw new Error('Payout transfer intent was not found for this owner.');
    const attempt = selected.rows[0];
    const previous = attempt.status;
    if (previous === 'successful' && input.outcome !== 'successful') {
      throw new Error('A provider-confirmed successful transfer cannot be downgraded.');
    }
    if (previous === 'failed' && input.outcome !== 'failed') {
      throw new Error('A provider-confirmed failed transfer cannot be silently changed.');
    }
    if (attempt.environment !== attempt.request_environment || attempt.environment !== process.env.FLUTTERWAVE_MODE ||
        attempt.request_amount !== attempt.amount_minor_units ||
        attempt.request_currency !== attempt.currency ||
        attempt.request_provider_ref !== attempt.provider_transfer_ref ||
        attempt.request_provider_account_ref !== attempt.provider_account_ref) {
      throw new Error('Payout request and immutable transfer identity disagree; manual review is required.');
    }

    const transfer = input.transfer;
    if (transfer && attempt.provider_transfer_id && transfer.id !== attempt.provider_transfer_id) {
      throw new Error('Provider transfer ID changed for an existing unique reference; manual review is required.');
    }
    if (input.outcome === 'successful' || input.outcome === 'failed') {
      const expectedStatus = input.outcome === 'successful' ? 'SUCCESSFUL' : 'FAILED';
      if (!transfer || transfer.status !== expectedStatus ||
          transfer.reference !== attempt.provider_transfer_ref ||
          transfer.currency !== attempt.currency ||
          transfer.amountMinorUnits !== attempt.amount_minor_units ||
          !/^[1-9][0-9]*$/.test(transfer.id)) {
        throw new Error('Provider transfer evidence does not exactly match the immutable payout intent.');
      }
    }
    const evidenceSha256 = transfer
      ? createHash('sha256').update(JSON.stringify(transfer)).digest('hex') : null;
    const transferId = transfer?.id ?? null;
    let journalEntryId: string | null = attempt.journal_entry_id;

    if (input.outcome === 'successful') {
      if (!transfer) throw new Error('Successful payout requires independently verified provider transfer evidence.');
      if (!['submitted','review','paid'].includes(attempt.request_status)) {
        throw new Error('Only a submitted payout can be completed from verified provider evidence.');
      }
      const reservation = await client.query<{
        status: string; amount_minor_units: string; currency: Currency;
      }>(
        `SELECT status,amount_minor_units::text,currency FROM payout_reservations
          WHERE user_id=$1 AND payout_request_id=$2 FOR UPDATE`,
        [userId, input.payoutRequestId],
      );
      if (!reservation.rowCount ||
          reservation.rows[0].amount_minor_units !== attempt.amount_minor_units ||
          reservation.rows[0].currency !== attempt.currency ||
          !['reserved','consumed'].includes(reservation.rows[0].status)) {
        throw new Error('The exact matching payout reservation is missing or inconsistent; manual review is required.');
      }

      // Serialize against other payout ledger debits and ensure all remaining
      // reservations are still covered by posted cash in this exact currency.
      const cashCode = `asset:cash:flutterwave:settlement:${attempt.environment}:${attempt.currency}`;
      const cashAccount = await client.query(
        `SELECT id FROM journal_accounts WHERE user_id=$1 AND account_code=$2 AND asset=$3 FOR UPDATE`,
        [userId, cashCode, attempt.currency],
      );
      if (!cashAccount.rowCount) throw new Error('The reconciled settlement cash account is missing.');
      const [cash, reserved] = await Promise.all([
        client.query<{ balance: string }>(
          `SELECT (COALESCE(sum(l.debit_units),0)-COALESCE(sum(l.credit_units),0))::text AS balance
             FROM journal_lines l JOIN journal_entries e
               ON e.user_id=l.user_id AND e.id=l.journal_entry_id AND e.status='posted'
            WHERE l.user_id=$1 AND l.account_id=$2`,
          [userId, cashAccount.rows[0].id],
        ),
        client.query<{ amount: string }>(
          `SELECT COALESCE(sum(r.amount_minor_units),0)::text AS amount
             FROM payout_reservations r
             JOIN payout_requests p ON p.user_id=r.user_id AND p.id=r.payout_request_id
            WHERE r.user_id=$1 AND r.currency=$2 AND r.status='reserved' AND p.environment=$3`,
          [userId, attempt.currency, attempt.environment],
        ),
      ]);
      calculateWithdrawableBalance({
        ledgerCash: { currency: attempt.currency, minorUnits: cash.rows[0]?.balance ?? '0' },
        activeReservations: [{ currency: attempt.currency, minorUnits: reserved.rows[0]?.amount ?? '0' }],
      });

      const journal = await postJournalEntryInTransaction(client, {
        userId,
        uid: input.ownerUid,
        idempotencyKey: `flutterwave-payout-transfer:${input.attemptId}`,
        description: `Flutterwave owner payout ${input.payoutRequestId} (${attempt.currency})`,
        lines: [
          { accountCode: `equity:owner-distributions:flutterwave:${attempt.currency}`, asset: attempt.currency, debitUnits: attempt.amount_minor_units },
          { accountCode: cashCode, asset: attempt.currency, creditUnits: attempt.amount_minor_units },
        ],
      });
      journalEntryId = journal.id;

      const attemptUpdate = await client.query(
        `UPDATE payout_transfer_attempts
            SET status='successful',provider_transfer_id=$4,provider_evidence_sha256=$5,
                provider_message=$6,submitted_at=COALESCE(submitted_at,now()),
                verified_at=COALESCE(verified_at,now()),journal_entry_id=$7,updated_at=now()
          WHERE user_id=$1 AND payout_request_id=$2 AND id=$3`,
        [userId, input.payoutRequestId, input.attemptId, transferId, evidenceSha256,
          (input.message ?? transfer.completeMessage).slice(0,500), journal.id],
      );
      if (attemptUpdate.rowCount !== 1) throw new Error('Payout transfer attempt could not be atomically linked to its journal.');
      const paidState = await client.query(
        `UPDATE payout_requests SET status='paid',
             provider_evidence_sha256=COALESCE($3,provider_evidence_sha256),
             provider_paid_at=COALESCE(provider_paid_at,now()),updated_at=now()
          WHERE user_id=$1 AND id=$2 AND status IN ('submitted','review','paid')`,
        [userId, input.payoutRequestId, evidenceSha256],
      );
      if (paidState.rowCount !== 1) throw new Error('Payout request could not be atomically marked paid.');
      const consumedReservation = await client.query(
        `UPDATE payout_reservations SET status='consumed',resolved_at=COALESCE(resolved_at,now())
          WHERE user_id=$1 AND payout_request_id=$2 AND status='reserved'`,
        [userId, input.payoutRequestId],
      );
      if (reservation.rows[0].status === 'reserved' && consumedReservation.rowCount !== 1) {
        throw new Error('Payout reservation could not be atomically consumed.');
      }
      if (attempt.request_status !== 'paid' || reservation.rows[0].status !== 'consumed') {
        await client.query(
          `INSERT INTO payout_request_events
            (user_id,payout_request_id,event_type,actor_uid,audit_reference,details)
           VALUES ($1,$2,'paid',$3,$4,$5::jsonb)`,
          [userId, input.payoutRequestId, input.ownerUid, attempt.provider_transfer_ref,
            JSON.stringify({ provider: 'flutterwave', providerStatus: 'SUCCESSFUL', evidenceSha256, journalEntryId: journal.id })],
        );
      }
    } else {
      await client.query(
        `UPDATE payout_transfer_attempts SET status=$4,provider_transfer_id=COALESCE($5,provider_transfer_id),
           provider_evidence_sha256=COALESCE($6,provider_evidence_sha256),
           provider_message=$7,submitted_at=COALESCE(submitted_at,now()),
           verified_at=CASE WHEN $4 IN ('failed','review') THEN now() ELSE verified_at END,
           updated_at=now()
         WHERE user_id=$1 AND payout_request_id=$2 AND id=$3`,
        [userId, input.payoutRequestId, input.attemptId, input.outcome, transferId, evidenceSha256,
          (input.message ?? transfer?.completeMessage ?? '').slice(0,500)],
      );
      if (input.outcome === 'failed') {
        if (!['submitted','review','failed'].includes(attempt.request_status)) {
          throw new Error('Only a submitted payout can be released after independently verified failure.');
        }
        await client.query(
          `UPDATE payout_requests SET status='failed',
             provider_evidence_sha256=COALESCE($3,provider_evidence_sha256),updated_at=now()
            WHERE user_id=$1 AND id=$2 AND status IN ('submitted','review','failed')`,
          [userId, input.payoutRequestId, evidenceSha256],
        );
        await client.query(
          `UPDATE payout_reservations SET status='released',resolved_at=COALESCE(resolved_at,now())
            WHERE user_id=$1 AND payout_request_id=$2 AND status='reserved'`,
          [userId, input.payoutRequestId],
        );
        if (previous !== 'failed') {
          await client.query(
            `INSERT INTO payout_request_events (user_id,payout_request_id,event_type,actor_uid,audit_reference,details)
             VALUES ($1,$2,'failed',$3,$4,$5::jsonb)`,
            [userId, input.payoutRequestId, input.ownerUid, attempt.provider_transfer_ref,
              JSON.stringify({ provider: 'flutterwave', evidenceSha256 })],
          );
        }
      } else if (input.outcome === 'review') {
        await client.query(
          `UPDATE payout_requests SET status='review',updated_at=now()
            WHERE user_id=$1 AND id=$2 AND status='submitted'`,
          [userId, input.payoutRequestId],
        );
        await client.query(
          `INSERT INTO payout_request_events (user_id,payout_request_id,event_type,actor_uid,audit_reference,details)
           VALUES ($1,$2,'review',$3,$4,$5::jsonb)`,
          [userId, input.payoutRequestId, input.ownerUid, attempt.provider_transfer_ref,
            JSON.stringify({ provider: 'flutterwave', message: input.message ?? 'Provider result requires review.' })],
        );
      }
    }
    await client.query('COMMIT');
    return { status: input.outcome, evidenceSha256, journalEntryId };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

export async function recordPayoutTransferOutcome(
  input: {
    ownerUid: string; payoutRequestId: string; attemptId: string;
    transfer?: FlutterwaveTransfer; outcome: AttemptStatus; message?: string;
  },
  executionLease: typeof withSharedExecutionLease = withSharedExecutionLease,
): Promise<{ status: AttemptStatus; evidenceSha256: string | null; journalEntryId: string | null }> {
  return executionLease(() => recordPayoutTransferOutcomeWithinLease(input));
}

export async function getPayoutTransferIntent(input: {
  ownerUid: string; payoutRequestId: string;
}): Promise<{
  attemptId: string; providerTransferRef: string; providerTransferId: string | null;
  amountMinorUnits: string; currency: Currency; status: string; environment: string;
} | null> {
  const result = await createPool().query<{
    attempt_id: string; provider_transfer_ref: string; provider_transfer_id: string | null;
    amount_minor_units: string; currency: Currency; status: string; environment: string;
  }>(
    `SELECT a.id::text AS attempt_id,a.provider_transfer_ref,a.provider_transfer_id,
       a.amount_minor_units::text,a.currency,a.status,a.environment
       FROM payout_transfer_attempts a
       JOIN users u ON u.id=a.user_id
      WHERE u.uid=$1 AND a.payout_request_id=$2`,
    [input.ownerUid, input.payoutRequestId],
  );
  if (!result.rowCount) return null;
  const row = result.rows[0];
  return {
    attemptId: row.attempt_id, providerTransferRef: row.provider_transfer_ref,
    providerTransferId: row.provider_transfer_id, amountMinorUnits: row.amount_minor_units,
    currency: row.currency, status: row.status, environment: row.environment,
  };
}
