import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express, { type RequestHandler } from 'express';
import type { AuthRequest } from '../middleware/auth.ts';
import { createGscCommerceRouter } from './gscCommerceRuntime.ts';
import { createGscUnsubscribeToken } from '../lib/gscUnsubscribeToken.ts';

class FakePool {
  readonly queries: Array<{ sql: string; values: unknown[] }> = [];
  nextRows: Record<string, unknown>[] = [];
  async query<Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<{ rows: Row[] }> {
    this.queries.push({ sql, values });
    return { rows: this.nextRows as Row[] };
  }
  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<{ rows: Row[] }> => {
        this.queries.push({ sql, values });
        return { rows: this.nextRows as Row[] };
      },
      release: () => undefined,
    };
  }
}

const ownerAuth: RequestHandler = (request, _response, next) => {
  (request as AuthRequest).user = { uid: 'firebase-owner-123' } as NonNullable<AuthRequest['user']>;
  next();
};
const otherAuth: RequestHandler = (request, _response, next) => {
  (request as AuthRequest).user = { uid: 'different-user' } as NonNullable<AuthRequest['user']>;
  next();
};

async function withApi(
  pool: FakePool,
  auth: RequestHandler,
  run: (baseUrl: string) => Promise<void>,
  configuredOwnerUid: string | undefined = 'firebase-owner-123',
  emailHmacSecret = 'test-gsc-email-hmac-secret-at-least-32-bytes',
  unsubscribeSecret = 'test-gsc-unsubscribe-secret-at-least-32-bytes',
): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use('/api/gsc', createGscCommerceRouter({ pool, requireAuth: auth, configuredOwnerUid, emailHmacSecret, unsubscribeSecret }));
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test('prospect listing is authenticated, owner-scoped and explicitly keeps outbound messaging disabled', async () => {
  const pool = new FakePool();
  pool.nextRows = [{
    id: 'prospect-1', sourceType: 'public_web', sourceReference: 'https://example.com',
    sourceObservedAt: '2026-12-20T12:00:00.000Z', evidenceSummary: 'Verified public business evidence.',
    confidenceScore: 80, countryCode: 'NG', customerSegment: 'SMB', buyerProblem: 'Manual sales follow-up',
    stage: 'researched', contactPermissionStatus: 'unknown', suppressed: false,
    nextAction: null, createdAt: '2026-12-20T12:00:00.000Z', updatedAt: '2026-12-20T12:00:00.000Z',
  }];
  await withApi(pool, ownerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/prospects?limit=25`);
    assert.equal(response.status, 200);
    const payload = await response.json() as { prospects: Array<{ id: string }>; outboundMessagingEnabled: boolean };
    assert.equal(payload.prospects[0]?.id, 'prospect-1');
    assert.equal(payload.outboundMessagingEnabled, false);
  });
  assert.match(pool.queries[0].sql, /WHERE owner_uid=\$1/);
  assert.equal(pool.queries[0].values[0], 'firebase-owner-123');
  assert.equal(pool.queries[0].values[2], 25);
});

test('commerce APIs reject a different authenticated owner before reading or writing data', async () => {
  const pool = new FakePool();
  await withApi(pool, otherAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/orders`);
    assert.equal(response.status, 403);
  });
  assert.equal(pool.queries.length, 0);
});

test('commerce APIs fail closed when owner identity or HMAC secret is not configured', async () => {
  const ownerPool = new FakePool();
  await withApi(ownerPool, ownerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/prospects`);
    assert.equal(response.status, 403);
  }, '');
  assert.equal(ownerPool.queries.length, 0);

  const secretPool = new FakePool();
  await withApi(secretPool, ownerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/customers`);
    assert.equal(response.status, 503);
  }, 'firebase-owner-123', '');
  assert.equal(secretPool.queries.length, 0);
});

test('one-click unsubscribe is public, token-scoped, POST-only and idempotently suppresses the prospect', async () => {
  const pool = new FakePool();
  pool.nextRows = [{ suppressed: false, contactPermissionStatus: 'unknown' }];
  const token = createGscUnsubscribeToken({ ownerUid: 'firebase-owner-123', prospectId: 'prospect-1' },
    'test-gsc-unsubscribe-secret-at-least-32-bytes');
  const rejectAuth: RequestHandler = (_request, response) => { response.status(401).json({ error: 'authentication required' }); };
  await withApi(pool, rejectAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/public/unsubscribe/${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    });
    assert.equal(response.status, 200);
    const payload = await response.json() as { unsubscribed: boolean; alreadySuppressed: boolean };
    assert.equal(payload.unsubscribed, true);
    assert.equal(payload.alreadySuppressed, false);
  });
  assert.ok(pool.queries.some(query => query.sql.includes("UPDATE jerry_gsc_prospects SET contact_permission_status='opted_out'")));
  assert.ok(pool.queries.some(query => query.sql.includes("'recipient-unsubscribe'")));
});

test('one-click unsubscribe rejects invalid tokens and missing RFC 8058 request body', async () => {
  const pool = new FakePool();
  const rejectAuth: RequestHandler = (_request, response) => { response.status(401).json({ error: 'authentication required' }); };
  await withApi(pool, rejectAuth, async baseUrl => {
    const invalid = await fetch(`${baseUrl}/api/gsc/public/unsubscribe/not-a-token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    });
    assert.equal(invalid.status, 400);
    const token = createGscUnsubscribeToken({ ownerUid: 'firebase-owner-123', prospectId: 'prospect-1' },
      'test-gsc-unsubscribe-secret-at-least-32-bytes');
    const missingBody = await fetch(`${baseUrl}/api/gsc/public/unsubscribe/${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'wrong=value',
    });
    assert.equal(missingBody.status, 400);
  });
  assert.equal(pool.queries.length, 0);
});

test('order creation requires an idempotency key before any database operation', async () => {
  const pool = new FakePool();
  await withApi(pool, ownerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ customerId: 'customer-1', offerId: 'offer-1' }),
    });
    assert.equal(response.status, 400);
  });
  assert.equal(pool.queries.length, 0);
});
