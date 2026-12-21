import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express, { type RequestHandler } from 'express';
import type { AuthRequest } from '../middleware/authCore.ts';
import { createGscCompetitorRouter } from './gscCompetitors.ts';

async function withApi(auth: RequestHandler, run: (url: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use('/api/gsc', createGscCompetitorRouter({
    pool: {} as never,
    requireAuth: auth,
    configuredOwnerUid: 'jerry-owner-uid',
  }));
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

const ownerAuth: RequestHandler = (request, _response, next) => {
  (request as AuthRequest).user = { uid: 'jerry-owner-uid' } as NonNullable<AuthRequest['user']>;
  next();
};
const otherAuth: RequestHandler = (request, _response, next) => {
  (request as AuthRequest).user = { uid: 'different-user' } as NonNullable<AuthRequest['user']>;
  next();
};

test('sponsorship review endpoints reject non-owner identities before storage access', async () => {
  await withApi(otherAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/proposals`);
    assert.equal(response.status, 403);
  });
});

test('official sponsorship source verification is owner-only before database access', async () => {
  await withApi(otherAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/verify-source`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 403);
  });
});

test('sponsorship review endpoints reject malformed opportunity identifiers', async () => {
  await withApi(ownerAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/not-a-uuid/history`);
    assert.equal(response.status, 400);
  });
});

test('sponsorship review API cannot record an application submission or submission authorization', async () => {
  await withApi(ownerAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/review-events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ eventType: 'submission_authorized', ownerUid: 'attacker' }),
    });
    assert.equal(response.status, 400);
  });
});

test('owner review API cannot forge server-generated source or fit evidence events', async () => {
  await withApi(ownerAuth, async url => {
    for (const eventType of ['source_checked', 'fit_scored', 'fulfilment_verified', 'agreement_verified', 'settlement_reconciled', 'funds_received', 'award_verified']) {
      const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/review-events`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ eventType, evidenceReference: 'forged', details: { officialSourceVerified: true, fitScore: 100 } }),
      });
      assert.equal(response.status, 400, eventType);
    }
  });
});

test('sponsorship proposal API validates proposal payload before database access', async () => {
  await withApi(ownerAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/proposals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ proposalText: '', sourceCheckedAt: 'invalid', ownerUid: 'attacker' }),
    });
    assert.equal(response.status, 400);
  });
});

test('sponsorship opportunity capture rejects non-HTTPS sources before storage access', async () => {
  await withApi(ownerAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sponsorName: 'Example Sponsor', programName: 'Innovation Pilot',
        sourceUrl: 'http://example.com/programme', geography: 'US',
      }),
    });
    assert.equal(response.status, 400);
  });
});

test('non-owner cannot create sponsorship opportunities', async () => {
  await withApi(otherAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sponsorName: 'Example Sponsor', programName: 'Innovation Pilot',
        sourceUrl: 'https://example.com/programme',
      }),
    });
    assert.equal(response.status, 403);
  });
});

test('claim review endpoint validates required source-bound decision fields before database access', async () => {
  await withApi(ownerAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/claim-reviews`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'confirmed_by_owner', candidateIndex: -1 }),
    });
    assert.equal(response.status, 400);
  });
});

test('non-owner cannot submit a sponsorship claim review decision', async () => {
  await withApi(otherAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/claim-reviews`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sourceEventId: '11111111-2222-4333-8444-555555555555',
        sourceContentSha256: 'a'.repeat(64), candidateIndex: 0, decision: 'confirmed_by_owner',
      }),
    });
    assert.equal(response.status, 403);
  });
});

test('generic owner review endpoint cannot forge structured sponsorship claim-review evidence', async () => {
  await withApi(ownerAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/review-events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        eventType: 'eligibility_reviewed',
        evidenceReference: 'a'.repeat(64),
        details: { claimReview: { decision: 'confirmed_by_owner', automatedVerification: 'not_verified' } },
      }),
    });
    assert.equal(response.status, 400);
  });
});

test('sponsorship lifecycle projection is owner-only before storage access', async () => {
  await withApi(otherAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/lifecycle`);
    assert.equal(response.status, 403);
  });
});

test('sponsorship lifecycle projection rejects malformed opportunity identifiers', async () => {
  await withApi(ownerAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/not-a-uuid/lifecycle`);
    assert.equal(response.status, 400);
  });
});

test('recognition owner-decision endpoint validates snapshot binding before storage access', async () => {
  await withApi(ownerAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/recognition-reviews/00000000-0000-4000-8000-000000000002/owner-decision`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'approved_for_accounting_review' }),
    });
    assert.equal(response.status, 400);
  });
});

test('non-owner cannot record sponsorship recognition approval', async () => {
  await withApi(otherAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/recognition-reviews/00000000-0000-4000-8000-000000000002/owner-decision`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ evidenceSnapshotSha256: 'a'.repeat(64), decision: 'approved_for_accounting_review' }),
    });
    assert.equal(response.status, 403);
  });
});

test('persisted recognition builder validates agreement reference before storage access', async () => {
  await withApi(ownerAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/recognition-reviews/build`, {
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({agreementReference:' '}),
    });
    assert.equal(response.status,400);
  });
});

test('non-owner cannot build persisted sponsorship recognition reviews', async () => {
  await withApi(otherAuth, async url => {
    const response = await fetch(`${url}/api/gsc/sponsorship/opportunities/00000000-0000-4000-8000-000000000001/recognition-reviews/build`, {
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({agreementReference:'agreement-123'}),
    });
    assert.equal(response.status,403);
  });
});
