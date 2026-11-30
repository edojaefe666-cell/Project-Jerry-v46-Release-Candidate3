import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const enabled = process.env.JERRY_PAYSTACK_ORDER_TEST_DATABASE === '1';
test('PostgreSQL enforces exact Paystack FX valuation evidence', {
  skip: !enabled ? 'Requires disposable Paystack PostgreSQL integration database.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(/test|tenant/i.test(process.env.SQL_DB_NAME ?? ''));
  const { createPool } = await import('./index.ts');
  const pool = createPool();
  const client = await pool.connect();
  const suffix = randomUUID();
  const uid = 'fx-trigger-' + suffix;
  const email = 'fx-trigger-' + suffix + '@example.invalid';
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const user = await client.query('INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id', [uid,email]);
    const userId = user.rows[0].id;
    const orderId = randomUUID();
    const eventId = randomUUID();
    const settlementId = randomUUID();
    const transactionId = Number(BigInt(Date.now()) * 1000n + 321n);
    const reference = 'fx_trigger_' + suffix.replaceAll('-','');

    await client.query(
      "INSERT INTO jerry_payment_orders (id,user_id,provider,provider_reference,amount_minor,currency,purpose,status,expires_at,settled_at) VALUES($1,$2,'paystack',$3,100000,'NGN','FX trigger integration fixture','settled',now()+interval '1 hour',now())",
      [orderId,userId,reference],
    );
    await client.query(
      "INSERT INTO jerry_payment_settlements (id,order_id,user_id,provider,provider_reference,provider_transaction_id,amount_minor,currency,paid_at,verified_at,evidence_reference,evidence_sha256) VALUES($1,$2,$3,'paystack',$4,$5,100000,'NGN',now()-interval '10 minutes',now(),'test://settlement',repeat('a',64))",
      [settlementId,orderId,userId,reference,transactionId],
    );
    await client.query(
      "INSERT INTO jerry_business_financial_events (id,user_id,event_type,status,amount_minor,currency,occurred_at,source,provider_reference,evidence_reference,evidence_sha256,idempotency_key,metadata) VALUES($1,$2,'receipt','pending',100000,'NGN',now()-interval '10 minutes','paystack',$3,'test://settlement',repeat('a',64),$4,'{}'::jsonb)",
      [eventId,userId,reference,'paystack:settlement:' + transactionId],
    );

    const insertEvidence = (id: string, usdAmount: number, txId = transactionId) => client.query(
      "INSERT INTO jerry_fx_valuation_evidence (id,user_id,source_financial_event_id,provider_transaction_id,quote_id,quote_digest,source,ngn_per_usd,quote_observed_at,quote_valid_until,quote_verified_at,source_evidence_reference,source_evidence_sha256,source_amount_minor,usd_amount_minor,rounding) VALUES($1,$2,$3,$4,$5,repeat('b',64),'official_bank_rate',1500,now()-interval '30 minutes',now()+interval '30 minutes',now()-interval '5 minutes','test://fx',repeat('c',64),100000,$6,'down_to_nearest_usd_cent')",
      [id,userId,eventId,txId,'quote-' + id,usdAmount],
    );

    await insertEvidence(randomUUID(),66);
    await client.query('SAVEPOINT bad_usd');
    await assert.rejects(() => insertEvidence(randomUUID(),67), /conservative integer-cent conversion/);
    await client.query('ROLLBACK TO SAVEPOINT bad_usd');

    await client.query('SAVEPOINT bad_transaction');
    await assert.rejects(() => insertEvidence(randomUUID(),66,transactionId + 1), /matching verified Paystack settlement/);
    await client.query('ROLLBACK TO SAVEPOINT bad_transaction');

    await client.query('SAVEPOINT bad_window');
    await assert.rejects(() => client.query(
      "INSERT INTO jerry_fx_valuation_evidence (id,user_id,source_financial_event_id,provider_transaction_id,quote_id,quote_digest,source,ngn_per_usd,quote_observed_at,quote_valid_until,quote_verified_at,source_evidence_reference,source_evidence_sha256,source_amount_minor,usd_amount_minor,rounding) VALUES($1,$2,$3,$4,$5,repeat('d',64),'official_bank_rate',1500,now()-interval '1 hour',now()-interval '20 minutes',now()-interval '5 minutes','test://fx',repeat('e',64),100000,66,'down_to_nearest_usd_cent')",
      [randomUUID(),userId,eventId,transactionId,'expired-' + suffix],
    ), /eligible pending Paystack NGN receipt/);
    await client.query('ROLLBACK TO SAVEPOINT bad_window');
    await client.query('ROLLBACK');
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) {
      try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    }
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
});
