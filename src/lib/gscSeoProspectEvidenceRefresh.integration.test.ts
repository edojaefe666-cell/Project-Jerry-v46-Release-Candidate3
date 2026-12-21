import assert from 'node:assert/strict';
import test from 'node:test';
import { refreshGscProspectFromApprovedPublicPage } from './gscSeoProspectEvidenceRefresh.ts';
import type { PostgresGscProspectRepository, GscProspectRecord } from '../db/gscProspectRepository.ts';

function setup(sourceReference = 'https://example.com/pricing') {
  const prospect = {
    id: 'prospect-1', sourceType: 'public_web', sourceReference,
    sourceObservedAt: '2026-12-20T12:00:00.000Z',
    evidenceSummary: 'Previous public pricing evidence summary.',
    confidenceScore: 74, countryCode: 'US', customerSegment: 'Small firms',
    buyerProblem: 'Manual operations consume time.', stage: 'researched',
    contactPermissionStatus: 'unknown', suppressed: false, nextAction: null,
    createdAt: '2026-12-20T12:00:00.000Z', updatedAt: '2026-12-20T12:00:00.000Z'
  } as GscProspectRecord;
  const calls: unknown[] = [];
  const repository = {
    async list() { return [prospect]; },
    async get() { return prospect; },
    async refreshResearchEvidence(id: string, evidence: unknown) {
      calls.push({ id, evidence });
      return { ...prospect, ...(evidence as object) };
    }
  } as unknown as PostgresGscProspectRepository;
  const controller = new AbortController();
  const input = {
    authenticatedOwnerUid: 'owner-1', configuredOwnerUid: 'owner-1',
    approvalId: 'approval_123456',
    approvalStore: { async consumeApprovedRequest() { return true; } },
    emergencyStop: { async acquire() { return { engaged: false, signal: controller.signal }; } },
    now: () => Date.parse('2026-12-21T12:00:00.000Z'),
    url: 'https://example.com/pricing', prospectId: 'prospect-1', repository,
    resolver: { async resolveAll() { return ['8.8.8.8']; } },
    transport: {
      async request() {
        return {
          statusCode: 200,
          headers: { 'content-type': 'text/html', 'content-length': '64' },
          body: new TextEncoder().encode('<html><h1>Pricing</h1><p>Plans and support for teams.</p></html>')
        };
      }
    }
  };
  return { input, calls };
}

test('approved public retrieval persists a content fingerprint and bounded evidence without changing funnel permissions', async () => {
  const h = setup();
  const result = await refreshGscProspectFromApprovedPublicPage(h.input);
  assert.equal(result.httpStatus, 200);
  assert.equal(result.retrievedUrl, 'https://example.com/pricing');
  assert.match(result.contentSha256, /^[a-f0-9]{64}$/);
  assert.equal(h.calls.length, 1);
  const persisted = h.calls[0] as { id: string; evidence: { confidenceScore: number; evidenceSummary: string; sourceReference: string } };
  assert.equal(persisted.id, 'prospect-1');
  assert.equal(persisted.evidence.confidenceScore, 74);
  assert.match(persisted.evidence.evidenceSummary, /SHA-256/);
  assert.match(persisted.evidence.evidenceSummary, /Pricing/);
  assert.equal(persisted.evidence.sourceReference, 'https://example.com/pricing');
});

test('refuses prospects whose existing source does not match the exact approved URL before consuming approval', async () => {
  const h = setup('https://example.com/other');
  let approvalConsumed = false;
  h.input.approvalStore.consumeApprovedRequest = async () => { approvalConsumed = true; return true; };
  await assert.rejects(() => refreshGscProspectFromApprovedPublicPage(h.input), /exactly match/);
  assert.equal(approvalConsumed, false);
  assert.equal(h.calls.length, 0);
});
