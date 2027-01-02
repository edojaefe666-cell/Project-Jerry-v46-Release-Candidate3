import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express, { type RequestHandler } from 'express';
import type { AuthRequest } from '../middleware/authCore.ts';
import { createIncomeOpportunitySourceCaptureRouter } from './incomeOpportunitySourceCaptureRoutes.ts';

const opportunityId = '00000000-0000-4000-8000-000000000001';
const captureId = '00000000-0000-4000-8000-000000000002';
const capture = {
  status: 'allowlisted_source_and_listing_text_matched',
  requestedUrl: 'https://procurement.example.org/listing',
  finalUrl: 'https://procurement.example.org/listing',
  hostname: 'procurement.example.org',
  operatorNameMatch: true,
  listingTitleMatch: true,
  pageTitle: 'SME Automation Contract',
  contentType: 'text/html',
  fetchedAt: '2027-01-02T08:00:00.000Z',
  contentSha256: 'a'.repeat(64),
  redirects: 0,
  trustBoundary: 'owner_configured_domain_allowlist_and_pinned_tls_capture',
  sourceTrust: 'unknown',
  claimVerification: 'not_performed',
  claims: { sourceContentSha256: 'a'.repeat(64), candidates: [] },
} as never;

async function withApi(auth: RequestHandler, configuredOwnerUid: string | undefined,
  approvedDomains: string[], run: (url: string) => Promise<void>,
  list = async () => [{ opportunity_id: opportunityId, source_url: 'https://procurement.example.org/listing',
    operator_name: 'Example Buyer', listing_title: 'SME Automation Contract' }]) {
  const app = express();
  app.use(express.json());
  app.use('/api', createIncomeOpportunitySourceCaptureRouter({
    requireAuth: auth,
    configuredOwnerUid,
    approvedDomains,
    list,
    capture: async () => capture,
    persist: async () => ({ captureId, inserted: true }),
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

test('official source capture is owner-only before opportunity lookup', async () => {
  await withApi(authFor('other-user'), 'jerry-owner-uid', ['example.org'], async url => {
    const response = await fetch(`${url}/api/income-opportunities/${opportunityId}/source-captures`, { method: 'POST' });
    assert.equal(response.status, 403);
  });
});

test('capture refuses to run when the owner domain allowlist is absent', async () => {
  await withApi(authFor('jerry-owner-uid'), 'jerry-owner-uid', [], async url => {
    const response = await fetch(`${url}/api/income-opportunities/${opportunityId}/source-captures`, { method: 'POST' });
    assert.equal(response.status, 503);
  });
});

test('owner capture uses stored opportunity details and persists unverified evidence', async () => {
  let capturedUrl = '';
  await withApi(authFor('jerry-owner-uid'), 'jerry-owner-uid', ['example.org'], async url => {
    const response = await fetch(`${url}/api/income-opportunities/${opportunityId}/source-captures`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'https://attacker.example.net/override' }),
    });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    assert.equal(body.captureId, captureId);
    assert.equal(body.sourceTrust, 'unknown');
    assert.equal(body.claimVerification, 'not_performed');
    assert.equal(body.contentSha256, 'a'.repeat(64));
  }, async () => [{ opportunity_id: opportunityId, source_url: 'https://procurement.example.org/listing',
    operator_name: 'Example Buyer', listing_title: 'SME Automation Contract' }].map(row => {
      capturedUrl = row.source_url; return row;
    }));
  assert.equal(capturedUrl, 'https://procurement.example.org/listing');
});

test('capture returns not found for opportunities outside the owner review queue', async () => {
  await withApi(authFor('jerry-owner-uid'), 'jerry-owner-uid', ['example.org'], async url => {
    const response = await fetch(`${url}/api/income-opportunities/${opportunityId}/source-captures`, { method: 'POST' });
    assert.equal(response.status, 404);
  }, async () => []);
});
