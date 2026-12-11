import test from 'node:test';
import assert from 'node:assert/strict';
import { scanGscResearchConnectors, type GscConnectorDefinition } from './gscResearchConnectors.ts';

const now = Date.parse('2026-12-01T12:00:00.000Z');
const request = { query: 'customer demand', countryCodes: ['NG', 'US'], limit: 10, since: '2026-11-01T00:00:00.000Z' };
const goodDoc = {
  id: 'report-1', url: 'https://data.example.org/report', title: 'Demand report',
  summary: 'Observed search interest increased.', accessedAt: '2026-12-01T11:00:00.000Z',
  publishedAt: '2026-11-29T00:00:00.000Z', countryCodes: ['NG', 'US']
};
const provider = (retrieve: GscConnectorDefinition['retrieve']): GscConnectorDefinition => ({
  id: 'public-market-data', publisher: 'Example Research', kind: 'market_research',
  allowedHosts: ['example.org'], retrieve
});

test('normalizes provider documents into unreviewed provenance records', async () => {
  const result = await scanGscResearchConnectors([provider(async () => [goodDoc])], request, now);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].source.review, 'unreviewed');
  assert.equal(result.items[0].source.kind, 'market_research');
  assert.deepEqual(result.items[0].countryCodes, ['NG', 'US']);
  assert.equal(result.failures.length, 0);
});

test('rejects non-allowlisted hosts and unsafe URL protocols', async () => {
  const result = await scanGscResearchConnectors([provider(async () => [
    { ...goodDoc, id: 'offsite', url: 'https://attacker.invalid/data' },
    { ...goodDoc, id: 'plain', url: 'http://data.example.org/data' }
  ])], request, now);
  assert.equal(result.items.length, 0);
  assert.equal(result.failures.length, 2);
  assert.ok(result.failures.every(f => f.reason === 'host_not_allowed' || f.reason === 'invalid_document'));
});

test('isolates provider errors so other sources still return', async () => {
  const broken = { ...provider(async () => { throw new Error('network unavailable'); }), id: 'broken' };
  const working = { ...provider(async () => [goodDoc]), id: 'working' };
  const result = await scanGscResearchConnectors([broken, working], request, now);
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.failures, [{ providerId: 'broken', reason: 'provider_error' }]);
});

test('rejects future, malformed and invalid-country documents', async () => {
  const result = await scanGscResearchConnectors([provider(async () => [
    { ...goodDoc, id: 'future', accessedAt: '2027-01-01T00:00:00.000Z' },
    { ...goodDoc, id: 'bad-country', countryCodes: ['NGA'] }
  ])], request, now);
  assert.equal(result.items.length, 0);
  assert.equal(result.failures.length, 2);
});

test('rejects malformed connector definitions and scan requests', async () => {
  await assert.rejects(() => scanGscResearchConnectors([
    { ...provider(async () => []), allowedHosts: ['*'] }
  ], request, now));
  await assert.rejects(() => scanGscResearchConnectors([], { ...request, limit: 101 }, now));
});
