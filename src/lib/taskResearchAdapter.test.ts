import test from 'node:test';
import assert from 'node:assert/strict';
import { executeResearchTask, RESEARCH_ADAPTER_ID } from './taskResearchAdapter.ts';
import { verifyTaskExecutionEvidence } from './taskExecutionEvidence.ts';

const secret = 'test-only-research-adapter-secret-with-more-than-32-characters';
const task = { id: 'task-1', title: 'Compare renewable energy markets', description: 'Find recent market trends and source links.', category: 'research' as const };
const sources = [{
  title: 'Primary market report', url: 'https://example.org/report', publishedDate: '2026-01-01T00:00:00.000Z',
  content: 'The provider returned this source summary; verify it at the original source.',
}];

test('research adapter creates a bounded source-linked artifact and signed receipt', async () => {
  const result = await executeResearchTask({
    ownerUid: 'owner-123', executionId: 'exec-research-001', task, startedAt: '2026-12-06T00:00:00.000Z',
    tavilyApiKey: 'test-key', evidenceSecret: secret,
    fetchSource: async (options) => ({ finalUrl: options.url, status: 200, contentType: 'text/html', body: '<html><body>Original source evidence</body></html>', fetchedAt: '2026-12-06T00:00:01.000Z', redirects: 0, redirectChain: [options.url] }),
    search: async (options) => ({ query: options.query, sources }),
  });
  assert.equal(result.sourceCount, 1);
  const storedArtifact = JSON.parse(result.artifactPayload);
  assert.equal(storedArtifact.sources.length, 1);
  assert.equal(storedArtifact.audit.overallStatus, 'lead_only');
  assert.equal(storedArtifact.provenance.claimVerification, 'not_performed');
  assert.equal(storedArtifact.provenance.sources[0].status, 'provider_summary_unverified');
  assert.equal(storedArtifact.provenance.conflicts.length, 0);
  assert.equal(storedArtifact.primarySourceChecks[0].status, 'retrieved');
  assert.equal(storedArtifact.primarySourceChecks[0].leadAssessment.status, 'insufficient_text');
  assert.equal(storedArtifact.schemaVersion, 6);
  assert.deepEqual(storedArtifact.primarySourceChecks[0].redirectChain, ['https://example.org/report']);
  assert.match(storedArtifact.primarySourceChecks[0].providerTitleSha256, /^[a-f0-9]{64}$/);
  assert.match(storedArtifact.primarySourceChecks[0].providerSummarySha256, /^[a-f0-9]{64}$/);
  assert.match(storedArtifact.primarySourceChecks[0].extractedTextSha256, /^[a-f0-9]{64}$/);
  assert.equal(storedArtifact.claimAssessments.length, 1);
  assert.equal(storedArtifact.claimAssessments[0].status, 'insufficient_evidence');
  assert.equal(storedArtifact.claimAssessments[0].schemaVersion, 3);
  assert.equal(storedArtifact.claimAssessments[0].claim.originPublishedDate, '2026-01-01T00:00:00.000Z');
  assert.equal(storedArtifact.claimAssessments[0].evidence[0].claimId, storedArtifact.claimAssessments[0].claim.id);
  assert.equal(storedArtifact.claimAssessments[0].evidence[0].sourcePublishedDate, '2026-01-01T00:00:00.000Z');
  assert.equal(storedArtifact.claimAssessments[0].evidence[0].sourceFetchedAt, '2026-12-06T00:00:01.000Z');
  assert.equal(storedArtifact.sourceIndependence.status, 'unknown');
  assert.match(result.deliverableOutput, /Claim-level evidence review/);
  assert.match(result.deliverableOutput, /Source independence/);
  assert.match(result.deliverableOutput, /> Original source evidence/);
  assert.match(storedArtifact.primarySourceChecks[0].bodySha256, /^[a-f0-9]{64}$/);
  assert.match(result.deliverableOutput, /Original source evidence/);
  assert.match(result.deliverableOutput, /not verified facts/);
  assert.equal(result.evidence.artifactSha256, (await import('./taskExecutionEvidence.ts')).hashTaskArtifact(result.artifactPayload));
  assert.match(result.deliverableOutput, /https:\/\/example\.org\/report/);
  assert.match(result.deliverableOutput, /not independently verified facts/);
  assert.equal(result.projectedRevenueUsd, 0);
  assert.equal(verifyTaskExecutionEvidence(result.evidence, 'exec-research-001', 'owner-123', task.id, result.deliverableOutput, secret, [RESEARCH_ADAPTER_ID]), true);
});

test('research adapter refuses artifacts above the durable evidence size limit', async () => {
  await assert.rejects(() => executeResearchTask({
    ownerUid: 'owner-123', executionId: 'exec-large-artifact', task, startedAt: '2026-12-06T00:00:00.000Z',
    tavilyApiKey: 'test-key', evidenceSecret: secret,
    fetchSource: async (options) => ({ finalUrl: options.url, status: 200, contentType: 'text/html', body: '<html><body>Original source evidence</body></html>', fetchedAt: '2026-12-06T00:00:01.000Z', redirects: 0, redirectChain: [options.url] }),
    search: async (options) => ({
      query: options.query,
      sources: [{ title: 'Large source', url: 'https://example.org', publishedDate: null, content: 'x'.repeat(65_000) }],
    }),
  }), /durable storage limit/);
});

test('research adapter refuses non-research task categories', async () => {
  await assert.rejects(() => executeResearchTask({
    ownerUid: 'owner-123', executionId: 'exec-2', task: { ...task, category: 'financial' }, startedAt: '2026-12-06T00:00:00.000Z',
    tavilyApiKey: 'key', evidenceSecret: secret, fetchSource: async (options) => ({ finalUrl: options.url, status: 200, contentType: 'text/html', body: '<html><body>Original source evidence</body></html>', fetchedAt: '2026-12-06T00:00:01.000Z', redirects: 0, redirectChain: [options.url] }),
    search: async () => ({ query: '', sources }),
  }), /research tasks only/);
});

test('research adapter refuses empty source results and cancellation', async () => {
  await assert.rejects(() => executeResearchTask({
    ownerUid: 'owner-123', executionId: 'exec-3', task, startedAt: '2026-12-06T00:00:00.000Z', tavilyApiKey: 'key',
    evidenceSecret: secret, fetchSource: async (options) => ({ finalUrl: options.url, status: 200, contentType: 'text/html', body: '<html><body>Original source evidence</body></html>', fetchedAt: '2026-12-06T00:00:01.000Z', redirects: 0, redirectChain: [options.url] }),
    search: async () => ({ query: 'x', sources: [] }),
  }), /no usable sources/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(() => executeResearchTask({
    ownerUid: 'owner-123', executionId: 'exec-4', task, startedAt: '2026-12-06T00:00:00.000Z', tavilyApiKey: 'key',
    evidenceSecret: secret, signal: controller.signal,
    fetchSource: async (options) => ({ finalUrl: options.url, status: 200, contentType: 'text/html', body: '<html><body>Original source evidence</body></html>', fetchedAt: '2026-12-06T00:00:01.000Z', redirects: 0, redirectChain: [options.url] }),
    search: async () => ({ query: 'x', sources }),
  }), /cancelled/);
});

test('research adapter passes stop cancellation through to the provider and refuses completion', async () => {
  const controller = new AbortController();
  await assert.rejects(() => executeResearchTask({
    ownerUid: 'owner-123', executionId: 'exec-research-abort', task, startedAt: '2026-12-06T00:00:00.000Z',
    tavilyApiKey: 'test-key', evidenceSecret: secret, signal: controller.signal,
    fetchSource: async (options) => ({ finalUrl: options.url, status: 200, contentType: 'text/html', body: '<html><body>Original source evidence</body></html>', fetchedAt: '2026-12-06T00:00:01.000Z', redirects: 0, redirectChain: [options.url] }),
    search: async (options) => {
      assert.equal(options.signal, controller.signal);
      controller.abort(new Error('Emergency stop'));
      throw new Error('Provider request aborted.');
    },
  }), /Provider request aborted/);
});

test('validates provenance for the bounded primary-source retrieval subset', async () => {
  const providerSources = [0, 1, 2].map((index) => ({
    title: 'Provider source ' + index,
    url: 'https://example.org/report-' + index,
    publishedDate: null,
    content: 'Provider summary content for source ' + index + ' with enough words for claim extraction.',
  }));
  const result = await executeResearchTask({
    ownerUid: 'owner-123', executionId: 'exec-provenance-subset', task,
    startedAt: '2026-12-06T00:00:00.000Z', tavilyApiKey: 'test-key', evidenceSecret: secret,
    fetchSource: async (options) => ({
      finalUrl: options.url, status: 200, contentType: 'text/html',
      body: '<html><body>Original source evidence for the provider record.</body></html>',
      fetchedAt: '2026-12-06T00:00:01.000Z', redirects: 0, redirectChain: [options.url],
    }),
    search: async (options) => ({ query: options.query, sources: providerSources }),
  });
  const artifact = JSON.parse(result.artifactPayload);
  assert.equal(result.sourceCount, 3);
  assert.equal(artifact.sources.length, 3);
  assert.equal(artifact.primarySourceChecks.length, 2);
  assert.equal(artifact.primarySourceChecks[0].requestedUrl, providerSources[0].url);
  assert.equal(artifact.primarySourceChecks[1].requestedUrl, providerSources[1].url);
});
