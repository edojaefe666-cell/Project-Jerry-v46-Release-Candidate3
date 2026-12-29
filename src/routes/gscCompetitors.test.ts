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
  nextRows: Record<string, unknown>[] = [];
  approvalRows: Record<string, unknown>[] = [];
  termsRows: Record<string, unknown>[] = [{ termsSha256: 'b'.repeat(64) }];
  prospectRows: Record<string, unknown>[] = [];
  draftRows: Record<string, unknown>[] = [];

  async query<Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<{ rows: Row[] }> {
    this.queries.push({ sql, values });
    if (sql.includes('FROM jerry_gsc_seo_crawl_approvals')) return { rows: this.approvalRows as Row[] };
    if (sql.includes('FROM jerry_gsc_sales_follow_up_drafts')) return { rows: this.draftRows as Row[] };
    return { rows: this.nextRows as Row[] };
  }

  async connect() {
    const pool = this;
    return {
      query: async <Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<{ rows: Row[] }> => {
        this.transactionQueries.push({ sql, values });
        if (sql.includes('INSERT INTO jerry_gsc_seo_prospect_refresh_jobs')) return { rows: [{ job_id: values[0], status: 'queued' }] as Row[] };
        if (sql.includes('FROM jerry_gsc_prospects')) return { rows: pool.prospectRows as Row[] };
        if (sql.startsWith('INSERT INTO jerry_gsc_sales_follow_up_drafts')) return { rows: [{ id: 'draft-1', prospectId: 'prospect-1', subject: 'A thought about Northstar', body: 'Evidence-based follow-up', permissionStatus: 'unknown', reviewStatus: 'pending', evidenceFingerprint: 'a'.repeat(64), createdAt: '2026-12-29T00:00:00.000Z', reviewedAt: null, reviewNote: null }] as Row[] };
        if (sql.startsWith('SELECT status, terms_version')) return { rows: this.nextRows as Row[] };
        if (sql.includes('FROM jerry_gsc_commerce_offer_terms')) return { rows: pool.termsRows as Row[] };
        if (sql.startsWith('UPDATE jerry_gsc_commerce_offers')) {
          return { rows: [{ offerId: values[1], status: 'approved', ownerApprovalRef: values[2], approvedAt: '2026-12-01T12:00:00.000Z' }] as Row[] };
        }
        return { rows: [] as Row[] };
      },
      release: () => undefined
    };
  }
}

async function withApi(
  pool: FakePool,
  auth: RequestHandler,
  run: (baseUrl: string) => Promise<void>,
  configuredOwnerUid: string | null = 'firebase-owner-123'
): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use('/api/gsc', createGscCompetitorRouter({
    pool,
    requireAuth: auth,
    configuredOwnerUid: configuredOwnerUid ?? undefined,
    customerEmailHmacSecret: 'test-customer-email-hmac-secret-key',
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


test('prospect refresh enqueue is owner-only, exact-source scoped and persists idempotent queue intent without starting execution', async () => {
  const pool = new FakePool();
  pool.approvalRows = [{ approval_id: 'approval-0001' }];
  pool.nextRows = [{
    id: 'prospect-1', sourceType: 'public_web', sourceReference: 'https://example.com/pricing',
    sourceObservedAt: '2026-12-20T12:00:00.000Z', evidenceSummary: 'Existing public pricing evidence.',
    confidenceScore: 75, countryCode: 'US', customerSegment: 'SMB', buyerProblem: 'Manual work',
    stage: 'researched', contactPermissionStatus: 'unknown', suppressed: false,
    nextAction: null, createdAt: '2026-12-20T12:00:00.000Z', updatedAt: '2026-12-20T12:00:00.000Z'
  }];
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/seo/prospect-refresh-jobs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'Idempotency-Key': 'refresh-prospect-1' },
      body: JSON.stringify({ prospectId: 'prospect-1', approvalId: 'approval-0001', url: 'https://example.com/pricing', maxAttempts: 3 })
    });
    assert.equal(response.status, 202);
    const payload = await response.json() as { job: { jobId: string; status: string }; executionStarted: boolean; outreachAuthorized: boolean; spendingAuthorized: boolean };
    assert.match(payload.job.jobId, /^[0-9a-f-]{36}$/);
    assert.equal(payload.job.status, 'queued');
    assert.equal(payload.executionStarted, false);
    assert.equal(payload.outreachAuthorized, false);
    assert.equal(payload.spendingAuthorized, false);
  });
  assert.match(pool.queries[0].sql, /FROM jerry_gsc_seo_crawl_approvals/);
  assert.deepEqual(pool.queries[0].values, ['firebase-owner-123', 'approval-0001', 'https://example.com/pricing']);
  assert.ok(pool.queries[1].sql.includes('FROM jerry_gsc_prospects WHERE owner_uid=$1 AND prospect_id=$2'));
  const enqueue = pool.transactionQueries.find(query => query.sql.includes('INSERT INTO jerry_gsc_seo_prospect_refresh_jobs'));
  assert.ok(enqueue);
  assert.equal(enqueue.values[1], 'firebase-owner-123');
  assert.equal(enqueue.values[2], 'prospect-1');
  assert.equal(enqueue.values[3], 'approval-0001');
  assert.equal(enqueue.values[4], 'https://example.com/pricing');
  assert.equal(enqueue.values[5], 'refresh-prospect-1');
});

test('prospect refresh enqueue rejects a mismatched source and non-owner before queue insertion', async () => {
  const pool = new FakePool();
  pool.approvalRows = [{ approval_id: 'approval-0001' }];
  pool.nextRows = [{
    id: 'prospect-1', sourceType: 'public_web', sourceReference: 'https://example.com/other',
    stage: 'researched', suppressed: false
  }];
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/seo/prospect-refresh-jobs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'Idempotency-Key': 'refresh-prospect-2' },
      body: JSON.stringify({ prospectId: 'prospect-1', approvalId: 'approval-0001', url: 'https://example.com/pricing' })
    });
    assert.equal(response.status, 409);
  });
  assert.equal(pool.transactionQueries.length, 0);
  const other: RequestHandler = (request, _response, next) => {
    (request as AuthRequest).user = { uid: 'not-owner' } as NonNullable<AuthRequest['user']>;
    next();
  };
  await withApi(pool, other, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/seo/prospect-refresh-jobs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'Idempotency-Key': 'refresh-prospect-3' },
      body: JSON.stringify({ prospectId: 'prospect-1', approvalId: 'approval-0001', url: 'https://example.com/pricing' })
    });
    assert.equal(response.status, 403);
  });
  assert.equal(pool.transactionQueries.length, 0);
});

test('SEO crawl approval creation is restricted to the configured Firebase owner', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/seo/crawl-approvals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        approvalId: 'approval-0001',
        url: 'https://example.com/landing',
        expiresAt: '2026-12-02T12:00:00.000Z',
        maxRequests: 5
      })
    });
    assert.equal(response.status, 201);
    const payload = await response.json() as { crawlStarted: boolean; executionAuthorized: boolean };
    assert.equal(payload.crawlStarted, false);
    assert.equal(payload.executionAuthorized, false);
  });
  assert.equal(pool.queries.length, 1);
  assert.match(pool.queries[0].sql, /INSERT INTO jerry_gsc_seo_crawl_approvals/);
  assert.equal(pool.queries[0].values[0], 'firebase-owner-123');
  assert.equal(pool.queries[0].values[1], 'approval-0001');
  assert.equal(pool.queries[0].values[2], 'https://example.com/landing');
  assert.equal(pool.queries[0].values[5], 5);
});

test('SEO crawl approval API denies a different authenticated Firebase UID', async () => {
  const pool = new FakePool();
  const otherOwner: RequestHandler = (request, _response, next) => {
    (request as AuthRequest).user = { uid: 'firebase-other-user' } as NonNullable<AuthRequest['user']>;
    next();
  };
  await withApi(pool, otherOwner, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/seo/crawl-approvals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        approvalId: 'approval-0002',
        url: 'https://example.com',
        expiresAt: '2026-12-02T12:00:00.000Z',
        maxRequests: 1
      })
    });
    assert.equal(response.status, 403);
  });
  assert.equal(pool.queries.length, 0);
});

test('SEO crawl approval API fails closed when JERRY_OWNER_UID is not configured', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/seo/crawl-approvals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        approvalId: 'approval-0003',
        url: 'https://example.com',
        expiresAt: '2026-12-02T12:00:00.000Z',
        maxRequests: 1
      })
    });
    assert.equal(response.status, 503);
  }, null);
  assert.equal(pool.queries.length, 0);
});

test('SEO crawl approval API rejects insecure URLs, noncanonical expiry and invalid quota', async () => {
  for (const invalid of [
    { approvalId: 'approval-0004', url: 'http://example.com', expiresAt: '2026-12-02T12:00:00.000Z', maxRequests: 1 },
    { approvalId: 'approval-0005', url: 'https://example.com', expiresAt: '2026-12-02', maxRequests: 1 },
    { approvalId: 'approval-0006', url: 'https://example.com', expiresAt: '2026-12-02T12:00:00.000Z', maxRequests: 101 }
  ]) {
    const pool = new FakePool();
    await withApi(pool, verifiedOwnerAuth, async baseUrl => {
      const response = await fetch(`${baseUrl}/api/gsc/seo/crawl-approvals`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(invalid)
      });
      assert.equal(response.status, 400);
    });
    assert.equal(pool.queries.length, 0);
  }
});

test('SEO crawl approval listing requires the configured Firebase owner', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/seo/crawl-approvals`);
    assert.equal(response.status, 200);
    const payload = await response.json() as { approvals: unknown[]; crawlStarted: boolean; executionAuthorized: boolean };
    assert.deepEqual(payload.approvals, []);
    assert.equal(payload.crawlStarted, false);
    assert.equal(payload.executionAuthorized, false);
  });
  assert.equal(pool.queries.length, 1);
  assert.match(pool.queries[0].sql, /WHERE owner_uid=\$1/);
  assert.equal(pool.queries[0].values[0], 'firebase-owner-123');
});

test('SEO crawl approval listing denies non-owner and missing owner configuration', async () => {
  const pool = new FakePool();
  const other: RequestHandler = (request, _response, next) => {
    (request as AuthRequest).user = { uid: 'not-the-owner' } as NonNullable<AuthRequest['user']>;
    next();
  };
  await withApi(pool, other, async baseUrl => {
    assert.equal((await fetch(`${baseUrl}/api/gsc/seo/crawl-approvals`)).status, 403);
  });
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    assert.equal((await fetch(`${baseUrl}/api/gsc/seo/crawl-approvals`)).status, 503);
  }, null);
  assert.equal(pool.queries.length, 0);
});

test('SEO crawl approval revocation is owner-scoped and does not start a crawl', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/seo/crawl-approvals/approval-0007/revoke`, { method: 'POST' });
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { revoked: false });
  });
  assert.equal(pool.queries.length, 1);
  assert.match(pool.queries[0].sql, /UPDATE jerry_gsc_seo_crawl_approvals/);
  assert.equal(pool.queries[0].values[0], 'firebase-owner-123');
  assert.equal(pool.queries[0].values[1], 'approval-0007');
});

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

test('Global Sales offer catalog returns the client contract shape and remains owner-scoped', async () => {
  const pool = new FakePool();
  pool.nextRows = [{
    id: '00000000-0000-4000-8000-000000000001',
    brand: 'personal', offerType: 'digital_product', salesModel: 'direct_digital',
    title: 'Jerry guide', status: 'draft', amountMinorUnits: '1250', currency: 'USD',
    eligibleCountries: ['US'], termsVersion: 'v1', termsContent: 'These are the canonical offer terms for this test.',
    createdAt: '2026-12-01T12:00:00.000Z', updatedAt: '2026-12-01T12:00:00.000Z'
  }];
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/offers`);
    assert.equal(response.status, 200);
    const payload = await response.json() as { offers: Array<{ id: string; amountMinorUnits: string }>; checkoutEnabled?: boolean };
    assert.equal(payload.offers[0].id, '00000000-0000-4000-8000-000000000001');
    assert.equal(payload.offers[0].amountMinorUnits, '1250');
  });
  assert.equal(pool.queries.length, 1);
  assert.match(pool.queries[0].sql, /offer_id AS id/);
  assert.equal(pool.queries[0].values[0], 'firebase-owner-123');
});

test('Global Sales offer catalog fails closed without owner configuration', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    assert.equal((await fetch(`${baseUrl}/api/gsc/commerce/offers`)).status, 503);
  }, null);
  assert.equal(pool.queries.length, 0);
});

test('Global Sales offer creation persists a draft using authenticated owner scope and never approves it', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/offers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ownerUid: 'forged-owner',
        brand: 'personal',
        offerType: 'digital_product',
        salesModel: 'direct_digital',
        title: 'Jerry digital guide',
        amountMinorUnits: '125000',
        currency: 'NGN',
        eligibleCountries: ['NG'],
        termsVersion: '2026-12-v1', termsContent: 'These are the canonical offer terms for this test.'
      })
    });
    assert.equal(response.status, 201);
    const payload = await response.json() as { offer: { id: string; status: string; amountMinorUnits: string; currency: string }; checkoutEnabled: boolean };
    assert.match(payload.offer.id, /^[0-9a-f-]{36}$/i);
    assert.equal(payload.offer.status, 'draft');
    assert.equal(payload.offer.amountMinorUnits, '125000');
    assert.equal(payload.offer.currency, 'NGN');
    assert.equal(payload.checkoutEnabled, false);
  });
  assert.equal(pool.queries.length, 0);
  const insert = pool.transactionQueries.find(query => query.sql.includes('INSERT INTO jerry_gsc_commerce_offers'));
  const audit = pool.transactionQueries.find(query => query.sql.includes('INSERT INTO jerry_gsc_commerce_offer_events'));
  assert.ok(insert);
  assert.ok(audit);
  assert.equal(insert.values[0], 'firebase-owner-123');
  assert.equal(insert.values[5], 'Jerry digital guide');
  assert.ok(pool.transactionQueries.some(query => query.sql === 'COMMIT'));
});

test('Global Sales offer creation rejects client-controlled prices with decimals and invalid country codes', async () => {
  for (const override of [{ amountMinorUnits: '1250.50' }, { eligibleCountries: ['Nigeria'] }]) {
    const pool = new FakePool();
    await withApi(pool, verifiedOwnerAuth, async baseUrl => {
      const response = await fetch(`${baseUrl}/api/gsc/commerce/offers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          brand: 'personal', offerType: 'digital_product', salesModel: 'direct_digital',
          title: 'Jerry guide', amountMinorUnits: '125000', currency: 'NGN',
          eligibleCountries: ['NG'], termsVersion: '2026-12-v1', ...override
        })
      });
      assert.equal(response.status, 400);
    });
    assert.equal(pool.queries.length, 0);
  }
});

test('Global Sales offer approval fails closed when immutable terms are missing', async () => {
  const pool = new FakePool();
  pool.nextRows = [{ status: 'draft', termsVersion: 'v1' }];
  pool.termsRows = [];
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/offers/00000000-0000-4000-8000-000000000001/approve`, { method: 'POST' });
    assert.equal(response.status, 409);
  });
  assert.ok(pool.transactionQueries.some(query => query.sql === 'ROLLBACK'));
  assert.ok(!pool.transactionQueries.some(query => query.sql.includes('UPDATE jerry_gsc_commerce_offers')));
});

test('Global Sales offer approval records a separate explicit owner action', async () => {
  const pool = new FakePool();
  pool.nextRows = [{ status: 'draft', termsVersion: 'v1', termsContent: 'These are the canonical offer terms for this test.' }];
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/offers/00000000-0000-4000-8000-000000000001/approve`, { method: 'POST' });
    assert.equal(response.status, 200);
    const payload = await response.json() as { offer: { status: string }; checkoutEnabled: boolean };
    assert.equal(payload.offer.status, 'approved');
    assert.equal(payload.checkoutEnabled, false);
  });
  assert.equal(pool.queries.length, 0);
  const update = pool.transactionQueries.find(query => query.sql.includes('UPDATE jerry_gsc_commerce_offers'));
  assert.ok(update);
  assert.match(update.sql, /WHERE owner_uid=\$1 AND offer_id=\$2 AND status='draft'/);
  assert.equal(update.values[0], 'firebase-owner-123');
  assert.ok(pool.transactionQueries.some(query => query.sql.includes('INSERT INTO jerry_gsc_commerce_offer_events')));
  assert.ok(pool.transactionQueries.some(query => query.sql === 'COMMIT'));
});

test('Global Sales offer catalog denies a different authenticated Firebase UID', async () => {
  const pool = new FakePool();
  const otherOwner: RequestHandler = (request, _response, next) => {
    (request as AuthRequest).user = { uid: 'firebase-other-user' } as NonNullable<AuthRequest['user']>;
    next();
  };
  await withApi(pool, otherOwner, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/offers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ brand: 'personal', offerType: 'digital_product', salesModel: 'direct_digital',
        title: 'Guide', amountMinorUnits: '100', currency: 'NGN', eligibleCountries: ['NG'], termsVersion: 'v1', termsContent: 'These are the canonical offer terms for this test.' })
    });
    assert.equal(response.status, 403);
  });
  assert.equal(pool.queries.length, 0);
});


test('Global Sales offer creation stores a draft under the authenticated owner and never approves it', async () => {
  const pool = new FakePool();
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/offers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ownerUid: 'attacker',
        brand: 'personal',
        offerType: 'digital_product',
        salesModel: 'direct_digital',
        title: 'Example guide',
        amountMinorUnits: '1250',
        currency: 'USD',
        eligibleCountries: ['US'],
        termsVersion: 'v1', termsContent: 'These are the canonical offer terms for this test.'
      })
    });
    assert.equal(response.status, 201);
    const payload = await response.json() as { offer: { id: string; status: string }; checkoutEnabled: boolean };
    assert.match(payload.offer.id, /^[0-9a-f-]{36}$/i);
    assert.equal(payload.offer.status, 'draft');
    assert.equal(payload.checkoutEnabled, false);
  });
  assert.equal(pool.queries.length, 0);
  const insert = pool.transactionQueries.find(query => query.sql.includes('INSERT INTO jerry_gsc_commerce_offers'));
  const audit = pool.transactionQueries.find(query => query.sql.includes('INSERT INTO jerry_gsc_commerce_offer_events'));
  assert.ok(insert);
  assert.ok(audit);
  assert.equal(insert.values[0], 'firebase-owner-123');
  assert.equal(insert.values[6], '1250');
  assert.ok(pool.transactionQueries.some(query => query.sql === 'COMMIT'));
});

test('Global Sales offer creation rejects invalid price, currency and non-explicit country eligibility', async () => {
  const invalidOffers = [
    { brand: 'personal', offerType: 'digital_product', salesModel: 'direct_digital', title: 'Guide', amountMinorUnits: '1.25', currency: 'USD', eligibleCountries: ['US'], termsVersion: 'v1', termsContent: 'These are the canonical offer terms for this test.' },
    { brand: 'personal', offerType: 'digital_product', salesModel: 'direct_digital', title: 'Guide', amountMinorUnits: '125', currency: 'BTC', eligibleCountries: ['US'], termsVersion: 'v1', termsContent: 'These are the canonical offer terms for this test.' },
    { brand: 'personal', offerType: 'digital_product', salesModel: 'direct_digital', title: 'Guide', amountMinorUnits: '125', currency: 'USD', eligibleCountries: ['Worldwide'], termsVersion: 'v1', termsContent: 'These are the canonical offer terms for this test.' }
  ];
  for (const offer of invalidOffers) {
    const pool = new FakePool();
    await withApi(pool, verifiedOwnerAuth, async baseUrl => {
      const response = await fetch(`${baseUrl}/api/gsc/commerce/offers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(offer)
      });
      assert.equal(response.status, 400);
    });
    assert.equal(pool.queries.length, 0);
  }
});

test('Global Sales offer approval requires the configured owner and records an explicit approval', async () => {
  const pool = new FakePool();
  pool.nextRows = [{ status: 'draft', termsVersion: 'v1' }];
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/offers/00000000-0000-4000-8000-000000000001/approve`, { method: 'POST' });
    assert.equal(response.status, 200);
    const payload = await response.json() as { offer: { status: string }; checkoutEnabled: boolean };
    assert.equal(payload.offer.status, 'approved');
    assert.equal(payload.checkoutEnabled, false);
  });
  assert.equal(pool.queries.length, 0);
  const update = pool.transactionQueries.find(query => query.sql.includes('UPDATE jerry_gsc_commerce_offers'));
  assert.ok(update);
  assert.match(update.sql, /approved_by_uid=\$1/);
  assert.equal(update.values[0], 'firebase-owner-123');
  assert.ok(pool.transactionQueries.some(query => query.sql.includes('INSERT INTO jerry_gsc_commerce_offer_events')));
});

test('GSC prospect acquisition routes deny non-owner access before persistence', async () => {
  const pool = new FakePool();
  const otherOwner: RequestHandler = (request, _response, next) => {
    (request as AuthRequest).user = { uid: 'firebase-other-user' } as NonNullable<AuthRequest['user']>;
    next();
  };
  await withApi(pool, otherOwner, async baseUrl => {
    const create = await fetch(`${baseUrl}/api/gsc/commerce/prospects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sourceType: 'public_web' })
    });
    assert.equal(create.status, 403);
    const list = await fetch(`${baseUrl}/api/gsc/commerce/prospects`);
    assert.equal(list.status, 403);
    const suppress = await fetch(`${baseUrl}/api/gsc/commerce/prospects/prospect-1/suppress`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ evidenceReference: 'unsubscribe-evidence-1' })
    });
    assert.equal(suppress.status, 403);
  });
  assert.equal(pool.queries.length, 0);
  assert.equal(pool.transactionQueries.length, 0);
});

test('sales follow-up draft creation is owner-only, persisted for review and never sends', async () => {
  const pool = new FakePool();
  pool.prospectRows = [{
    prospectId: 'prospect-1',
    buyerProblem: 'Manual client intake delays customer onboarding.',
    evidenceSummary: 'The company website describes a manual enquiry and booking process.',
    contactPermissionStatus: 'unknown',
    suppressed: false
  }];
  await withApi(pool, verifiedOwnerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/prospects/prospect-1/follow-up-drafts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'Idempotency-Key': 'sales-draft-0001' },
      body: JSON.stringify({ businessName: 'Northstar Bookkeeping', recipientName: 'Alex' })
    });
    assert.equal(response.status, 201);
    const payload = await response.json() as { draft: { reviewStatus: string }; sendAllowed: boolean; contactAttempted: boolean };
    assert.equal(payload.draft.reviewStatus, 'pending');
    assert.equal(payload.sendAllowed, false);
    assert.equal(payload.contactAttempted, false);
  });
  assert.ok(pool.transactionQueries.some(query => query.sql.includes('INSERT INTO jerry_gsc_sales_follow_up_drafts')));
  assert.ok(pool.transactionQueries.some(query => query.sql.includes('INSERT INTO jerry_gsc_sales_follow_up_draft_events')));
  assert.ok(!pool.transactionQueries.some(query => /UPDATE jerry_gsc_prospects|sendMail|sendMessage/i.test(query.sql)));
});

test('sales follow-up draft API rejects a non-owner before touching the database', async () => {
  const pool = new FakePool();
  const otherOwner: RequestHandler = (request, _response, next) => {
    (request as AuthRequest).user = { uid: 'firebase-other-user' } as NonNullable<AuthRequest['user']>;
    next();
  };
  await withApi(pool, otherOwner, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/prospects/prospect-1/follow-up-drafts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'Idempotency-Key': 'sales-draft-0002' },
      body: JSON.stringify({ businessName: 'Northstar Bookkeeping' })
    });
    assert.equal(response.status, 403);
  });
  assert.equal(pool.transactionQueries.length, 0);
  assert.equal(pool.queries.length, 0);
});
