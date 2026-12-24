import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { PostgresGscBuyerCheckoutTokenStore } from './gscBuyerCheckoutTokenStore.ts';

class FakePool {
  readonly queries: Array<{ sql: string; values: unknown[] }> = [];
  issueOrderRows: Array<Record<string, unknown>> = [{ status: 'proposal_approved', ownerApprovalRef: 'owner-approval-1', offerStatus: 'approved', offerOwnerApprovalRef: 'offer-approval-1', title: 'Test offer', termsText: 'Buyer terms covering delivery, refunds and support.', amountMinorUnits: '2500', currency: 'USD', termsVersion: 'v1', offerAmountMinorUnits: '2500', offerCurrency: 'USD', offerTermsVersion: 'v1' }];
  priorTokenRows: Array<Record<string, unknown>> = [];
  claimRows: Array<Record<string, unknown>> = [];
  countryRows: Array<Record<string, unknown>> = [{ countryCode: 'US', source: 'verified_provider_profile', verifiedAt: '2026-12-20T12:00:00.000Z' }];
  transitionRowCount = 1;
  tokenOwnerRows: Array<Record<string, unknown>> = [{ ownerUid: 'owner-1', orderId: 'order-1' }];
  previewRows: Array<Record<string, unknown>> = [];

  async query<Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<{ rows: Row[]; rowCount?: number }> {
    this.queries.push({ sql, values });
    if (sql.includes('FROM jerry_gsc_buyer_checkout_tokens t')) return { rows: this.previewRows as Row[] };
    return { rows: [] as Row[] };
  }

  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<{ rows: Row[]; rowCount?: number }> => {
        this.queries.push({ sql, values });
        if (sql.includes('FROM jerry_gsc_commerce_orders o') && sql.includes('FOR UPDATE OF o,f')) {
          return { rows: this.issueOrderRows as Row[] };
        }
        if (sql.includes('FROM jerry_gsc_buyer_checkout_tokens t')) {
          return { rows: this.claimRows as Row[] };
        }
        if (sql.includes('FROM jerry_gsc_buyer_checkout_tokens') && sql.includes('FOR UPDATE')) {
          return { rows: this.priorTokenRows as Row[] };
        }
        if (sql.includes('FROM jerry_gsc_customer_country_evidence')) {
          return { rows: this.countryRows as Row[] };
        }
        if (sql.startsWith('UPDATE jerry_gsc_buyer_checkout_tokens')) {
          return { rows: (this.transitionRowCount === 1 ? [{ token_digest: values[0] }] : []) as Row[] };
        }
        if (sql.startsWith('SELECT owner_uid AS "ownerUid"')) {
          return { rows: this.tokenOwnerRows as Row[] };
        }
        return { rows: [{ token_digest: values[0] }] as Row[] };
      },
      release: () => undefined,
    };
  }
}

const hmac = 'a'.repeat(64);
const store = (pool: FakePool) => new PostgresGscBuyerCheckoutTokenStore(pool as never);

test('issues a high-entropy one-time token and persists only its SHA-256 digest', async () => {
  const pool = new FakePool();
  const result = await store(pool).issue({ ownerUid: 'owner-1', orderId: 'order-1', actorUid: 'owner-1', now: Date.parse('2026-12-21T12:00:00Z') });
  assert.match(result.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(result.tokenDigest, createHash('sha256').update(result.token).digest('hex'));
  assert.equal(result.expiresAt, '2026-12-28T12:00:00.000Z');
  const insert = pool.queries.find(query => query.sql.startsWith('INSERT INTO jerry_gsc_buyer_checkout_tokens'));
  assert.ok(insert);
  assert.equal(insert.values[0], result.tokenDigest);
  assert.equal(insert.values.includes(result.token), false);
  assert.ok(pool.queries.some(query => query.sql.includes("'issued'")));
});

test('refuses buyer links for unapproved orders or paused offers', async () => {
  const pool = new FakePool();
  pool.issueOrderRows = [{ status: 'proposal_draft', ownerApprovalRef: null, offerStatus: 'approved' }];
  await assert.rejects(store(pool).issue({ ownerUid: 'owner-1', orderId: 'order-1', actorUid: 'owner-1' }), /owner-approved order/i);
  assert.equal(pool.queries.some(query => query.sql.startsWith('INSERT INTO jerry_gsc_buyer_checkout_tokens')), false);
});

test('reissuing an unclaimed buyer link revokes the previous token atomically', async () => {
  const pool = new FakePool();
  pool.priorTokenRows = [{ tokenDigest: 'b'.repeat(64), status: 'issued' }];
  await store(pool).issue({ ownerUid: 'owner-1', orderId: 'order-1', actorUid: 'owner-1' });
  assert.ok(pool.queries.some(query => query.sql.includes("SET status='revoked'")));
  assert.ok(pool.queries.some(query => query.sql.includes("'revoked'")));
});

test('does not issue a second link when checkout is initializing, ready or needs review', async () => {
  for (const status of ['initializing', 'checkout_ready', 'needs_review']) {
    const pool = new FakePool();
    pool.priorTokenRows = [{ tokenDigest: 'b'.repeat(64), status }];
    await assert.rejects(store(pool).issue({ ownerUid: 'owner-1', orderId: 'order-1', actorUid: 'owner-1' }), /already has a checkout/i);
    assert.equal(pool.queries.some(query => query.sql.startsWith('INSERT INTO jerry_gsc_buyer_checkout_tokens')), false);
  }
});

test('previews only the exact current owner-approved offer and returns its full buyer terms', async () => {
  const pool = new FakePool();
  pool.previewRows = [{
    ownerUid: 'owner-1', orderId: 'order-1', tokenStatus: 'issued',
    expiresAt: '2026-12-30T12:00:00.000Z', orderStatus: 'proposal_approved',
    offerId: 'offer-1', amountMinorUnits: '2500', currency: 'USD', termsVersion: 'v1',
    ownerApprovalRef: 'approval', offerStatus: 'approved', offerOwnerApprovalRef: 'offer-approval',
    title: 'Test offer', termsText: 'Full buyer terms covering delivery, refunds and support.',
    offerAmountMinorUnits: '2500', offerCurrency: 'USD', offerTermsVersion: 'v1',
  }];
  const preview = await store(pool).preview({
    token: 'A'.repeat(43), expectedOwnerUid: 'owner-1', now: Date.parse('2026-12-21T12:00:00Z'),
  });
  assert.equal(preview.title, 'Test offer');
  assert.equal(preview.termsText, 'Full buyer terms covering delivery, refunds and support.');
  assert.equal(preview.termsVersion, 'v1');
  assert.equal(pool.queries.some(query => query.sql.startsWith('UPDATE')), false);
});

test('claims a buyer token once and binds it to the exact customer email HMAC', async () => {
  const pool = new FakePool();
  const token = 'A'.repeat(43);
  pool.claimRows = [{
    ownerUid: 'owner-1', orderId: 'order-1', tokenStatus: 'issued',
    expiresAt: '2026-12-30T12:00:00.000Z', paymentOrderId: null,
    orderStatus: 'proposal_approved', offerId: 'offer-1', amountMinorUnits: '2500',
    currency: 'USD', termsVersion: 'v1', ownerApprovalRef: 'owner-approval-1',
    offerStatus: 'approved', customerEmailHmac: hmac, eligibleCountries: ['US'],
    offerAmountMinorUnits: '2500', offerCurrency: 'USD', offerTermsVersion: 'v1', offerOwnerApprovalRef: 'offer-approval-1', title: 'Test offer', termsText: 'Buyer terms covering delivery, refunds and support.',
  }];
  const result = await store(pool).claim({ token, expectedOwnerUid: 'owner-1', customerEmailHmac: hmac, customerEmailSha256: 'b'.repeat(64), acceptedTermsVersion: 'v1', now: Date.parse('2026-12-21T12:00:00Z') });
  assert.equal(result.kind, 'initialize');
  assert.equal(result.ownerUid, 'owner-1');
  assert.equal(result.orderId, 'order-1');
  assert.equal(result.offerId, 'offer-1');
  assert.equal(result.amountMinorUnits, '2500');
  assert.equal(result.customerEmailHmac, hmac);
  assert.equal(result.verifiedCountry, 'US');
  assert.ok(pool.queries.some(query => query.sql.includes("SET status='initializing'")));
  assert.equal(pool.queries.some(query => query.values.includes(token)), false);
});

test('rejects a wrong customer identity, expired token and unsafe token replay states', async () => {
  const wrong = new FakePool();
  wrong.claimRows = [{
    ownerUid: 'owner-1', orderId: 'order-1', tokenStatus: 'issued', expiresAt: '2026-12-30T12:00:00Z',
    paymentOrderId: null, orderStatus: 'proposal_approved', offerId: 'offer-1', amountMinorUnits: '2500',
    currency: 'USD', termsVersion: 'v1', ownerApprovalRef: 'approval', offerStatus: 'approved', customerEmailHmac: hmac,
    eligibleCountries: ['US'], offerAmountMinorUnits: '2500', offerCurrency: 'USD',
    offerTermsVersion: 'v1', offerOwnerApprovalRef: 'offer-approval-1', title: 'Test offer', termsText: 'Buyer terms covering delivery, refunds and support.',
  }];
  await assert.rejects(store(wrong).claim({ token: 'A'.repeat(43), expectedOwnerUid: 'owner-1', customerEmailHmac: 'c'.repeat(64), customerEmailSha256: 'b'.repeat(64), acceptedTermsVersion: 'v1' }), /identity does not match/i);
  assert.equal(wrong.queries.some(query => query.sql.includes("SET status='initializing'")), false);

  const wrongOwner = new FakePool();
  wrongOwner.claimRows = [{
    ownerUid: 'owner-1', orderId: 'order-1', tokenStatus: 'issued', expiresAt: '2026-12-30T12:00:00Z',
    paymentOrderId: null, orderStatus: 'proposal_approved', offerId: 'offer-1', amountMinorUnits: '2500',
    currency: 'USD', termsVersion: 'v1', ownerApprovalRef: 'approval', offerStatus: 'approved',
    customerEmailHmac: hmac, eligibleCountries: ['US'], offerAmountMinorUnits: '2500',
    offerCurrency: 'USD', offerTermsVersion: 'v1', offerOwnerApprovalRef: 'offer-approval-1', title: 'Test offer', termsText: 'Buyer terms covering delivery, refunds and support.',
  }];
  await assert.rejects(store(wrongOwner).claim({
    token: 'A'.repeat(43), expectedOwnerUid: 'owner-2', customerEmailHmac: hmac,
    customerEmailSha256: 'b'.repeat(64), acceptedTermsVersion: 'v1',
  }), /does not belong to the configured owner/i);
  assert.equal(wrongOwner.queries.some(query => query.sql.includes("SET status='initializing'")), false);

  const expired = new FakePool();
  expired.claimRows = [{ ...wrong.claimRows[0], expiresAt: '2020-01-01T00:00:00Z' }];
  await assert.rejects(store(expired).claim({ token: 'A'.repeat(43), expectedOwnerUid: 'owner-1', customerEmailHmac: hmac, customerEmailSha256: 'b'.repeat(64), acceptedTermsVersion: 'v1' }), /invalid, revoked or expired/i);

  const pending = new FakePool();
  pending.claimRows = [{ ...wrong.claimRows[0], tokenStatus: 'needs_review' }];
  await assert.rejects(store(pending).claim({ token: 'A'.repeat(43), expectedOwnerUid: 'owner-1', customerEmailHmac: hmac, customerEmailSha256: 'b'.repeat(64), acceptedTermsVersion: 'v1' }), /already in progress or requires reconciliation/i);
});

test('replays of a ready token return the existing payment order without claiming another provider attempt', async () => {
  const pool = new FakePool();
  pool.claimRows = [{
    ownerUid: 'owner-1', orderId: 'order-1', tokenStatus: 'checkout_ready',
    expiresAt: '2026-12-30T12:00:00Z', paymentOrderId: 'payment-1',
    orderStatus: 'awaiting_payment', offerId: 'offer-1', amountMinorUnits: '2500',
    currency: 'USD', termsVersion: 'v1', ownerApprovalRef: 'approval',
    offerStatus: 'approved', customerEmailHmac: hmac, eligibleCountries: ['US'],
    offerAmountMinorUnits: '2500', offerCurrency: 'USD', offerTermsVersion: 'v1', offerOwnerApprovalRef: 'offer-approval-1', title: 'Test offer', termsText: 'Buyer terms covering delivery, refunds and support.',
  }];
  const result = await store(pool).claim({ token: 'A'.repeat(43), expectedOwnerUid: 'owner-1', customerEmailHmac: hmac, customerEmailSha256: 'b'.repeat(64), acceptedTermsVersion: 'v1' });
  assert.equal(result.kind, 'existing');
  assert.equal(result.paymentOrderId, 'payment-1');
  assert.equal(pool.queries.some(query => query.sql.includes("SET status='initializing'")), false);
});

test('marks ambiguous provider outcomes as needs_review and blocks retry', async () => {
  const pool = new FakePool();
  await store(pool).markNeedsReview({ tokenDigest: 'd'.repeat(64), reason: 'provider timeout; reconcile tx_ref' });
  assert.ok(pool.queries.some(query => query.sql.includes("SET status='needs_review'")));
  assert.ok(pool.queries.some(query => query.sql.includes("'needs_review'")));
});
