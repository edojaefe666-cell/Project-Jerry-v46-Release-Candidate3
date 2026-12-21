import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverIncomeChannels } from './incomeOpportunityDiscovery';

test('searches every defined income channel with bounded results and preserves channel attribution', async () => {
  const calls: string[] = [];
  const result = await discoverIncomeChannels({
    apiKey: 'test-key',
    interests: ['AI automation'],
    maxResultsPerChannel: 99,
    search: async options => {
      calls.push(options.query);
      assert.equal(options.maxResults, 3);
      return { query: options.query, sources: [{
        title: 'Listing',
        url: 'https://example.com/listing#section',
        publishedDate: null,
        content: 'Source content',
      }] };
    },
  });
  assert.equal(calls.length, 10);
  assert.equal(result.searchedChannels.length, 10);
  assert.equal(result.failedChannels.length, 0);
  assert.equal(result.sources.length, 10);
  assert.ok(result.sources.every(item => item.channel && item.source.url === 'https://example.com/listing'));
  assert.ok(calls.every(query => query.includes('AI automation')));
});

test('isolates channel provider failures and continues remaining channels', async () => {
  let count = 0;
  const result = await discoverIncomeChannels({
    apiKey: 'test-key',
    search: async options => {
      count++;
      if (count === 3) throw new Error('provider rate limited');
      return { query: options.query, sources: [{
        title: 'Result ' + count,
        url: 'https://example.com/' + count,
        publishedDate: null,
        content: 'Evidence',
      }] };
    },
  });
  assert.equal(count, 10);
  assert.equal(result.searchedChannels.length, 9);
  assert.equal(result.failedChannels.length, 1);
  assert.match(result.failedChannels[0].reason, /rate limited/);
  assert.equal(result.sources.length, 9);
});

test('rejects non-HTTPS provider results and missing provider configuration', async () => {
  await assert.rejects(() => discoverIncomeChannels({ apiKey: ' ', search: async () => ({
    query: 'x', sources: [],
  }) }), /not configured/);
  const result = await discoverIncomeChannels({
    apiKey: 'key',
    search: async options => ({ query: options.query, sources: [{
      title: 'Unsafe', url: 'http://example.com', publishedDate: null, content: 'No',
    }] }),
  });
  assert.equal(result.sources.length, 0);
});
