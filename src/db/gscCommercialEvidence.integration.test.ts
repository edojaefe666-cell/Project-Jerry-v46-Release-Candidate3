import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';

const enabled = process.env.JERRY_JOURNAL_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';

async function postJournalFixture(pool: any, userId: number, key: string, description: string, lines: Array<{
  accountCode: string; asset: string; debit: string; credit: string;
}>): Promise<string> {
  const entry = await pool.query(
    `INSERT INTO journal_entries(user_id,idempotency_key,description,status)
     VALUES($1,$2,$3,'draft') RETURNING id::text`,
    [userId, key, description],
  );
  const entryId = entry.rows[0].id as string;
  for (const line of lines) {
    await pool.query(
      `INSERT INTO journal_accounts(user_id,account_code,asset) VALUES($1,$2,$3)
       ON CONFLICT(user_id,account_code,asset) DO NOTHING`,
      [userId, line.accountCode, line.asset],
    );
    const account = await pool.query(
      'SELECT id FROM journal_accounts WHERE user_id=$1 AND account_code=$2 AND asset=$3',
      [userId, line.accountCode, line.asset],
    );
    await pool.query(
      `INSERT INTO journal_lines(user_id,journal_entry_id,account_id,asset,debit_units,credit_units)
       VALUES($1,$2,$3,$4,$5::bigint,$6::bigint)`,
      [userId, entryId, account.rows[0].id, line.asset, line.debit, line.credit],
    );
  }
  await pool.query("UPDATE journal_entries SET status='posted' WHERE user_id=$1 AND id=$2", [userId, entryId]);
  return entryId;
}

test('commercial evidence aggregator verifies accepted customer → provider settlement → immutable journal chain and includes all posted cost categories', {
  skip: !enabled ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'Commercial evidence integration requires a disposable PostgreSQL database.');
  const { createPool } = await import('./index.ts');
  const { getOrCreateUser } = await import('./users.ts');
  const { getGscDailyNetProfitReport } = await import('./gscDailyNetProfitReportStore.ts');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = 'gsc-evidence-' + suffix;
  const ownerEmail = 'gsc-evidence-' + suffix + '@example.invalid';
  const owner = await getOrCreateUser(ownerUid, ownerEmail);
  const customerId = randomUUID();
  const offerId = randomUUID();
  const orderId = randomUUID();
  const paymentId = randomUUID();
  const tokenId = randomUUID();
  const now = new Date();
  const issuedAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 86_400_000).toISOString();
  const day = issuedAt.slice(0, 10);
  const emailHmac = createHash('sha256').update('fixture:' + suffix).digest('hex');
  const settlementHash = createHash('sha256').update('settlement-fixture:' + suffix).digest('hex');
  const accountRef = 'test-account-' + suffix;
  const providerPaymentRef = 'test-payment-' + suffix;
  const settlementRef = 'test-settlement-' + suffix;

  await pool.query(
    `INSERT INTO jerry_gsc_customers
      (owner_uid,customer_id,display_name,contact_email_hmac_sha256,country_code,consent_reference)
     VALUES($1,$2,'Evidence Test Customer',$3,'NG',$4)`,
    [ownerUid, customerId, emailHmac, 'consent-fixture:' + suffix],
  );
  await pool.query(
    `INSERT INTO jerry_gsc_commerce_offers
      (owner_uid,offer_id,brand,offer_type,sales_model,title,status,amount_minor_units,currency,
       eligible_countries,terms_version,owner_approval_ref,approved_by_uid,approved_at)
     VALUES($1,$2,'personal','productized_service','direct_digital','Evidence Test Service','approved',
       50000,'USD',ARRAY['NG'],'v1',$3,$1,now())`,
    [ownerUid, offerId, 'owner-approval:' + suffix],
  );
  await pool.query(
    `INSERT INTO payment_orders
      (id,user_id,idempotency_key,customer_reference,deliverable_reference,provider,provider_account_ref,
       provider_payment_ref,checkout_reference,amount_minor_units,currency,status,metadata_json,environment)
     VALUES($1,$2,$3,$4,$5,'flutterwave',$6,$7,$8,50000,'USD','ledger_posted',$9::jsonb,'test')`,
    [paymentId, owner.id, 'payment:' + suffix, customerId, 'gsc-offer:' + offerId,
     accountRef, providerPaymentRef, 'test-checkout:' + suffix,
     JSON.stringify({ offerId, acceptedTermsVersion: 'v1' })],
  );
  await pool.query(
    `INSERT INTO jerry_gsc_commerce_orders
      (owner_uid,order_id,customer_id,offer_id,status,amount_minor_units,currency,terms_version,
       owner_approval_ref,payment_reference)
     VALUES($1,$2,$3,$4,'accepted',50000,'USD','v1',$5,$6)`,
    [ownerUid, orderId, customerId, offerId, 'owner-approval:' + suffix, paymentId],
  );
  await pool.query(
    `INSERT INTO jerry_gsc_commerce_order_events(event_id,owner_uid,order_id,event_type,actor_uid,details)
     VALUES($1,$2,$3,'delivered',$4,$5::jsonb)`,
    ['delivered:' + suffix, ownerUid, orderId, ownerUid,
     JSON.stringify({ deliveryReference: 'deliverable:' + suffix })],
  );
  await pool.query(
    `INSERT INTO jerry_gsc_customer_acceptance_tokens
      (token_id,owner_uid,order_id,token_sha256,delivery_reference,issued_at,expires_at,consumed_at)
     VALUES($1,$2,$3,$4,$5,$6::timestamptz,$7::timestamptz,$6::timestamptz)`,
    [tokenId, ownerUid, orderId, createHash('sha256').update('consumed-token:' + suffix).digest('hex'),
     'deliverable:' + suffix, issuedAt, expiresAt],
  );
  await pool.query(
    `INSERT INTO jerry_gsc_commerce_order_events(event_id,owner_uid,order_id,event_type,actor_uid,details)
     VALUES($1,$2,$3,'accepted',$4,$5::jsonb)`,
    ['accepted:' + suffix, ownerUid, orderId, 'customer_acceptance:' + tokenId,
     JSON.stringify({
       customerAcceptanceReference: 'customer-acceptance:' + tokenId,
       deliveryReference: 'deliverable:' + suffix, acceptedAt: issuedAt,
       channel: 'single_use_customer_link',
     })],
  );

  const revenueJournalId = await postJournalFixture(pool, owner.id, 'evidence-revenue:' + suffix,
    'Verified settled customer receipt', [
      { accountCode: 'asset:cash:flutterwave:settlement:test:USD', asset: 'USD', debit: '48000', credit: '0' },
      { accountCode: 'expense:payment-fees:flutterwave:USD', asset: 'USD', debit: '2000', credit: '0' },
      { accountCode: 'income:global-sales:flutterwave:USD', asset: 'USD', debit: '0', credit: '50000' },
    ]);
  await pool.query(
    `INSERT INTO payment_settlement_allocations
      (id,user_id,payment_order_id,provider,provider_account_ref,provider_account_id,
       provider_settlement_ref,provider_transaction_ref,provider_transaction_id,provider_settlement_status,
       gross_minor_units,app_fee_minor_units,merchant_fee_minor_units,stamp_duty_minor_units,
       chargeback_minor_units,refund_minor_units,fee_minor_units,net_minor_units,currency,
       evidence_sha256,independently_verified_at,journal_entry_id,status)
     VALUES($1,$2,$3,'flutterwave',$4,'fixture-account-id',$5,$6,'123456','completed',
       50000,0,2000,0,0,0,2000,48000,'USD',$7,now(),$8,'ledger_posted')`,
    [randomUUID(), owner.id, paymentId, accountRef, settlementRef, providerPaymentRef,
     settlementHash, revenueJournalId],
  );

  await postJournalFixture(pool, owner.id, 'evidence-delivery-cost:' + suffix, 'Direct delivery cost', [
    { accountCode: 'expense:delivery:fulfilment:USD', asset: 'USD', debit: '500', credit: '0' },
    { accountCode: 'asset:cash:operating:USD', asset: 'USD', debit: '0', credit: '500' },
  ]);
  await postJournalFixture(pool, owner.id, 'evidence-acquisition-cost:' + suffix, 'Customer acquisition cost', [
    { accountCode: 'expense:acquisition:organic-tools:USD', asset: 'USD', debit: '100', credit: '0' },
    { accountCode: 'asset:cash:operating:USD', asset: 'USD', debit: '0', credit: '100' },
  ]);
  await postJournalFixture(pool, owner.id, 'evidence-operating-cost:' + suffix, 'Operating cost', [
    { accountCode: 'expense:operating:service:USD', asset: 'USD', debit: '300', credit: '0' },
    { accountCode: 'asset:cash:operating:USD', asset: 'USD', debit: '0', credit: '300' },
  ]);
  await postJournalFixture(pool, owner.id, 'evidence-tax-reserve:' + suffix, 'Tax reserve', [
    { accountCode: 'asset:cash:operating:USD', asset: 'USD', debit: '200', credit: '0' },
    { accountCode: 'liability:tax-reserve:USD', asset: 'USD', debit: '0', credit: '200' },
  ]);

  const report = await getGscDailyNetProfitReport({
    ownerUid, date: day, currency: 'USD', targetMinorUnits: '10000',
  });
  assert.equal(report.status, 'NOT_PROVEN', 'A ledger-complete fixture cannot claim all external sources are complete.');
  assert.equal(report.netProfitMinorUnits, null);
  assert.ok(report.evidenceIds.some(id => id.endsWith(':1')) || report.evidenceIds.length >= 5);
  assert.equal(report.blockers.includes('receipt_not_recognized_as_earned_revenue'), false,
    'The fully linked customer acceptance and provider settlement chain should recognize the receipt.');
  assert.ok(report.blockers.includes('cost_or_receipt_coverage_incomplete:operatingCosts'));
  assert.ok(report.includedEntryCount >= 7, 'The report must include the settled receipt, provider fee and separately posted cost categories.');
});
