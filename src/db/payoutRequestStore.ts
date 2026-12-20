import { createHash, randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { calculateWithdrawableBalance, requestPayout } from '../lib/financialFlowPolicy.ts';

type Currency = 'USD' | 'NGN';
type PayoutResult = {
  id: string; amountMinorUnits: string; currency: Currency; status: string;
  destinationTokenRef: string; replayed: boolean;
};

function canonicalAmount(value: string): string {
  if (!/^[1-9][0-9]*$/.test(value) || BigInt(value) > 9_223_372_036_854_775_807n) {
    throw new Error('Payout amount must be a positive PostgreSQL BIGINT minor-unit value.');
  }
  return value;
}

function requestHash(input: {
  destinationTokenRef: string; amountMinorUnits: string; currency: Currency;
}): string {
  return createHash('sha256').update(JSON.stringify({
    destinationTokenRef: input.destinationTokenRef,
    amountMinorUnits: input.amountMinorUnits,
    currency: input.currency,
  })).digest('hex');
}

/**
 * Creates a durable request and cash reservation in one PostgreSQL transaction.
 * Cash is read only from posted Flutterwave settlement journal entries.
 * This function never calls a transfer provider.
 */
export async function createPayoutRequest(input: {
  ownerUid: string;
  idempotencyKey: string;
  destinationTokenRef: string;
  amountMinorUnits: string;
  currency: Currency;
}): Promise<PayoutResult & { availableMinorUnits: string }> {
  const environment = process.env.FLUTTERWAVE_MODE;
  if (environment !== 'test' && environment !== 'live') throw new Error('Flutterwave environment must be explicitly configured as test or live.');
  const ownerUid = input.ownerUid?.trim();
  const idempotencyKey = input.idempotencyKey?.trim();
  const destinationTokenRef = input.destinationTokenRef?.trim();
  if (!ownerUid || ownerUid.length > 256) throw new Error('Authenticated payout owner is required.');
  if (!idempotencyKey || idempotencyKey.length > 200) throw new Error('Payout idempotency key is required.');
  if (!destinationTokenRef || destinationTokenRef.length > 200) throw new Error('Verified payout destination token is required.');
  if (input.currency !== 'USD' && input.currency !== 'NGN') throw new Error('Only separately reconciled USD or NGN balances are supported.');
  const amountMinorUnits = canonicalAmount(input.amountMinorUnits);
  const hash = requestHash({ destinationTokenRef, amountMinorUnits, currency: input.currency });
  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const user = await client.query<{ id: number }>('SELECT id FROM users WHERE uid=$1', [ownerUid]);
    if (!user.rowCount) throw new Error('Payout owner account does not exist.');
    const userId = Number(user.rows[0].id);
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [String(userId), `payout:${environment}:${input.currency}`]);

    const prior = await client.query<{
      id: string; amount_minor_units: string; currency: Currency; status: string;
      destination_token_ref: string; request_hash: string | null; environment: string;
    }>(
      `SELECT id::text,amount_minor_units::text,currency,status,destination_token_ref,request_hash,environment
         FROM payout_requests WHERE user_id=$1 AND idempotency_key=$2 FOR UPDATE`,
      [userId, idempotencyKey],
    );
    if (prior.rowCount) {
      const row = prior.rows[0];
      if (row.environment !== environment) throw new Error('Payout idempotency key belongs to a different immutable provider environment.');
      if (row.request_hash !== hash) throw new Error('Payout idempotency key was already used for a different request.');
      const active = await client.query<{ amount: string }>(
        `SELECT COALESCE(sum(r.amount_minor_units),0)::text AS amount
           FROM payout_reservations r
           JOIN payout_requests p ON p.user_id=r.user_id AND p.id=r.payout_request_id
          WHERE r.user_id=$1 AND r.currency=$2 AND r.status='reserved' AND p.environment=$3`,
        [userId, input.currency, environment],
      );
      const cash = await client.query<{ balance: string }>(
        `SELECT (COALESCE(sum(l.debit_units),0)-COALESCE(sum(l.credit_units),0))::text AS balance
           FROM journal_accounts a
           JOIN journal_lines l ON l.user_id=a.user_id AND l.account_id=a.id
           JOIN journal_entries e ON e.user_id=l.user_id AND e.id=l.journal_entry_id AND e.status='posted'
          WHERE a.user_id=$1 AND a.account_code=$2 AND a.asset=$3`,
        [userId, `asset:cash:flutterwave:settlement:${environment}:${input.currency}`, input.currency],
      );
      const available = calculateWithdrawableBalance({
        ledgerCash: { currency: input.currency, minorUnits: cash.rows[0]?.balance ?? '0' },
        activeReservations: [{ currency: input.currency, minorUnits: active.rows[0]?.amount ?? '0' }],
      });
      await client.query('COMMIT');
      return {
        id: row.id, amountMinorUnits: row.amount_minor_units, currency: row.currency,
        status: row.status, destinationTokenRef: row.destination_token_ref,
        availableMinorUnits: available.minorUnits, replayed: true,
      };
    }

    const destination = await client.query(
      `SELECT 1 FROM payout_destination_tokens
        WHERE user_id=$1 AND destination_token_ref=$2 AND provider='flutterwave'
          AND provider_account_ref=$3 AND currency=$4 AND status='verified'
          AND verification_evidence_sha256 IS NOT NULL AND verified_at <= now() AND environment=$5
        FOR SHARE`,
      [userId, destinationTokenRef, process.env.FLUTTERWAVE_ACCOUNT_REF?.trim() ?? '', input.currency, environment],
    );
    if (!destination.rowCount) throw new Error('A provider-verified destination for this owner, merchant account and currency is required.');

    const cash = await client.query<{ balance: string }>(
      `SELECT (COALESCE(sum(l.debit_units),0)-COALESCE(sum(l.credit_units),0))::text AS balance
         FROM journal_accounts a
         JOIN journal_lines l ON l.user_id=a.user_id AND l.account_id=a.id
         JOIN journal_entries e ON e.user_id=l.user_id AND e.id=l.journal_entry_id AND e.status='posted'
        WHERE a.user_id=$1 AND a.account_code=$2 AND a.asset=$3`,
      [userId, `asset:cash:flutterwave:settlement:${environment}:${input.currency}`, input.currency],
    );
    const reservations = await client.query<{ amount: string }>(
      `SELECT COALESCE(sum(r.amount_minor_units),0)::text AS amount
         FROM payout_reservations r
         JOIN payout_requests p ON p.user_id=r.user_id AND p.id=r.payout_request_id
        WHERE r.user_id=$1 AND r.currency=$2 AND r.status='reserved' AND p.environment=$3`,
      [userId, input.currency, environment],
    );
    const reconciledCashMinorUnits = BigInt(cash.rows[0]?.balance ?? '0');
    const activeReservationsMinorUnits = BigInt(reservations.rows[0]?.amount ?? '0');
    if (reconciledCashMinorUnits - activeReservationsMinorUnits < BigInt(amountMinorUnits)) {
      throw new Error('Payout amount exceeds reconciled ledger cash available after active reservations.');
    }
    const available = calculateWithdrawableBalance({
      ledgerCash: { currency: input.currency, minorUnits: reconciledCashMinorUnits.toString() },
      activeReservations: [{ currency: input.currency, minorUnits: activeReservationsMinorUnits.toString() }],
    });
    requestPayout({
      payout: {
        id: 'pending-id', ownerUid, amount: { currency: input.currency, minorUnits: amountMinorUnits },
        destinationReference: destinationTokenRef, idempotencyKey,
      },
      available,
    });

    const id = randomUUID();
    await client.query(
      `INSERT INTO payout_requests
        (id,user_id,idempotency_key,provider,provider_account_ref,destination_token_ref,
         amount_minor_units,currency,status,request_hash,environment)
       VALUES ($1,$2,$3,'flutterwave',$4,$5,$6::bigint,$7,'requested',$8,$9)`,
      [id, userId, idempotencyKey, process.env.FLUTTERWAVE_ACCOUNT_REF!.trim(),
       destinationTokenRef, amountMinorUnits, input.currency, hash, environment],
    );
    await client.query(
      `INSERT INTO payout_reservations
        (id,user_id,payout_request_id,amount_minor_units,currency,status)
       VALUES ($1,$2,$3,$4::bigint,$5,'reserved')`,
      [randomUUID(), userId, id, amountMinorUnits, input.currency],
    );
    await client.query(
      `INSERT INTO payout_request_events
        (user_id,payout_request_id,event_type,actor_uid,audit_reference,details)
       VALUES ($1,$2,'requested',$3,$4,$5::jsonb)`,
      [userId, id, ownerUid, `payout-request:${id}`, JSON.stringify({ currency: input.currency, amountMinorUnits })],
    );
    await client.query('COMMIT');
    return {
      id, amountMinorUnits, currency: input.currency, status: 'requested',
      destinationTokenRef, availableMinorUnits: (BigInt(available.minorUnits) - BigInt(amountMinorUnits)).toString(),
      replayed: false,
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Owner approval is an auditable state transition only; it does not submit a transfer. */
export async function approvePayoutRequest(input: {
  ownerUid: string; payoutRequestId: string; approvalReference: string;
}): Promise<{ id: string; status: 'owner_approved'; replayed: boolean }> {
  const ownerUid = input.ownerUid?.trim();
  const approvalReference = input.approvalReference?.trim();
  if (!ownerUid || !approvalReference || approvalReference.length > 200) throw new Error('Owner identity and approval audit reference are required.');
  if (!/^[0-9a-f-]{36}$/i.test(input.payoutRequestId)) throw new Error('A valid payout request ID is required.');
  const client = await createPool().connect();
  try {
    await client.query('BEGIN');
    const user = await client.query<{ id: number }>('SELECT id FROM users WHERE uid=$1', [ownerUid]);
    if (!user.rowCount) throw new Error('Payout owner account does not exist.');
    const userId = Number(user.rows[0].id);
    const request = await client.query<{ id: string; status: string; owner_approval_audit_ref: string | null }>(
      `SELECT id::text,status,owner_approval_audit_ref FROM payout_requests
        WHERE user_id=$1 AND id=$2 FOR UPDATE`,
      [userId, input.payoutRequestId],
    );
    if (!request.rowCount) throw new Error('Payout request was not found for this owner.');
    const row = request.rows[0];
    if (row.status === 'owner_approved' && row.owner_approval_audit_ref === approvalReference) {
      await client.query('COMMIT');
      return { id: row.id, status: 'owner_approved', replayed: true };
    }
    if (row.status !== 'requested') throw new Error('Only a requested payout can receive owner approval.');
    await client.query(
      `UPDATE payout_requests SET status='owner_approved',owner_approved_at=now(),
        owner_approval_audit_ref=$3,updated_at=now()
        WHERE user_id=$1 AND id=$2 AND status='requested'`,
      [userId, row.id, approvalReference],
    );
    await client.query(
      `INSERT INTO payout_request_events
        (user_id,payout_request_id,event_type,actor_uid,audit_reference,details)
       VALUES ($1,$2,'owner_approved',$3,$4,'{}'::jsonb)`,
      [userId, row.id, ownerUid, approvalReference],
    );
    await client.query('COMMIT');
    return { id: row.id, status: 'owner_approved', replayed: false };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
