import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const enabled = process.env.JERRY_BUSINESS_REVERSAL_TEST_DATABASE === '1';

test('verified USD provider reversals are owner-scoped, idempotent and capped by the original receipt', {
  skip: !enabled ? 'Requires a disposable PostgreSQL database with Jerry migrations applied.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(/test|tenant/i.test(process.env.SQL_DB_NAME ?? ''));
  const { createPool } = await import('./index.ts');
  const { linkVerifiedBusinessFinancialReversalForUser } = await import('./businessFinancialReversal.ts');
  const { listVerifiedProviderRevenueEventsForUser } = await import('./businessEventRevenueAttribution.ts');
  const pool = createPool();
  const suffix = randomUUID();
  const owner = { uid: 'business-reversal-' + suffix, email: 'business-reversal-' + suffix + '@example.invalid' };
  const ids = {
    receipt: randomUUID(), refund: randomUUID(), chargeback: randomUUID(),
    over: randomUUID(), wrongProvider: randomUUID(),
  };
  try {
    await pool.query('INSERT INTO users(uid,email) VALUES($1,$2)', [owner.uid, owner.email]);
    const user = await pool.query('SELECT id FROM users WHERE uid=$1', [owner.uid]);
    const userId = user.rows[0].id;
    const insertEvent = (id: string, type: string, amount: number, provider = 'stripe') => pool.query(
      `INSERT INTO jerry_business_financial_events
        (id,user_id,event_type,status,amount_minor,currency,usd_amount_minor,occurred_at,verified_at,
         source,provider_reference,evidence_reference,evidence_sha256,idempotency_key,metadata)
       VALUES($1,$2,$3,'verified',$4,'USD',$4,now(),now(),$5,$6,$7,repeat('a',64),$8,'{}'::jsonb)`,
      [id,userId,type,amount,provider,'provider-ref-' + id,'test://provider-event/' + id,'test-idempotency-' + id],
    );
    await insertEvent(ids.receipt, 'receipt', 10000);
    await insertEvent(ids.refund, 'refund', 3000);
    await insertEvent(ids.chargeback, 'chargeback', 7000);
    await insertEvent(ids.over, 'refund', 1);
    await insertEvent(ids.wrongProvider, 'refund', 1, 'paypal');

    const first = await linkVerifiedBusinessFinancialReversalForUser({
      ...owner, receiptEventId: ids.receipt, reversalEventId: ids.refund,
    });
    assert.equal(first.duplicate, false);
    assert.equal(first.cumulativeReversedMinor, '3000');
    assert.equal(first.remainingReceiptMinor, '7000');

    const replay = await linkVerifiedBusinessFinancialReversalForUser({
      ...owner, receiptEventId: ids.receipt, reversalEventId: ids.refund,
    });
    assert.equal(replay.duplicate, true);
    assert.equal(replay.cumulativeReversedMinor, '3000');

    const second = await linkVerifiedBusinessFinancialReversalForUser({
      ...owner, receiptEventId: ids.receipt, reversalEventId: ids.chargeback,
    });
    assert.equal(second.cumulativeReversedMinor, '10000');
    assert.equal(second.remainingReceiptMinor, '0');

    await pool.query(
      `INSERT INTO jerry_business_financial_event_attribution_audit
        (user_id,financial_event_id,request_key,goal_id,venture_id,action)
       VALUES ($1,$2,$3,'goal-test','venture-test','attributed')`,
      [userId, ids.receipt, 'reversal-report-' + suffix],
    );
    const listed = await listVerifiedProviderRevenueEventsForUser(owner);
    const reported = listed.find(item => item.financialEventId === ids.receipt);
    assert.ok(reported);
    assert.equal(reported.grossUsdRevenue, 100);
    assert.equal(reported.reversedUsdRevenue, 100);
    assert.equal(reported.usdRevenue, 0);
    assert.equal(reported.goalId, 'goal-test');

    await assert.rejects(() => linkVerifiedBusinessFinancialReversalForUser({
      ...owner, receiptEventId: ids.receipt, reversalEventId: ids.over,
    }), /cannot exceed the original receipt/);
    await assert.rejects(() => linkVerifiedBusinessFinancialReversalForUser({
      ...owner, receiptEventId: ids.receipt, reversalEventId: ids.wrongProvider,
    }), /same provider/);

    await assert.rejects(() => pool.query(
      'UPDATE jerry_business_financial_event_reversals SET amount_minor=1 WHERE reversal_event_id=$1',
      [ids.refund],
    ), /append-only/);
  } finally {
    await pool.query('DELETE FROM jerry_business_financial_event_attribution_audit WHERE financial_event_id = ANY($1::text[])', [Object.values(ids)]);
    await pool.query('DELETE FROM jerry_business_financial_event_reversals WHERE reversal_event_id = ANY($1::text[])', [Object.values(ids)]);
    await pool.query('DELETE FROM jerry_business_financial_events WHERE id = ANY($1::text[])', [Object.values(ids)]);
    await pool.query('DELETE FROM users WHERE uid=$1', [owner.uid]);
    await pool.end();
  }
});
