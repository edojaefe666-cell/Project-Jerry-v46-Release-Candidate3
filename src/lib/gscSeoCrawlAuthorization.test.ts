import assert from 'node:assert/strict';
import test from 'node:test';
import { crawlGscSeoPageWithOwnerAuthorization } from './gscSeoCrawlAuthorization.ts';
import type {
  GscSeoCrawlApprovalClaim,
  GscSeoCrawlApprovalStore,
  GscSeoEmergencyStopController
} from './gscSeoCrawlAuthorization.ts';
import type { GscSeoPinnedHttpsRequest, GscSeoPinnedHttpsTransport } from './gscSeoCrawler.ts';

function harness(overrides: {
  owner?: string;
  configuredOwner?: string;
  stopEngaged?: boolean;
  consume?: boolean;
  stopAfterConsume?: boolean;
} = {}) {
  const claims: GscSeoCrawlApprovalClaim[] = [];
  const requests: GscSeoPinnedHttpsRequest[] = [];
  const controller = new AbortController();
  const approvalStore: GscSeoCrawlApprovalStore = {
    async consumeApprovedRequest(claim) {
      claims.push(claim);
      if (overrides.stopAfterConsume) controller.abort();
      return overrides.consume ?? true;
    }
  };
  const emergencyStop: GscSeoEmergencyStopController = {
    async acquire() {
      return { engaged: overrides.stopEngaged ?? false, signal: controller.signal };
    }
  };
  const transport: GscSeoPinnedHttpsTransport = {
    async request(request) {
      requests.push(request);
      return {
        statusCode: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
        body: new TextEncoder().encode('<html><title>safe</title></html>')
      };
    }
  };
  return {
    claims, requests, controller, approvalStore, emergencyStop, transport,
    input: {
      authenticatedOwnerUid: overrides.owner ?? 'owner-1',
      configuredOwnerUid: overrides.configuredOwner ?? 'owner-1',
      approvalId: 'approval-1',
      url: 'https://example.com/page#fragment',
      approvalStore,
      emergencyStop,
      resolver: { async resolveAll() { return ['8.8.8.8']; } },
      transport,
      now: () => 1_800_000_000_000
    }
  };
}

test('owner mismatch is denied before stop or approval services are called', async () => {
  const h = harness({ owner: 'other-user' });
  await assert.rejects(() => crawlGscSeoPageWithOwnerAuthorization(h.input), /configured project owner/);
  assert.equal(h.claims.length, 0);
  assert.equal(h.requests.length, 0);
});

test('engaged emergency stop denies crawl before consuming owner approval', async () => {
  const h = harness({ stopEngaged: true });
  await assert.rejects(() => crawlGscSeoPageWithOwnerAuthorization(h.input), /emergency stop/);
  assert.equal(h.claims.length, 0);
  assert.equal(h.requests.length, 0);
});

test('missing or exhausted exact-URL approval denies the network request', async () => {
  const h = harness({ consume: false });
  await assert.rejects(() => crawlGscSeoPageWithOwnerAuthorization(h.input), /No active, unexpired owner approval/);
  assert.equal(h.claims.length, 1);
  assert.equal(h.claims[0].canonicalUrl, 'https://example.com/page');
  assert.equal(h.requests.length, 0);
});

test('approved owner crawl consumes one exact-URL claim and propagates emergency stop signal', async () => {
  const h = harness();
  const result = await crawlGscSeoPageWithOwnerAuthorization(h.input);
  assert.equal(result.executionAuthorized, false);
  assert.equal(result.url, 'https://example.com/page');
  assert.equal(h.claims.length, 1);
  assert.equal(h.claims[0].ownerUid, 'owner-1');
  assert.equal(h.claims[0].approvalId, 'approval-1');
  assert.equal(h.claims[0].canonicalUrl, 'https://example.com/page');
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].signal, h.controller.signal);
});

test('stop activated after approval but before request prevents the crawl', async () => {
  const h = harness({ stopAfterConsume: true });
  await assert.rejects(() => crawlGscSeoPageWithOwnerAuthorization(h.input), /emergency stop was activated before/);
  assert.equal(h.claims.length, 1);
  assert.equal(h.requests.length, 0);
});
