import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const enabled = process.env.JERRY_GSC_ACCEPTANCE_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';

test('customer delivery acceptance is atomic under concurrent PostgreSQL requests', {
  skip: !enabled ? 'Set JERRY_GSC_ACCEPTANCE_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(
    process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.',
  );

  const { pool } = await import('./index.ts');
  const { PostgresGscCommerceOrderRepository } = await import('./gscCommerceOrderRepository.ts');
  const { PostgresGscCustomerIdentityBindingStore } = await import('./gscCustomerIdentityBindingStore.ts');

  const suffix = randomUUID();
  const ownerUid = `gsc-acceptance-owner-${suffix}`;
  const firebaseUid = `gsc-acceptance-customer-${suffix}`;
  const email = `gsc-acceptance-${suffix}@example.invalid`;
  const secret = `disposable-test-secret-${suffix}-must-be-at-least-32-bytes`;
  const repository = new PostgresGscCommerceOrderRepository(pool, ownerUid, secret);
  const identityStore = new PostgresGscCustomerIdentityBindingStore(pool, ownerUid, secret);

  const customer = await repository.createCustomer({
    displayName: 'Disposable acceptance test customer',
    email,
    countryCode: 'US',
    consentReference: `test-consent-${suffix}`,
  });
  const binding = await identityStore.bindVerifiedIdentity(firebaseUid, email);
  assert.equal(binding.customerId, customer.id);

  const offerId = randomUUID();
  await pool.query(
    `INSERT INTO jerry_gsc_commerce_offers
      (owner_uid,offer_id,brand,offer_type,sales_model,title,status,amount_minor_units,
       currency,eligible_countries,terms_version,owner_approval_ref,approved_by_uid,approved_at)
     VALUES ($1,$2,'personal','digital_product','direct_digital',$3,'approved',1000,
       'USD',ARRAY['US']::text[],'test-v1',$4,$1,now())`,
    [ownerUid, offerId, `Disposable acceptance offer ${suffix}`, `approval-${suffix}`],
  );

  // Every approved offer must carry its immutable canonical terms artifact.
  // The integration fixture creates the same owner/offer/version binding as production.
  await pool.query(
    `INSERT INTO jerry_gsc_commerce_offer_terms
      (owner_uid,offer_id,terms_version,terms_content,terms_sha256,created_by_uid)
     VALUES ($1,$2,'test-v1',$3,$4,$1)`,
    [
      ownerUid,
      offerId,
      'Disposable integration-test terms: delivery and acceptance are tested only.',
      'c'.repeat(64),
    ],
  );

  async function createDeliveredOrder(label: string) {
    const order = await repository.createDraftOrder({
      customerId: customer.id,
      offerId,
      idempotencyKey: `acceptance-${label}-${suffix}`,
    });
    const deliveryId = randomUUID();
    const deliveryEventId = randomUUID();
    const artifactId = `artifact-${label}-${suffix}`;
    const artifactSha256 = 'a'.repeat(64);

    await pool.query(
      `UPDATE jerry_gsc_commerce_orders
          SET status='delivered', owner_approval_ref=$3, payment_reference=$4, updated_at=now()
        WHERE owner_uid=$1 AND order_id=$2`,
      [ownerUid, order.id, `delivery-approval-${suffix}`, `test-payment-${label}-${suffix}`],
    );
    await pool.query(
      `INSERT INTO jerry_gsc_commerce_order_events
        (event_id,owner_uid,order_id,event_type,actor_uid,details)
       VALUES ($1,$2,$3,'delivered',$2,$4::jsonb)`,
      [deliveryEventId, ownerUid, order.id, JSON.stringify({ deliveryId, artifactId, testOnly: true })],
    );
    await pool.query(
      `INSERT INTO jerry_gsc_order_delivery_artifacts
        (delivery_id,owner_uid,order_id,customer_id,artifact_id,artifact_version,
         artifact_sha256,delivery_event_id,delivered_by_uid)
       VALUES ($1,$2,$3,$4,$5,1,$6,$7,$2)`,
      [deliveryId, ownerUid, order.id, customer.id, artifactId, artifactSha256, deliveryEventId],
    );
    return order.id;
  }

  const lookupOrderId = await createDeliveredOrder('artifact-lookup');
  const customerArtifact = await repository.getCustomerDeliveryArtifact(customer.id, lookupOrderId);
  assert.deepEqual(customerArtifact, {
    artifactId: `artifact-artifact-lookup-${suffix}`,
    artifactVersion: 1,
    artifactSha256: 'a'.repeat(64),
  });
  const foreignCustomerArtifact = await repository.getCustomerDeliveryArtifact(
    `foreign-customer-${suffix}`, lookupOrderId,
  );
  assert.equal(foreignCustomerArtifact, null);

  const distinctKeyOrderId = await createDeliveredOrder('distinct-keys');
  const distinctKeyResults = await Promise.allSettled([
    repository.acceptCustomerDelivery(distinctKeyOrderId, firebaseUid, `request-a-${suffix}`),
    repository.acceptCustomerDelivery(distinctKeyOrderId, firebaseUid, `request-b-${suffix}`),
  ]);
  assert.equal(distinctKeyResults.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(distinctKeyResults.filter(result => result.status === 'rejected').length, 1);

  const replayOrderId = await createDeliveredOrder('same-key');
  const replayResults = await Promise.all([
    repository.acceptCustomerDelivery(replayOrderId, firebaseUid, `request-replay-${suffix}`),
    repository.acceptCustomerDelivery(replayOrderId, firebaseUid, `request-replay-${suffix}`),
  ]);
  assert.equal(replayResults.filter(result => result.replayed === false).length, 1);
  assert.equal(replayResults.filter(result => result.replayed === true).length, 1);

  const persisted = await pool.query<{
    status: string; acceptanceCount: string; acceptedEventCount: string;
  }>(
    `SELECT o.status,
            (SELECT count(*)::text FROM jerry_gsc_order_delivery_acceptances a
              WHERE a.owner_uid=o.owner_uid AND a.order_id=o.order_id) AS "acceptanceCount",
            (SELECT count(*)::text FROM jerry_gsc_commerce_order_events e
              WHERE e.owner_uid=o.owner_uid AND e.order_id=o.order_id AND e.event_type='accepted') AS "acceptedEventCount"
       FROM jerry_gsc_commerce_orders o
      WHERE o.owner_uid=$1 AND o.order_id=$2`,
    [ownerUid, distinctKeyOrderId],
  );
  assert.equal(persisted.rows[0]?.status, 'accepted');
  assert.equal(persisted.rows[0]?.acceptanceCount, '1');
  assert.equal(persisted.rows[0]?.acceptedEventCount, '1');

  const replayPersisted = await pool.query<{ acceptanceCount: string; acceptedEventCount: string }>(
    `SELECT
       (SELECT count(*)::text FROM jerry_gsc_order_delivery_acceptances
         WHERE owner_uid=$1 AND order_id=$2) AS "acceptanceCount",
       (SELECT count(*)::text FROM jerry_gsc_commerce_order_events
         WHERE owner_uid=$1 AND order_id=$2 AND event_type='accepted') AS "acceptedEventCount"`,
    [ownerUid, replayOrderId],
  );
  assert.equal(replayPersisted.rows[0]?.acceptanceCount, '1');
  assert.equal(replayPersisted.rows[0]?.acceptedEventCount, '1');

  // Evidence rows must remain immutable after successful delivery and acceptance.
  // Exercise the actual PostgreSQL triggers, not only repository-level guards.
  const immutableChecks = [
    {
      label: 'delivered artifact update',
      sql: `UPDATE jerry_gsc_order_delivery_artifacts
               SET artifact_sha256=repeat('b',64)
             WHERE owner_uid=$1 AND order_id=$2`,
    },
    {
      label: 'delivered artifact delete',
      sql: `DELETE FROM jerry_gsc_order_delivery_artifacts
             WHERE owner_uid=$1 AND order_id=$2`,
    },
    {
      label: 'customer acceptance update',
      sql: `UPDATE jerry_gsc_order_delivery_acceptances
               SET request_sha256=repeat('b',64)
             WHERE owner_uid=$1 AND order_id=$2`,
    },
    {
      label: 'customer acceptance delete',
      sql: `DELETE FROM jerry_gsc_order_delivery_acceptances
             WHERE owner_uid=$1 AND order_id=$2`,
    },
  ];
  for (const check of immutableChecks) {
    await assert.rejects(
      pool.query(check.sql, [ownerUid, replayOrderId]),
      /immutable/i,
      `PostgreSQL must reject ${check.label}`,
    );
  }

  const immutableEvidence = await pool.query<{
    deliveryCount: string;
    acceptanceCount: string;
  }>(
    `SELECT
       (SELECT count(*)::text FROM jerry_gsc_order_delivery_artifacts
         WHERE owner_uid=$1 AND order_id=$2) AS "deliveryCount",
       (SELECT count(*)::text FROM jerry_gsc_order_delivery_acceptances
         WHERE owner_uid=$1 AND order_id=$2) AS "acceptanceCount"`,
    [ownerUid, replayOrderId],
  );
  assert.equal(immutableEvidence.rows[0]?.deliveryCount, '1');
  assert.equal(immutableEvidence.rows[0]?.acceptanceCount, '1');

});
