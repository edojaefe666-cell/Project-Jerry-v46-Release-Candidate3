import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express, { type RequestHandler } from 'express';
import type { AuthRequest } from '../middleware/authCore.ts';
import { createGscCompetitorRouter } from './gscCompetitors.ts';

type QueryRecord = { sql: string; values: unknown[] };

class FakePool {
  readonly queries: QueryRecord[] = [];
  readonly transactionQueries: QueryRecord[] = [];

  async query<Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<{ rows: Row[] }> {
    this.queries.push({ sql, values });
    return { rows: [] as Row[] };
  }

  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<{ rows: Row[] }> => {
        this.transactionQueries.push({ sql, values });
        return { rows: [] as Row[] };
      },
      release: () => undefined
    };
  }
}

async function withApi(
  pool: FakePool,
  auth: RequestHandler,
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use('/api/gsc', createGscCompetitorRouter({
    pool,
    requireAuth: auth,
    now: () => Date.parse('2026-12-01T12:00:00.000Z')
  }));
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

const verifiedOwnerAuth: RequestHandler = (request, _response, next) => {
  (request as AuthRequest).user = { uid: 'firebase-owner-123' } as NonNullable<AuthRequest['user']>;
  next();
};

test('competitor history derives tenant scope from verified principal, not query parameters', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/competitors?ownerUid=attacker&limit=20`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { observations: [] });
  });
  assert.equal(pool.queries.length, 1);
  assert.equal(pool.queries[0].values[0], 'firebase-owner-123');
  assert.match(pool.queries[0].sql, /owner_uid=\$1/);
});

test('observation ingestion ignores a forged body owner UID and cannot authorize execution', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/competitors/observations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ownerUid: 'attacker',
        observations: [{
          id: 'obs-1',
          competitorName: 'Example competitor',
          offerName: 'Example software',
          countryCode: 'US',
          currency: 'USD',
          priceMinor: 1200,
          salesModel: 'direct_digital',
          sourceUrl: 'https://example.com/pricing',
          observedAt: '2026-12-01T11:00:00.000Z',
          availability: 'available',
          eligibleCountryCodes: ['US']
        }]
      })
    });
    assert.equal(response.status, 201);
    const payload = await response.json() as { accepted: number; executionAuthorized: boolean };
    assert.equal(payload.accepted, 1);
    assert.equal(payload.executionAuthorized, false);
  });
  const insert = pool.transactionQueries.find(query => query.sql.includes('INSERT INTO jerry_gsc_competitor_observations'));
  assert.ok(insert);
  assert.equal(insert.values[0], 'firebase-owner-123');
});

test('router rejects requests without an authenticated Firebase principal', async () => {
  const pool = new FakePool();
  const noPrincipal: RequestHandler = (_request, _response, next) => next();
  await withApi(pool, noPrincipal, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/competitors`);
    assert.equal(response.status, 401);
  });
  assert.equal(pool.queries.length, 0);
});


test('daily opportunity preview ranks evidence-backed candidates without execution authority', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/opportunities/preview`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ownerUid: 'attacker',
        candidates: [{
          opportunity: {
            id: 'opp-1',
            title: 'SMB workflow automation software',
            customerProblem: 'Small teams need simpler workflow automation',
            market: 'Worldwide',
            offerType: 'software',
            salesModel: 'direct_digital',
            evidence: [{
              source: 'https://example.com/research',
              observedAt: '2026-12-01T11:00:00.000Z',
              confidence: 0.9
            }],
            approvalStatus: 'draft',
            nextAction: 'Validate customer demand'
          },
          customerSegment: 'SMB',
          countryCode: 'US',
          compliance: 'verified',
          estimatedRevenueMinor: 10000,
          estimatedCostMinor: 2000,
          currency: 'USD'
        }]
      })
    });
    assert.equal(response.status, 200);
    const payload = await response.json() as {
      executionAuthorized: boolean;
      feed: { qualified: Array<{ opportunity: { id: string }; executionAuthorized: boolean }> };
    };
    assert.equal(payload.feed.qualified.length, 1);
    assert.equal(payload.feed.qualified[0].opportunity.id, 'opp-1');
    assert.equal(payload.feed.qualified[0].executionAuthorized, false);
    assert.equal(payload.executionAuthorized, false);
  });
  assert.equal(pool.queries.length, 0);
  assert.equal(pool.transactionQueries.length, 0);
});


test('SEO audit API returns actionable diagnostics without crawling or publishing', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/seo/audit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        snapshot: {
          url: 'https://example.com/landing',
          fetchedAt: '2026-12-01T11:00:00.000Z',
          statusCode: 200,
          title: 'A useful landing page title for workflow software',
          metaDescription: 'Discover a practical workflow software platform for teams that want to organize tasks and projects with less friction.',
          canonicalUrl: 'https://example.com/landing',
          robotsIndexable: true,
          mobileFriendly: true,
          h1Count: 1,
          h2Count: 4,
          wordCount: 850,
          internalLinks: 5,
          structuredDataTypes: ['SoftwareApplication']
        }
      })
    });
    assert.equal(response.status, 200);
    const payload = await response.json() as {
      executionAuthorized: boolean;
      audit: { score: number; issues: unknown[]; executionAuthorized: boolean; disclaimer: string };
    };
    assert.equal(payload.audit.score, 100);
    assert.deepEqual(payload.audit.issues, []);
    assert.equal(payload.audit.executionAuthorized, false);
    assert.equal(payload.executionAuthorized, false);
    assert.match(payload.audit.disclaimer, /not a Google ranking prediction/);
  });
  assert.equal(pool.queries.length, 0);
});

test('SEO audit API rejects insecure page URLs', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/seo/audit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        snapshot: {
          url: 'http://example.com',
          fetchedAt: '2026-12-01T11:00:00.000Z',
          statusCode: 200,
          robotsIndexable: true,
          mobileFriendly: true,
          h1Count: 1,
          h2Count: 0,
          wordCount: 300,
          internalLinks: 1,
          structuredDataTypes: []
        }
      })
    });
    assert.equal(response.status, 400);
  });
  assert.equal(pool.queries.length, 0);
});


test('social content API creates cited platform drafts but never publishes', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/social/content-plan`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contentRequest: {
          brandName: 'Jerry Global',
          offerName: 'Workflow Assistant',
          audience: 'small business teams',
          customerProblem: 'manual task coordination',
          valueProposition: 'a clearer way to organize repeatable work',
          callToAction: 'Join the early access list',
          platforms: ['instagram', 'linkedin', 'x'],
          facts: [{
            claim: 'The prototype supports task lists and owner review.',
            sourceUrl: 'https://example.com/product-notes',
            observedAt: '2026-12-01T11:00:00.000Z'
          }]
        }
      })
    });
    assert.equal(response.status, 200);
    const payload = await response.json() as {
      publishingAuthorized: boolean;
      plan: { published: boolean; drafts: Array<{ platform: string; status: string; publishingAuthorized: boolean; sourceReferences: string[] }> };
    };
    assert.equal(payload.plan.drafts.length, 3);
    assert.equal(payload.plan.published, false);
    assert.equal(payload.publishingAuthorized, false);
    assert.ok(payload.plan.drafts.every(draft => draft.status === 'draft' && !draft.publishingAuthorized));
    assert.ok(payload.plan.drafts.every(draft => draft.sourceReferences.includes('https://example.com/product-notes')));
  });
  assert.equal(pool.queries.length, 0);
});

test('social content API rejects unsourced claims and insecure source URLs', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/social/content-plan`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contentRequest: {
          brandName: 'Jerry',
          offerName: 'Tool',
          audience: 'teams',
          customerProblem: 'manual work',
          valueProposition: 'simpler workflows',
          callToAction: 'Learn more',
          platforms: ['instagram'],
          facts: [{ claim: 'A claim', sourceUrl: 'http://example.com', observedAt: '2026-12-01T11:00:00.000Z' }]
        }
      })
    });
    assert.equal(response.status, 400);
  });
  assert.equal(pool.queries.length, 0);
});

test('router rejects oversized observation batches before database access', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/competitors/observations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ observations: Array.from({ length: 101 }, (_, index) => ({ id: String(index) })) })
    });
    assert.equal(response.status, 400);
  });
  assert.equal(pool.queries.length, 0);
  assert.equal(pool.transactionQueries.length, 0);
});
