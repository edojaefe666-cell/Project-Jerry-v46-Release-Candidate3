import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const enabled = process.env.JERRY_FLUTTERWAVE_ORDER_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';

test('Flutterwave payment order creation is owner-scoped and idempotent', {
  skip: !enabled ? 'Set JERRY_FLUTTERWAVE_ORDER_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async (t) => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');
  const { pool } = await import('./index.ts');
  const { getOrCreateUser } = await import('./users.ts');
  const { createOrGetFlutterwavePaymentOrder, claimFlutterwaveCheckoutInitialization, attachFlutterwaveCheckout, markFlutterwaveCheckoutNeedsReview } = await import('./flutterwavePaymentOrderStore.ts');
  const previousAccountRef = process.env.FLUTTERWAVE_ACCOUNT_REF;
  const previousMode = process.env.FLUTTERWAVE_MODE;
  const previousEmailHmacSecret = process.env.JERRY_GSC_CUSTOMER_EMAIL_HMAC_SECRET;
  process.env.JERRY_GSC_CUSTOMER_EMAIL_HMAC_SECRET = 'integration-test-gsc-customer-email-hmac-secret-32-bytes';
  process.env.FLUTTERWAVE_MODE = 'test';
  const suffix = randomUUID();
  process.env.FLUTTERWAVE_ACCOUNT_REF = `test-account-${suffix}`;
  t.after(() => {
    if (previousAccountRef === undefined) delete process.env.FLUTTERWAVE_ACCOUNT_REF;
    else process.env.FLUTTERWAVE_ACCOUNT_REF = previousAccountRef;
    if (previousMode === undefined) delete process.env.FLUTTERWAVE_MODE;
    else process.env.FLUTTERWAVE_MODE = previousMode;
    if (previousEmailHmacSecret === undefined) delete process.env.JERRY_GSC_CUSTOMER_EMAIL_HMAC_SECRET;
    else process.env.JERRY_GSC_CUSTOMER_EMAIL_HMAC_SECRET = previousEmailHmacSecret;
  });
  const uid = `flutterwave-order-${suffix}`;
  const otherUid = `flutterwave-order-other-${suffix}`;
  const email = `checkout-${suffix}@example.invalid`;
  const owner = await getOrCreateUser(uid, email);
  const other = await getOrCreateUser(otherUid, `other-${email}`);
  t.after(async () => {
    await pool.query('DELETE FROM payment_orders WHERE user_id = ANY($1::int[])', [[owner.id, other.id]]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [[owner.id, other.id]]);
  });

  const input = {
    ownerUid: uid, ownerEmail: email, idempotencyKey: `intent-${suffix}`, offerId: randomUUID(),
    acceptedTermsVersion: '2026-12-v1', amountMinorUnits: '12500', currency: 'USD' as const, customerEmail: 'buyer@example.com',
  };
  const first = await createOrGetFlutterwavePaymentOrder(input);
  const replay = await createOrGetFlutterwavePaymentOrder(input);
  assert.equal(first.id, replay.id);
  assert.equal(replay.status, 'created');
  const persistedEnvironment = await pool.query('SELECT environment,metadata_json FROM payment_orders WHERE user_id=$1 AND id=$2', [owner.id, first.id]);
  assert.equal(persistedEnvironment.rows[0].environment, 'test');
  assert.match(persistedEnvironment.rows[0].metadata_json.customerEmailHmac, /^[a-f0-9]{64}$/);
  assert.equal(persistedEnvironment.rows[0].metadata_json.customerEmail, undefined);
  process.env.FLUTTERWAVE_MODE = 'live';
  await assert.rejects(createOrGetFlutterwavePaymentOrder(input), /different payment provider or provider account/);
  process.env.FLUTTERWAVE_MODE = 'test';
  process.env.FLUTTERWAVE_ACCOUNT_REF = `different-account-${suffix}`;
  await assert.rejects(
    createOrGetFlutterwavePaymentOrder(input),
    /different payment provider or provider account/,
  );
  process.env.FLUTTERWAVE_ACCOUNT_REF = `test-account-${suffix}`;
  await assert.rejects(
    createOrGetFlutterwavePaymentOrder({ ...input, amountMinorUnits: '12501' }),
    /different payment intent/,
  );
  await assert.rejects(
    createOrGetFlutterwavePaymentOrder({ ...input, offerId: randomUUID() }),
    /different payment intent/,
  );
  await assert.rejects(
    createOrGetFlutterwavePaymentOrder({ ...input, acceptedTermsVersion: '2027-01-v2' }),
    /different payment intent/,
  );

  const recoveryOrder = await createOrGetFlutterwavePaymentOrder({
    ...input, idempotencyKey: `recovery-${suffix}`,
  });
  const claimed = await claimFlutterwaveCheckoutInitialization({ ownerUid: uid, orderId: recoveryOrder.id });
  assert.equal(claimed.kind, 'initialize');
  assert.equal(claimed.order.status, 'checkout_initializing');
  await assert.rejects(
    claimFlutterwaveCheckoutInitialization({ ownerUid: uid, orderId: recoveryOrder.id }),
    /already in progress or requires provider reconciliation/,
  );
  await markFlutterwaveCheckoutNeedsReview({ ownerUid: uid, orderId: recoveryOrder.id });
  await assert.rejects(
    claimFlutterwaveCheckoutInitialization({ ownerUid: uid, orderId: recoveryOrder.id }),
    /already in progress or requires provider reconciliation/,
  );

  const completedOrder = await createOrGetFlutterwavePaymentOrder({
    ...input, idempotencyKey: `completed-${suffix}`,
  });
  const completedClaim = await claimFlutterwaveCheckoutInitialization({ ownerUid: uid, orderId: completedOrder.id });
  assert.equal(completedClaim.kind, 'initialize');
  await attachFlutterwaveCheckout({
    ownerUid: uid,
    orderId: completedOrder.id,
    providerPaymentRef: completedOrder.id,
    checkoutReference: 'https://checkout.flutterwave.com/v3/hosted/pay/test-session',
  });
  const replayClaim = await claimFlutterwaveCheckoutInitialization({ ownerUid: uid, orderId: completedOrder.id });
  assert.equal(replayClaim.kind, 'existing');
  assert.equal(replayClaim.order.checkoutReference, 'https://checkout.flutterwave.com/v3/hosted/pay/test-session');

  const isolated = await createOrGetFlutterwavePaymentOrder({
    ...input, ownerUid: otherUid, ownerEmail: `other-${email}`,
  });
  assert.notEqual(isolated.id, first.id);
  assert.equal(isolated.userId, other.id);
});
