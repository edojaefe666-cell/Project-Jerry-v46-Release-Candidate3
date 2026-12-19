import { createHash, randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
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
      provider_account_ref: string; destination_details_sha256: string;
    }>(
      `SELECT p.id::text,p.status,p.destination_token_ref,p.amount_minor_units::text,p.currency,p.provider_account_ref,
              d.destination_details_sha256
         FROM payout_requests p
         JOIN payout_destination_tokens d
           ON d.user_id=p.user_id AND d.destination_token_ref=p.destination_token_ref
          AND d.provider=p.provider AND d.provider_account_ref=p.provider_account_ref
          AND d.currency=p.currency AND d.status='verified'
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
    const attemptId = randomUUID();
    const providerTransferRef = `jerry-payout-${randomUUID()}`;
    await client.query(
      `INSERT INTO payout_transfer_attempts
        (id,user_id,payout_request_id,provider,provider_account_ref,provider_transfer_ref,
         amount_minor_units,currency,status)
       VALUES ($1,$2,$3,'flutterwave',$4,$5,$6::bigint,$7,'submission_started')`,
      [attemptId, userId, row.id, row.provider_account_ref, providerTransferRef, row.amount_minor_units, row.currency],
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

export async function recordPayoutTransferOutcome(input: {
  ownerUid: string; payoutRequestId: string; attemptId: string;
  transfer?: FlutterwaveTransfer; outcome: AttemptStatus; message?: string;
}): Promise<{ status: AttemptStatus; evidenceSha256: string | null }> {
  const client = await createPool().connect();
  try {
    await client.query('BEGIN');
    const owner = await client.query<{ id: number }>('SELECT id FROM users WHERE uid=$1', [input.ownerUid]);
    if (!owner.rowCount) throw new Error('Payout owner account does not exist.');
    const userId = Number(owner.rows[0].id);
    const attempt = await client.query<{ status: string; provider_transfer_ref: string; provider_account_ref: string }>(
      `SELECT status,provider_transfer_ref,provider_account_ref FROM payout_transfer_attempts
        WHERE user_id=$1 AND payout_request_id=$2 AND id=$3 FOR UPDATE`,
      [userId, input.payoutRequestId, input.attemptId],
    );
    if (!attempt.rowCount) throw new Error('Payout transfer intent was not found for this owner.');
    const previous = attempt.rows[0].status;
    if (previous === 'successful' && input.outcome !== 'successful') {
      throw new Error('A provider-confirmed successful transfer cannot be downgraded.');
    }
    if (previous === 'failed' && input.outcome !== 'failed') {
      throw new Error('A provider-confirmed failed transfer cannot be silently changed.');
    }
    const evidenceSha256 = input.transfer
      ? createHash('sha256').update(JSON.stringify(input.transfer)).digest('hex') : null;
    const transferId = input.transfer?.id ?? null;
    await client.query(
      `UPDATE payout_transfer_attempts SET status=$4,provider_transfer_id=COALESCE($5,provider_transfer_id),
         provider_evidence_sha256=COALESCE($6,provider_evidence_sha256),
         provider_message=$7,submitted_at=COALESCE(submitted_at,now()),
         verified_at=CASE WHEN $4 IN ('successful','failed','review') THEN now() ELSE verified_at END,
         updated_at=now()
       WHERE user_id=$1 AND payout_request_id=$2 AND id=$3`,
      [userId, input.payoutRequestId, input.attemptId, input.outcome, transferId, evidenceSha256, (input.message ?? input.transfer?.completeMessage ?? '').slice(0,500)],
    );
    if (input.outcome === 'failed') {
      await client.query(
        `UPDATE payout_requests SET status='failed',provider_evidence_sha256=COALESCE($3,provider_evidence_sha256),updated_at=now()
          WHERE user_id=$1 AND id=$2 AND status='submitted'`,
        [userId, input.payoutRequestId, evidenceSha256],
      );
      await client.query(
        `UPDATE payout_reservations SET status='released',resolved_at=now()
          WHERE user_id=$1 AND payout_request_id=$2 AND status='reserved'`,
        [userId, input.payoutRequestId],
      );
      await client.query(
        `INSERT INTO payout_request_events (user_id,payout_request_id,event_type,actor_uid,audit_reference,details)
         VALUES ($1,$2,'failed',$3,$4,$5::jsonb)`,
        [userId, input.payoutRequestId, input.ownerUid, attempt.rows[0].provider_transfer_ref,
          JSON.stringify({ provider: 'flutterwave', evidenceSha256 })],
      );
    } else if (input.outcome === 'successful') {
      // Keep the reservation and payout request in submitted state until a matching
      // double-entry cash debit is posted. Provider success alone is not ledger settlement.
      await client.query(
        `UPDATE payout_requests SET provider_evidence_sha256=COALESCE($3,provider_evidence_sha256),updated_at=now()
          WHERE user_id=$1 AND id=$2 AND status='submitted'`,
        [userId, input.payoutRequestId, evidenceSha256],
      );
      await client.query(
        `INSERT INTO payout_request_events (user_id,payout_request_id,event_type,actor_uid,audit_reference,details)
         VALUES ($1,$2,'review',$3,$4,$5::jsonb)`,
        [userId, input.payoutRequestId, input.ownerUid, attempt.rows[0].provider_transfer_ref,
          JSON.stringify({ provider: 'flutterwave', providerStatus: 'SUCCESSFUL', awaitingLedgerDebit: true, evidenceSha256 })],
      );
    } else if (input.outcome === 'review') {
      await client.query(
        `UPDATE payout_requests SET status='review',updated_at=now()
          WHERE user_id=$1 AND id=$2 AND status='submitted'`,
        [userId, input.payoutRequestId],
      );
      await client.query(
        `INSERT INTO payout_request_events (user_id,payout_request_id,event_type,actor_uid,audit_reference,details)
         VALUES ($1,$2,'review',$3,$4,$5::jsonb)`,
        [userId, input.payoutRequestId, input.ownerUid, attempt.rows[0].provider_transfer_ref,
          JSON.stringify({ provider: 'flutterwave', message: input.message ?? 'Provider result requires review.' })],
      );
    }
    await client.query('COMMIT');
    return { status: input.outcome, evidenceSha256 };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

export async function getPayoutTransferIntent(input: {
  ownerUid: string; payoutRequestId: string;
}): Promise<{
  attemptId: string; providerTransferRef: string; providerTransferId: string | null;
  amountMinorUnits: string; currency: Currency; status: string;
} | null> {
  const result = await createPool().query<{
    attempt_id: string; provider_transfer_ref: string; provider_transfer_id: string | null;
    amount_minor_units: string; currency: Currency; status: string;
  }>(
    `SELECT a.id::text AS attempt_id,a.provider_transfer_ref,a.provider_transfer_id,
       a.amount_minor_units::text,a.currency,a.status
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
    currency: row.currency, status: row.status,
  };
}
