import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express, { type RequestHandler } from 'express';
import type { AuthRequest } from '../middleware/authCore.ts';
import { createGscCompetitorRouter } from './gscCompetitors.ts';
import { signGscCountryEvidence, type GscCountryEvidenceEnvelope } from '../lib/gscCustomerCountryEvidence.ts';

const ownerUid = 'firebase-owner-123';
const secret = 'route-test-secret-with-at-least-32-characters';
class FakePool {
  readonly queries: Array<{ sql: string; values: unknown[] }> = [];
  async query<Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<{ rows: Row[] }> {
    this.queries.push({ sql, values });
    const rows = sql.includes('FROM jerry_gsc_commerce_offers')
      ? [{ status: 'approved', total: 1 }] : [];
    return { rows: rows as Row[] };
  }
  async connect() { throw new Error('Not used by this route test.'); }
}
const auth: RequestHandler = (request, _response, next) => {
  (request as AuthRequest).user = { uid: ownerUid } as NonNullable<AuthRequest['user']>;
  next();
};
async function withApi(pool: FakePool, run: (baseUrl: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use('/api/gsc', createGscCompetitorRouter({ pool: pool as never, requireAuth: auth, configuredOwnerUid: ownerUid, now: () => Date.parse('2026-12-19T12:00:00.000Z') }));
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

test('signed provider evidence is authenticated, identity-hashed and persisted without enabling checkout', async () => {
  const previous = process.env.JERRY_GSC_PROVIDER_PROFILE_WEBHOOK_SECRET;
  process.env.JERRY_GSC_PROVIDER_PROFILE_WEBHOOK_SECRET = secret;
  const pool = new FakePool();
  const envelope: GscCountryEvidenceEnvelope = {
    source: 'verified_provider_profile', customerEmail: 'buyer@example.com', countryCode: 'NG',
    evidenceReference: 'provider-profile:buyer-123',
    verifiedAt: '2026-12-19T11:59:00.000Z', issuedAt: '2026-12-19T11:59:50.000Z',
  };
  try {
    await withApi(pool, async baseUrl => {
      const response = await fetch(`${baseUrl}/api/gsc/commerce/country-evidence/ingest`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ envelope, signature: signGscCountryEvidence(envelope, secret) }),
      });
      assert.equal(response.status, 202);
      const body = await response.json() as { accepted: boolean; source: string; countryCode: string; customerIdentityMatched: boolean; checkoutEnabled: boolean };
      assert.equal(body.accepted, true);
      assert.equal(body.source, 'verified_provider_profile');
      assert.equal(body.countryCode, 'NG');
      assert.equal(body.customerIdentityMatched, true);
      assert.equal(body.checkoutEnabled, false);
    });
  } finally {
    if (previous === undefined) delete process.env.JERRY_GSC_PROVIDER_PROFILE_WEBHOOK_SECRET;
    else process.env.JERRY_GSC_PROVIDER_PROFILE_WEBHOOK_SECRET = previous;
  }
  assert.match(pool.queries[0].sql, /INSERT INTO jerry_gsc_customer_country_evidence/);
  assert.match(pool.queries[0].sql, /verified_at < EXCLUDED\.verified_at/);
  assert.equal(pool.queries[0].values[0], ownerUid);
  assert.equal(String(pool.queries[0].values[1]).length, 64);
  assert.equal(pool.queries[0].values[2], 'NG');
});

test('unsigned evidence is rejected and never persisted', async () => {
  const previous = process.env.JERRY_GSC_PROVIDER_PROFILE_WEBHOOK_SECRET;
  process.env.JERRY_GSC_PROVIDER_PROFILE_WEBHOOK_SECRET = secret;
  const pool = new FakePool();
  const envelope: GscCountryEvidenceEnvelope = {
    source: 'verified_provider_profile', customerEmail: 'buyer@example.com', countryCode: 'NG',
    evidenceReference: 'provider-profile:buyer-123',
    verifiedAt: '2026-12-19T11:59:00.000Z', issuedAt: '2026-12-19T11:59:50.000Z',
  };
  try {
    await withApi(pool, async baseUrl => {
      const response = await fetch(`${baseUrl}/api/gsc/commerce/country-evidence/ingest`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ envelope, signature: '0'.repeat(64) }),
      });
      assert.equal(response.status, 400);
    });
  } finally {
    if (previous === undefined) delete process.env.JERRY_GSC_PROVIDER_PROFILE_WEBHOOK_SECRET;
    else process.env.JERRY_GSC_PROVIDER_PROFILE_WEBHOOK_SECRET = previous;
  }
  assert.equal(pool.queries.length, 0);
});

test('owner checkout-readiness API explicitly reports checkout disabled regardless of approved offers', async () => {
  const pool = new FakePool();
  await withApi(pool, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/checkout-readiness`);
    assert.equal(response.status, 200);
    const body = await response.json() as { offers: Array<{ status: string; total: number }>; checkoutEnabled: boolean; customerCountryStillRequiredAtCheckout: boolean; reason: string };
    assert.equal(body.checkoutEnabled, false);
    assert.equal(body.customerCountryStillRequiredAtCheckout, true);
    assert.match(body.reason, /approval alone never enables checkout/i);
  });
  assert.match(pool.queries[0].sql, /FROM jerry_gsc_commerce_offers/);
  assert.equal(pool.queries[0].values[0], ownerUid);
});
