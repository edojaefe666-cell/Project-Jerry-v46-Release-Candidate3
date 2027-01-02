import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgresGscCommerceOrderRepository } from './gscCommerceOrderRepository.ts';

class FakePool {
  calls: Array<{ sql: string; values: unknown[] }> = [];
  customerRow = { id: 'customer-1', displayName: 'Acme Finance', countryCode: 'US', createdAt: '2026-12-20T00:00:00.000Z' };
  orderRow = { id: 'order-1', status: 'proposal_draft', amountMinorUnits: '2500', currency: 'USD', termsVersion: 'v1', createdAt: '2026-12-20T00:00:00.000Z' };
  priorOrder: Record<string, unknown>[] = [];
  linkOrderRow?: Record<string, unknown>;
  paymentRow?: Record<string, unknown>;
  termsAcceptanceOrderRow = { customerId: 'customer-1', offerId: 'offer-1', termsVersion: 'v1', termsSha256: 'b'.repeat(64), status: 'proposal_approved' };
  termsArtifactRows: Record<string, unknown>[] = [{ termsSha256: 'b'.repeat(64) }];
  priorTermsAcceptanceRows: Record<string, unknown>[] = [];
  deliveryOrderRow = { status: 'in_fulfillment', customer_id: 'customer-1' };
  async query<Row = Record<string, unknown>>(sql: string, values: unknown[] = []) {
    this.calls.push({ sql, values });
    return { rows: [] as Row[] };
  }
  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql: string, values: unknown[] = []) => {
        this.calls.push({ sql, values });
        if (sql.includes('INSERT INTO jerry_gsc_customers')) return { rows: [this.customerRow] as Row[] };
        if (sql.includes('SELECT status, customer_id FROM jerry_gsc_commerce_orders')) return { rows: [this.deliveryOrderRow] as Row[] };
        if (sql.includes("UPDATE jerry_gsc_commerce_orders SET status='delivered'")) return { rows: [{ id: 'order-1', status: 'delivered' }] as Row[] };
        if (sql.includes('INSERT INTO jerry_gsc_order_delivery_artifacts')) return { rows: [{ deliveredAt: '2026-12-27T15:00:00.000Z' }] as Row[] };
        if (sql.includes('FROM jerry_gsc_commerce_orders') && this.linkOrderRow) return { rows: [this.linkOrderRow] as Row[] };
        if (sql.includes('FROM payment_orders p JOIN users') && this.paymentRow) return { rows: [this.paymentRow] as Row[] };
        if (sql.includes('UPDATE jerry_gsc_commerce_orders') && this.linkOrderRow) return { rows: [{
          id: 'order-1', status: 'awaiting_payment', paymentReference: 'payment-1'
        }] as Row[] };
        if (sql.includes('FROM jerry_gsc_order_idempotency')) return { rows: this.priorOrder as Row[] };
        if (sql.includes('JOIN jerry_gsc_customer_identity_bindings')) return { rows: [this.termsAcceptanceOrderRow] as Row[] };
        if (sql.includes('FROM jerry_gsc_commerce_offer_terms')) return { rows: this.termsArtifactRows as Row[] };
        if (sql.includes('FROM jerry_gsc_commerce_terms_acceptances')) return { rows: this.priorTermsAcceptanceRows as Row[] };
        if (sql.includes('INSERT INTO jerry_gsc_commerce_terms_acceptances')) return { rows: [{ acceptedAt: '2026-12-29T10:00:00.000Z' }] as Row[] };
        if (sql.includes('FROM jerry_gsc_commerce_offers')) return { rows: [{ amountMinorUnits: '2500', currency: 'USD', termsVersion: 'v1', termsSha256: 'b'.repeat(64) }] as Row[] };
        if (sql.includes('SELECT 1 FROM jerry_gsc_customers')) return { rows: [{ '?column?': 1 }] as Row[] };
        if (sql.includes('INSERT INTO jerry_gsc_commerce_orders')) return { rows: [this.orderRow] as Row[] };
        return { rows: [] as Row[] };
      },
      release: () => undefined
    };
  }
}

test('customer creation HMAC-protects email and persists owner-scoped consent audit atomically', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const result = await repo.createCustomer({
    displayName: 'Acme Finance', email: 'BILLING@EXAMPLE.COM',
    countryCode: 'US', consentReference: 'consent-record-123'
  });
  assert.equal(result.id, 'customer-1');
  const insert = pool.calls.find(x => x.sql.includes('INSERT INTO jerry_gsc_customers'));
  assert.ok(insert);
  assert.equal(insert.values[0], 'owner-1');
  assert.equal(insert.values[3], '526705dcba16f4425ca08286e2fff65b16d176bd5d170ee754446abb7fabcd8c');
  assert.ok(!JSON.stringify(pool.calls).includes('BILLING@EXAMPLE.COM'));
  assert.ok(pool.calls.some(x => x.sql === 'BEGIN'));
  assert.ok(pool.calls.some(x => x.sql === 'COMMIT'));
});

test('approved commerce order links only to a matching canonical payment order', async () => {
  const pool = new FakePool();
  pool.linkOrderRow = {
    status: 'proposal_approved', owner_approval_ref: 'owner-approval-1',
    payment_reference: null, offer_id: 'offer-1', amount_minor_units: '2500',
    currency: 'USD', terms_version: 'v1'
  };
  pool.paymentRow = { id: 'payment-1' };
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const linked = await repo.linkPaymentOrder('order-1', 'payment-1', 'owner-1');
  assert.deepEqual(linked, { id: 'order-1', status: 'awaiting_payment', paymentReference: 'payment-1' });
  assert.ok(pool.calls.some(x => x.sql.includes("status='proposal_approved'")));
  assert.ok(pool.calls.some(x => x.sql.includes("event_type,actor_uid,approval_reference,details")));
  assert.ok(pool.calls.some(x => x.sql === 'COMMIT'));
});

test('commerce order cannot link to a canonical payment with a mismatched amount or offer', async () => {
  const pool = new FakePool();
  pool.linkOrderRow = {
    status: 'proposal_approved', owner_approval_ref: 'owner-approval-1',
    payment_reference: null, offer_id: 'offer-1', amount_minor_units: '2500',
    currency: 'USD', terms_version: 'v1'
  };
  pool.paymentRow = undefined;
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repo.linkPaymentOrder('order-1', 'payment-1', 'owner-1'), /does not match/);
  assert.ok(pool.calls.some(x => x.sql === 'ROLLBACK'));
});

test('customer validation rejects malformed email and country before database access', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repo.createCustomer({
    displayName: 'Customer', email: 'not-an-email', countryCode: 'US', consentReference: 'consent-1'
  }), /email is invalid/);
  await assert.rejects(() => repo.createCustomer({
    displayName: 'Customer', email: 'a@example.com', countryCode: 'usa', consentReference: 'consent-1'
  }), /ISO alpha-2/);
  assert.equal(pool.calls.length, 0);
});

test('draft order uses owner-approved offer, customer ownership and idempotency lock', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const order = await repo.createDraftOrder({
    customerId: 'customer-1', offerId: 'offer-1', idempotencyKey: 'request-key-0001'
  });
  assert.equal(order.id, 'order-1');
  assert.equal(order.status, 'proposal_draft');
  assert.ok(pool.calls.some(x => x.sql.includes('pg_advisory_xact_lock')));
  assert.ok(pool.calls.some(x => x.sql.includes("status='approved'")));
  assert.ok(pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_order_idempotency')));
  assert.ok(pool.calls.some(x => x.sql.includes("VALUES ($1,$2,$3,'created'")));
});

test('draft order returns existing result for a repeated idempotency key', async () => {
  const pool = new FakePool();
  pool.priorOrder = [{ ...pool.orderRow, requestSha256: '958005ee9fdc9e9ba689f414e8870b112b3b81d4514536a762972aa3063d9c3e' }];
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const order = await repo.createDraftOrder({
    customerId: 'customer-1', offerId: 'offer-1', idempotencyKey: 'request-key-0001'
  });
  assert.equal(order.id, 'order-1');
  assert.equal(pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_commerce_orders')), false);
});

test('repository rejects an invalid owner before any database call', () => {
  const pool = new FakePool();
  assert.throws(() => new PostgresGscCommerceOrderRepository(pool, '  ', 'test-customer-email-hmac-secret-key'), /owner UID is invalid/);
  assert.equal(pool.calls.length, 0);
});

test('draft order rejects reuse of an idempotency key with different order parameters', async () => {
  const pool = new FakePool();
  pool.priorOrder = [{ ...pool.orderRow, requestSha256: '0'.repeat(64) }];
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repo.createDraftOrder({
    customerId: 'customer-1', offerId: 'offer-1', idempotencyKey: 'request-key-0001'
  }), /different order request/);
  assert.equal(pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_commerce_orders')), false);
});

test('delivery records an immutable artifact bound to the exact owner, order and customer in one transaction', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const delivered = await repo.markDeliveredWithArtifact(
    'order-1', 'owner-1', 'artifact-1', 2, 'a'.repeat(64)
  );
  assert.equal(delivered.id, 'order-1');
  assert.equal(delivered.status, 'delivered');
  assert.ok(delivered.deliveryId);
  const artifactInsert = pool.calls.find(x => x.sql.includes('INSERT INTO jerry_gsc_order_delivery_artifacts'));
  assert.ok(artifactInsert);
  assert.deepEqual(artifactInsert.values.slice(1, 6), ['owner-1', 'order-1', 'customer-1', 'artifact-1', 2]);
  assert.equal(artifactInsert.values[6], 'a'.repeat(64));
  assert.ok(pool.calls.some(x => x.sql.includes("VALUES ($1,$2,$3,'delivered'")));
  assert.ok(pool.calls.some(x => x.sql === 'COMMIT'));
});

test('delivery artifact rejects invalid digest, version and non-owner actor before database access', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repo.markDeliveredWithArtifact('order-1', 'owner-1', 'artifact-1', 0, 'a'.repeat(64)), /version is invalid/);
  await assert.rejects(() => repo.markDeliveredWithArtifact('order-1', 'owner-1', 'artifact-1', 1, 'bad-digest'), /SHA-256 digest is invalid/);
  await assert.rejects(() => repo.markDeliveredWithArtifact('order-1', 'other-owner', 'artifact-1', 1, 'a'.repeat(64)), /Only the authenticated configured owner/);
  assert.equal(pool.calls.length, 0);
});


test('customer order list is scoped by authenticated owner and bound customer', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const orders = await repo.listCustomerOrders('customer-1', 25);
  assert.deepEqual(orders, []);
  const read = pool.calls.find(x => x.sql.includes('FROM jerry_gsc_commerce_orders') && x.sql.includes('customer_id=$2'));
  assert.ok(read);
  assert.deepEqual(read.values, ['owner-1', 'customer-1', 25]);
  assert.ok(read.sql.includes('owner_uid=$1 AND customer_id=$2'));
});

test('customer order detail cannot read another customer order or another owner account', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  assert.equal(await repo.getCustomerOrder('customer-1', 'order-foreign'), null);
  const read = pool.calls.find(x => x.sql.includes('order_id=$3'));
  assert.ok(read);
  assert.deepEqual(read.values, ['owner-1', 'customer-1', 'order-foreign']);
  assert.ok(read.sql.includes('o.owner_uid=$1 AND o.customer_id=$2 AND o.order_id=$3'));
});

test('customer order reads reject invalid customer IDs and limits before database access', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repo.listCustomerOrders(' ', 25), /Bound customer ID is invalid/);
  await assert.rejects(() => repo.listCustomerOrders('customer-1', 201), /Limit must be between/);
  await assert.rejects(() => repo.getCustomerOrder('customer-1', ' '), /Order ID is invalid/);
  assert.equal(pool.calls.length, 0);
});

test('customer terms acceptance binds verified UID and exact order terms digest transactionally', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  const result = await repo.acceptCustomerTerms('order-1', 'customer-firebase-uid', 'terms-request-0001');
  assert.equal(result.acceptanceId.length > 0, true);
  assert.equal(result.termsVersion, 'v1');
  assert.equal(result.termsSha256, 'b'.repeat(64));
  assert.equal(result.replayed, false);
  const insert = pool.calls.find(x => x.sql.includes('INSERT INTO jerry_gsc_commerce_terms_acceptances'));
  assert.ok(insert);
  assert.deepEqual(insert.values.slice(1, 9), [
    'owner-1', 'order-1', 'customer-1', 'customer-firebase-uid',
    'offer-1', 'v1', 'b'.repeat(64), 'terms-request-0001'
  ]);
  assert.ok(pool.calls.some(x => x.sql.includes('JOIN jerry_gsc_customer_identity_bindings')));
  assert.ok(pool.calls.some(x => x.sql.includes('FROM jerry_gsc_commerce_offer_terms')));
  assert.ok(pool.calls.some(x => x.sql === 'COMMIT'));
});

test('customer terms acceptance rejects missing exact terms artifact and non-eligible orders', async () => {
  const pool = new FakePool();
  pool.termsArtifactRows = [];
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => repo.acceptCustomerTerms('order-1', 'customer-firebase-uid', 'terms-request-0001'), /exact immutable offer terms artifact/);
  assert.ok(pool.calls.some(x => x.sql === 'ROLLBACK'));
  const otherPool = new FakePool();
  otherPool.termsAcceptanceOrderRow.status = 'paid';
  const otherRepo = new PostgresGscCommerceOrderRepository(otherPool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(() => otherRepo.acceptCustomerTerms('order-1', 'customer-firebase-uid', 'terms-request-0001'), /not eligible/);
  assert.ok(otherPool.calls.some(x => x.sql === 'ROLLBACK'));
});


test('customer terms acceptance replays only the original idempotency key', async () => {
  const pool = new FakePool();
  pool.priorTermsAcceptanceRows = [{
    acceptanceId: 'acceptance-existing', termsVersion: 'v1', termsSha256: 'b'.repeat(64),
    acceptedAt: '2026-12-29T10:00:00.000Z',
    requestSha256: 'c'.repeat(64), firebaseUid: 'customer-firebase-uid',
    requestKey: 'terms-request-0001',
  }];
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(
    () => repo.acceptCustomerTerms('order-1', 'customer-firebase-uid', 'terms-request-0002'),
    /already accepted for different evidence/,
  );
  assert.ok(pool.calls.some(x => x.sql === 'ROLLBACK'));
  assert.ok(!pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_commerce_terms_acceptances')));
});

test('customer terms acceptance returns the original record for an exact idempotent replay', async () => {
  const pool = new FakePool();
  pool.priorTermsAcceptanceRows = [{
    acceptanceId: 'acceptance-existing', termsVersion: 'v1', termsSha256: 'b'.repeat(64),
    acceptedAt: '2026-12-29T10:00:00.000Z',
    requestSha256: 'c'.repeat(64), firebaseUid: 'customer-firebase-uid',
    requestKey: 'terms-request-0001',
  }];
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  // The fake stores a fixed request digest; use a query-aware assertion for the exact-key branch
  // by computing the digest from the transaction's bound evidence values.
  const { createHash } = await import('node:crypto');
  const digest = createHash('sha256').update(JSON.stringify({
    ownerUid: 'owner-1', orderId: 'order-1', customerId: 'customer-1',
    firebaseUid: 'customer-firebase-uid', offerId: 'offer-1',
    termsVersion: 'v1', termsSha256: 'b'.repeat(64),
  }), 'utf8').digest('hex');
  pool.priorTermsAcceptanceRows[0].requestSha256 = digest;
  const result = await repo.acceptCustomerTerms('order-1', 'customer-firebase-uid', 'terms-request-0001');
  assert.equal(result.acceptanceId, 'acceptance-existing');
  assert.equal(result.replayed, true);
  assert.ok(pool.calls.some(x => x.sql === 'COMMIT'));
  assert.ok(!pool.calls.some(x => x.sql.includes('INSERT INTO jerry_gsc_commerce_terms_acceptances')));
});

test('customer acceptance remains fail-closed until customer-scoped transactional evidence is implemented', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscCommerceOrderRepository(pool, 'owner-1', 'test-customer-email-hmac-secret-key');
  await assert.rejects(
    () => repo.acceptDelivery('order-1', 'customer-firebase-uid', 'owner-supplied-reference'),
    /Customer-authenticated delivery acceptance is not available/
  );
  assert.equal(pool.calls.length, 0, 'the disabled acceptance path must not mutate or query order state');
});
