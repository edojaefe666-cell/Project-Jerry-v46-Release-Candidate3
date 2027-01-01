import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express, { type RequestHandler } from 'express';
import type { AuthRequest } from '../middleware/authCore.ts';
import { createIncomeOpportunityReviewRouter } from './incomeOpportunityReviewRoutes.ts';

const opportunityId = '00000000-0000-4000-8000-000000000001';
const captureId = '00000000-0000-4000-8000-000000000002';
const digest = 'a'.repeat(64);

async function withApi(auth: RequestHandler, run: (url: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use('/api', createIncomeOpportunityReviewRouter({
    requireAuth: auth,
    configuredOwnerUid: 'jerry-owner-uid',
    list: async () => [{ opportunity_id: opportunityId }],
    review: async () => ({ reviewEventId: '00000000-0000-4000-8000-000000000003' }),
  }));
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

function authFor(uid: string): RequestHandler {
  return (request, _response, next) => {
    (request as AuthRequest).user = { uid } as NonNullable<AuthRequest['user']>;
    next();
  };
}

test('income opportunity list is owner-only before storage access', async () => {
  await withApi(authFor('other-user'), async url => {
    const response = await fetch(`${url}/api/income-opportunities`);
    assert.equal(response.status, 403);
  });
});

test('owner can read their income opportunity review queue without caching', async () => {
  await withApi(authFor('jerry-owner-uid'), async url => {
    const response = await fetch(`${url}/api/income-opportunities`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).opportunities.length, 1);
  });
});

test('income opportunity review rejects malformed source-bound decisions', async () => {
  await withApi(authFor('jerry-owner-uid'), async url => {
    const response = await fetch(`${url}/api/income-opportunities/${opportunityId}/reviews`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ captureId, sourceSha256: digest, candidateIndex: -1, decision: 'confirmed_by_owner' }),
    });
    assert.equal(response.status, 400);
  });
});

test('non-owner cannot submit an income opportunity review decision', async () => {
  await withApi(authFor('other-user'), async url => {
    const response = await fetch(`${url}/api/income-opportunities/${opportunityId}/reviews`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ captureId, sourceSha256: digest, candidateIndex: 0, decision: 'confirmed_by_owner' }),
    });
    assert.equal(response.status, 403);
  });
});

test('owner review response does not promote human review into automated verification', async () => {
  await withApi(authFor('jerry-owner-uid'), async url => {
    const response = await fetch(`${url}/api/income-opportunities/${opportunityId}/reviews`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ captureId, sourceSha256: digest, candidateIndex: 0, decision: 'needs_more_evidence' }),
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).automatedVerification, 'not_verified');
  });
});
