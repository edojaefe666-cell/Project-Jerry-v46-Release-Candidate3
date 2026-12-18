import test from 'node:test';
import assert from 'node:assert/strict';
import { runResearchIntelligence } from './researchIntelligenceSpecialist.ts';

test('Research Intelligence returns bounded, deduplicated source references and evidence warning', async () => {
  const report = await runResearchIntelligence({
    query: 'renewable energy small businesses Nigeria',
    apiKey: 'test-provider-key',
    fetchImpl: async (_input, init) => {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.max_results, 5);
      return new Response(JSON.stringify({ results: [
        { title: 'Primary report', url: 'https://example.org/report', content: 'Source text' },
        { title: 'Duplicate', url: 'https://example.org/report#top', content: 'Duplicate text' },
        { title: 'Unsafe', url: 'javascript:alert(1)', content: 'Unsafe text' },
      ] }), { status: 200 });
    },
  });
  assert.equal(report.status, 'sources_found');
  assert.equal(report.sourceCount, 1);
  assert.equal(report.sources[0].url, 'https://example.org/report');
  assert.match(report.evidenceWarning, /not independently verified facts/);
});

test('Research Intelligence fails closed when provider is unavailable', async () => {
  await assert.rejects(() => runResearchIntelligence({
    query: 'market research',
    apiKey: 'test-provider-key',
    fetchImpl: async () => new Response('unavailable', { status: 503 }),
  }), /HTTP 503/);
});

test('Research Intelligence supports owner cancellation', async () => {
  const controller = new AbortController();
  const pending = runResearchIntelligence({
    query: 'market research',
    apiKey: 'test-provider-key',
    signal: controller.signal,
    fetchImpl: async (_input, init) => await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    }),
  });
  await new Promise(resolve => setImmediate(resolve));
  controller.abort(new Error('owner stop'));
  await assert.rejects(pending);
});
