import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { postJournalEntry } from './journal.ts';
import { fetchFlutterwaveSettlement, validateFlutterwaveSettlementAllocation } from '../lib/flutterwaveSettlement.ts';
import { flutterwaveModeLabel } from '../lib/flutterwaveModePolicy.ts';
import { validateGscOrderTransition, type GscOrderStatus } from '../lib/gscCommerceOrderPolicy.ts';

async function markLinkedCommerceOrderPaid(input: {
  ownerUid: string; paymentOrderId: string; journalEntryId: string;
}): Promise<void> {
  const client = await createPool().connect();
  try {
    await client.query('BEGIN');
    const linked = await client.query<{
      order_id: string; status: GscOrderStatus; owner_approval_ref: string | null;
    }>(
      `SELECT order_id,status,owner_approval_ref
         FROM jerry_gsc_commerce_orders
        WHERE owner_uid=$1 AND payment_reference=$2
        FOR UPDATE`,
      [input.ownerUid, input.paymentOrderId],
    );
    const order = linked.rows[0];
    if (!order) {
      await client.query('COMMIT');
      return; // Older standalone payment orders have no GSC commerce-order link.
    }
    if (order.status === 'paid') {
      await client.query('COMMIT');
      return;
    }
    validateGscOrderTransition(order.status, 'paid', {
      ownerUid: input.ownerUid, actorUid: input.ownerUid,
      paymentReference: input.paymentOrderId, paymentVerified: true,
    });
    await client.query(
      `UPDATE jerry_gsc_commerce_orders SET status='paid',updated_at=now()
        WHERE owner_uid=$1 AND order_id=$2 AND payment_reference=$3 AND status='awaiting_payment'`,
      [input.ownerUid, order.order_id, input.paymentOrderId],
    );
    await client.query(
      `INSERT INTO jerry_gsc_commerce_order_events
        (event_id,owner_uid,order_id,event_type,actor_uid,approval_reference,details)
       VALUES ($1,$2,$3,'payment_settled',$4,$5,$6::jsonb)`,
      [randomUUID(), input.ownerUid, order.order_id, input.ownerUid,
       order.owner_approval_ref,
       JSON.stringify({ canonicalPaymentOrderId: input.paymentOrderId, journalEntryId: input.journalEntryId })],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function reconcileFlutterwaveSettlementForOrder(input: {
  ownerUid: string;
  orderId: string;
  settlementId: string;
}): Promise<{ allocationId: string; journalEntryId: string; currency: 'USD' | 'NGN'; grossMinorUnits: string; feeMinorUnits: string; netMinorUnits: string; replayed: boolean }> {
  if (flutterwaveModeLabel() === 'disabled') throw new Error('Settlement reconciliation requires an explicitly configured test mode or the separately owner-enabled live mode.');
  if (!/^[0-9a-f-]{36}$/i.test(input.orderId) || !/^[1-9][0-9]*$/.test(input.settlementId)) {
    throw new Error('A valid canonical payment order and Flutterwave settlement ID are required.');
  }
  const accountRef = process.env.FLUTTERWAVE_ACCOUNT_REF?.trim();
  const accountId = process.env.FLUTTERWAVE_ACCOUNT_ID?.trim();
  const secretKey = process.env.FLUTTERWAVE_SECRET_KEY?.trim();
  if (!accountRef || !accountId || !secretKey) throw new Error('Flutterwave merchant account identity and server secret are required.');

  const pool = createPool();
  const orderResult = await pool.query<{
    id: string; userId: number; amountMinorUnits: string; currency: 'USD' | 'NGN';
    status: string; providerPaymentRef: string | null; environment: string;
  }>(
    `SELECT p.id, p.user_id AS "userId", p.amount_minor_units::text AS "amountMinorUnits",
            p.currency, p.status, p.provider_payment_ref AS "providerPaymentRef", p.environment
       FROM payment_orders p JOIN users u ON u.id=p.user_id
      WHERE p.id=$1 AND u.uid=$2 AND p.provider='flutterwave'
        AND p.provider_account_ref=$3
      LIMIT 1`,
    [input.orderId, input.ownerUid, accountRef],
  );
  const order = orderResult.rows[0];
  if (!order) throw new Error('Flutterwave payment order was not found for this owner and merchant account.');
  if (order.environment !== process.env.FLUTTERWAVE_MODE) throw new Error('Payment order environment differs from the active Flutterwave environment; settlement reconciliation is blocked.');
  if (!['provider_confirmed','settled','ledger_posted'].includes(order.status) || !order.providerPaymentRef) {
    throw new Error('Only an independently provider-confirmed payment can enter settlement reconciliation.');
  }

  const event = await pool.query<{ providerEventId: string }>(
    `SELECT provider_event_id AS "providerEventId" FROM payment_provider_events
      WHERE user_id=$1 AND payment_order_id=$2 AND provider='flutterwave'
        AND provider_account_ref=$3 AND provider_payment_ref=$4
        AND processing_status='processed'
      ORDER BY received_at DESC LIMIT 1`,
    [order.userId, order.id, accountRef, order.providerPaymentRef],
  );
  const transactionId = event.rows[0]?.providerEventId;
  if (!transactionId || !/^[1-9][0-9]*$/.test(transactionId)) {
    throw new Error('A processed, independently verified Flutterwave transaction event is required.');
  }

  const settlement = await fetchFlutterwaveSettlement({ secretKey, settlementId: input.settlementId });
  const allocation = validateFlutterwaveSettlementAllocation({
    settlement,
    expectedAccountId: accountId,
    expectedAccountRef: accountRef,
    expectedTransactionRef: order.providerPaymentRef,
    expectedTransactionId: transactionId,
    expectedAmountMinorUnits: order.amountMinorUnits,
    expectedCurrency: order.currency,
  });

  const id = randomUUID();
  const inserted = await pool.query<{ id: string; evidenceSha256: string; status: string; journalEntryId: string | null; grossMinorUnits: string; feeMinorUnits: string; netMinorUnits: string; currency: 'USD' | 'NGN' }>(
    `INSERT INTO payment_settlement_allocations
      (id,user_id,payment_order_id,provider,provider_account_ref,provider_account_id,
       provider_settlement_ref,provider_transaction_ref,provider_transaction_id,
       provider_settlement_status,gross_minor_units,app_fee_minor_units,
       merchant_fee_minor_units,stamp_duty_minor_units,chargeback_minor_units,
       refund_minor_units,fee_minor_units,net_minor_units,currency,evidence_sha256,
       independently_verified_at,status)
     VALUES ($1,$2,$3,'flutterwave',$4,$5,$6,$7,$8,'completed',
       $9::bigint,$10::bigint,$11::bigint,$12::bigint,$13::bigint,$14::bigint,
       $15::bigint,$16::bigint,$17,$18,now(),'verified')
     ON CONFLICT (user_id,payment_order_id) DO NOTHING
     RETURNING id::text,evidence_sha256 AS "evidenceSha256",status,
       journal_entry_id::text AS "journalEntryId",gross_minor_units::text AS "grossMinorUnits",
       fee_minor_units::text AS "feeMinorUnits",net_minor_units::text AS "netMinorUnits",currency`,
    [id, order.userId, order.id, allocation.providerAccountRef, allocation.providerAccountId,
     allocation.providerSettlementRef, allocation.providerTransactionRef, allocation.providerTransactionId,
     allocation.grossMinorUnits, allocation.appFeeMinorUnits, allocation.merchantFeeMinorUnits,
     allocation.stampDutyMinorUnits, allocation.chargebackMinorUnits, allocation.refundMinorUnits,
     allocation.feeMinorUnits, allocation.netMinorUnits, allocation.currency, allocation.evidenceSha256],
  );
  const stored = inserted.rows[0] ?? (await pool.query<{
    id: string; evidenceSha256: string; status: string; journalEntryId: string | null;
    grossMinorUnits: string; feeMinorUnits: string; netMinorUnits: string; currency: 'USD' | 'NGN';
  }>(
    `SELECT id::text AS id,evidence_sha256 AS "evidenceSha256",status,
            journal_entry_id::text AS "journalEntryId",
            gross_minor_units::text AS "grossMinorUnits",fee_minor_units::text AS "feeMinorUnits",
            net_minor_units::text AS "netMinorUnits",currency
       FROM payment_settlement_allocations WHERE user_id=$1 AND payment_order_id=$2`,
    [order.userId, order.id],
  )).rows[0];
  if (!stored) throw new Error('Settlement allocation could not be persisted.');
  if (stored.evidenceSha256 !== allocation.evidenceSha256) {
    await pool.query(
      `UPDATE payment_settlement_allocations SET status='review',updated_at=now()
        WHERE user_id=$1 AND id=$2 AND status='verified'`,
      [order.userId, stored.id],
    );
    throw new Error('A different settlement record is already attached to this order; manual review is required.');
  }
  if (stored.status === 'review') throw new Error('Settlement allocation is held for manual review.');
  if (stored.status === 'ledger_posted' && stored.journalEntryId) {
    await markLinkedCommerceOrderPaid({
      ownerUid: input.ownerUid, paymentOrderId: order.id, journalEntryId: stored.journalEntryId,
    });
    return {
      allocationId: stored.id, journalEntryId: stored.journalEntryId, currency: stored.currency,
      grossMinorUnits: stored.grossMinorUnits, feeMinorUnits: stored.feeMinorUnits,
      netMinorUnits: stored.netMinorUnits, replayed: true,
    };
  }

  const settlementState = await pool.query(
    `UPDATE payment_orders SET status='settled',updated_at=now()
      WHERE id=$1 AND user_id=$2 AND status IN ('provider_confirmed','settled')`,
    [order.id, order.userId],
  );
  if (settlementState.rowCount !== 1) {
    throw new Error('Canonical payment order is no longer eligible for settlement posting.');
  }

  const asset = allocation.currency;
  const lines = [
    { accountCode: `asset:cash:flutterwave:settlement:${process.env.FLUTTERWAVE_MODE}:${asset}`, asset, debitUnits: allocation.netMinorUnits },
    ...(BigInt(allocation.feeMinorUnits) > 0n ? [{ accountCode: `expense:payment-fees:flutterwave:${asset}`, asset, debitUnits: allocation.feeMinorUnits }] : []),
    ...(BigInt(allocation.chargebackMinorUnits) > 0n ? [{ accountCode: `expense:chargebacks:flutterwave:${asset}`, asset, debitUnits: allocation.chargebackMinorUnits }] : []),
    ...(BigInt(allocation.refundMinorUnits) > 0n ? [{ accountCode: `contra-revenue:refunds:flutterwave:${asset}`, asset, debitUnits: allocation.refundMinorUnits }] : []),
    { accountCode: `income:global-sales:flutterwave:${asset}`, asset, creditUnits: allocation.grossMinorUnits },
  ];
  const journal = await postJournalEntry({
    uid: input.ownerUid,
    idempotencyKey: `flutterwave-settlement-allocation:${stored.id}`,
    description: `Flutterwave settled payment ${order.id} (${asset})`,
    lines,
  });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const lock = await client.query(
      `SELECT status,journal_entry_id::text FROM payment_settlement_allocations
        WHERE user_id=$1 AND id=$2 FOR UPDATE`,
      [order.userId, stored.id],
    );
    const current = lock.rows[0];
    if (!current) throw new Error('Settlement allocation disappeared before ledger linking.');
    if (current.journal_entry_id && current.journal_entry_id !== journal.id) {
      throw new Error('Settlement allocation is linked to a different journal entry.');
    }
    await client.query(
      `UPDATE payment_settlement_allocations
          SET status='ledger_posted',journal_entry_id=$3,updated_at=now()
        WHERE user_id=$1 AND id=$2 AND status='verified'`,
      [order.userId, stored.id, journal.id],
    );
    await client.query(
      `UPDATE payment_orders SET status='ledger_posted',updated_at=now()
        WHERE id=$1 AND user_id=$2 AND status IN ('settled','ledger_posted')`,
      [order.id, order.userId],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  await markLinkedCommerceOrderPaid({
    ownerUid: input.ownerUid, paymentOrderId: order.id, journalEntryId: journal.id,
  });
  return {
    allocationId: stored.id, journalEntryId: journal.id, currency: asset,
    grossMinorUnits: allocation.grossMinorUnits, feeMinorUnits: allocation.feeMinorUnits,
    netMinorUnits: allocation.netMinorUnits, replayed: journal.replayed,
  };
}
