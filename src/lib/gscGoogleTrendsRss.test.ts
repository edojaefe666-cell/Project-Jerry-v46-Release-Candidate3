import test from 'node:test';
import assert from 'node:assert/strict';
import { createGoogleTrendsRssConnector } from './gscGoogleTrendsRss.ts';

const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:ht="https://trends.google.com/trending/rss">
<channel><title>Trending Now</title>
<item><title>Solar energy &amp; storage</title><link>https://trends.google.com/trending/example</link>
<description>Search interest topic</description><pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>
<ht:approx_traffic>20,000+</ht:approx_traffic></item>
</channel></rss>`;

test('builds country-specific Google Trends RSS requests and normalizes trend items', async () => {
  const urls: string[] = [];
  const connector = createGoogleTrendsRssConnector(async (url) => {
    urls.push(url);
    return { status: 200, body: rss };
  });
  const docs = await connector.retrieve({
    query: 'solar energy', countryCodes: ['NG', 'US', 'NG'], limit: 5,
    since: '2026-11-01T00:00:00.000Z'
  });
  assert.equal(urls.length, 2);
  assert.ok(urls.some(url => new URL(url).searchParams.get('geo') === 'NG'));
  assert.ok(urls.some(url => new URL(url).searchParams.get('geo') === 'US'));
  assert.equal(docs.length, 2);
  assert.equal(docs[0].title, 'Solar energy & storage');
  assert.match(docs[0].summary, /20,000\+/);
  assert.equal(docs[0].publishedAt, '2026-12-01T10:00:00.000Z');
});

test('rejects failed HTTP responses and malformed RSS', async () => {
  const failed = createGoogleTrendsRssConnector(async () => ({ status: 429, body: 'slow down' }));
  await assert.rejects(() => failed.retrieve({
    query: 'anything', countryCodes: ['NG'], limit: 5, since: '2026-11-01T00:00:00.000Z'
  }));
  const malformed = createGoogleTrendsRssConnector(async () => ({ status: 200, body: '<rss><channel></channel></rss>' }));
  await assert.rejects(() => malformed.retrieve({
    query: 'anything', countryCodes: ['NG'], limit: 5, since: '2026-11-01T00:00:00.000Z'
  }));
});

test('rejects oversized feeds and DTD/entity declarations', async () => {
  const oversized = createGoogleTrendsRssConnector(async () => ({ status: 200, body: 'x'.repeat(512_001) }));
  await assert.rejects(() => oversized.retrieve({
    query: 'anything', countryCodes: ['NG'], limit: 5, since: '2026-11-01T00:00:00.000Z'
  }));
  const dtd = createGoogleTrendsRssConnector(async () => ({
    status: 200, body: '<!DOCTYPE rss [<!ENTITY x "boom">]><rss><channel></channel></rss>'
  }));
  await assert.rejects(() => dtd.retrieve({
    query: 'anything', countryCodes: ['NG'], limit: 5, since: '2026-11-01T00:00:00.000Z'
  }));
});

test('enforces bounded timeout configuration', () => {
  assert.throws(() => createGoogleTrendsRssConnector(async () => ({ status: 200, body: rss }), { timeoutMs: 50 }));
});

test('keeps successful country feeds when another country is rate-limited', async () => {
  const connector = createGoogleTrendsRssConnector(async url => {
    if (new URL(url).searchParams.get('geo') === 'NG') return { status: 429, body: 'rate limited' };
    return { status: 200, body: rss };
  });
  const docs = await connector.retrieve({
    query: 'market demand', countryCodes: ['NG', 'US'], limit: 5,
    since: '2026-11-01T00:00:00.000Z'
  });
  assert.equal(docs.length, 1);
  assert.deepEqual(docs[0].countryCodes, ['US']);
});

test('fails the provider when every requested country feed fails', async () => {
  const connector = createGoogleTrendsRssConnector(async () => ({ status: 503, body: 'unavailable' }));
  await assert.rejects(() => connector.retrieve({
    query: 'market demand', countryCodes: ['NG', 'US'], limit: 5,
    since: '2026-11-01T00:00:00.000Z'
  }));
});
