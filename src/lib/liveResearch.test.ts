import test from 'node:test';
import assert from 'node:assert/strict';
import { searchLiveResearch, searchAcrossResearchProviders, createTavilyResearchProvider, createBraveResearchProvider, createSerperResearchProvider, createConfiguredResearchProviders, checkResearchProviderConnectivity } from './liveResearch';

test('returns bounded source references and strips unsafe URL components', async () => {
  let request: any;
  const result = await searchLiveResearch({
    query: 'Nigeria small business demand',
    apiKey: 'tavily-secret',
    fetchImpl: async (input, init) => {
      assert.equal(String(input), 'https://api.tavily.com/search');
      request = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ results: [
        { title: 'Market report', url: 'https://example.com/report#section', published_date: '2026-11-20', content: 'Evidence text' },
        { title: 'Duplicate', url: 'https://example.com/report', content: 'Duplicate evidence' },
        { title: 'Unsafe', url: 'javascript:alert(1)', content: 'Do not include' },
        { title: 'Credentials', url: 'https://user:pass@example.org/x', content: 'Do not include' },
      ] }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  assert.equal(request.api_key, 'tavily-secret');
  assert.equal(request.max_results, 5);
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].url, 'https://example.com/report');
  assert.equal(result.sources[0].publishedDate, '2026-11-20T00:00:00.000Z');
});

test('rejects empty query and fails closed on provider errors', async () => {
  await assert.rejects(() => searchLiveResearch({ query: ' ', apiKey: 'key' }), /query/);
  await assert.rejects(() => searchLiveResearch({
    query: 'market', apiKey: 'key',
    fetchImpl: async () => new Response('unavailable', { status: 503 }),
  }), /HTTP 503/);
});

test('ignores malformed source records and caps content length', async () => {
  const result = await searchLiveResearch({
    query: 'test', apiKey: 'key', maxResults: 1,
    fetchImpl: async () => new Response(JSON.stringify({ results: [
      { title: 'Source', url: 'https://example.com', content: 'x'.repeat(7000) },
      { title: 'Second', url: 'https://example.net', content: 'second' },
    ] }), { status: 200 }),
  });
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].content.length, 6000);
});

test('owner cancellation aborts an active Tavily request', async () => {
  const controller = new AbortController();
  let calls = 0;
  const pending = searchLiveResearch({
    query: 'Nigeria SME market', apiKey: 'key', signal: controller.signal,
    fetchImpl: async (_input, init) => {
      calls++;
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      });
    },
  });
  await new Promise(resolve => setImmediate(resolve));
  controller.abort(new Error('owner stop'));
  await assert.rejects(pending);
  assert.equal(calls, 1);
});

test('does not accept retrieved sources when owner stop occurs during response parsing', async () => {
  const controller = new AbortController();
  const pending = searchLiveResearch({
    query: 'Nigeria SME market',
    apiKey: 'key',
    signal: controller.signal,
    fetchImpl: async () => {
      const response = new Response('{}', { status: 200 });
      response.json = async () => {
        controller.abort(new Error('owner stop during body parsing'));
        return { results: [
          { title: 'Must not be accepted', url: 'https://example.com', content: 'stopped' },
        ] };
      };
      return response;
    },
  });
  await assert.rejects(pending, /owner stop during body parsing/);
});

test('multi-provider search merges independent adapters deterministically and deduplicates URLs', async () => {
  const result = await searchAcrossResearchProviders({
    query: 'Nigeria SME demand',
    providers: [
      { id: 'provider-alpha', search: async () => [
        { title: 'Alpha', url: 'https://alpha.example/story#one', publishedDate: '2026-11-20', content: 'Alpha evidence' },
        { title: 'Shared', url: 'https://shared.example/story', publishedDate: null, content: 'Shared evidence' },
      ] },
      { id: 'provider-beta', search: async () => [
        { title: 'Duplicate URL', url: 'https://shared.example/story', publishedDate: null, content: 'Duplicate evidence' },
        { title: 'Beta', url: 'https://beta.example/story', publishedDate: '2026-11-21', content: 'Beta evidence' },
      ] },
    ],
  });
  assert.deepEqual(result.providersAttempted, ['provider-alpha', 'provider-beta']);
  assert.deepEqual(result.providersSucceeded, ['provider-alpha', 'provider-beta']);
  assert.deepEqual(result.providerFailures, []);
  assert.deepEqual(result.sources.map(source => source.url), [
    'https://alpha.example/story', 'https://shared.example/story', 'https://beta.example/story',
  ]);
  assert.deepEqual(result.sources[1].retrievedByProviders, ['provider-alpha', 'provider-beta']);
  assert.deepEqual(result.sources[0].retrievedByProviders, ['provider-alpha']);
});

test('multi-provider search preserves partial results and reports unavailable adapters', async () => {
  const result = await searchAcrossResearchProviders({
    query: 'Nigeria SME demand',
    providers: [
      { id: 'available-provider', search: async () => [
        { title: 'Available', url: 'https://available.example/story', publishedDate: null, content: 'Available evidence' },
      ] },
      { id: 'offline-provider', search: async () => { throw new Error('upstream timeout'); } },
    ],
  });
  assert.deepEqual(result.providersSucceeded, ['available-provider']);
  assert.deepEqual(result.providerFailures, [{ providerId: 'offline-provider', reason: 'upstream timeout' }]);
  assert.equal(result.sources.length, 1);
});

test('multi-provider search fails closed when every adapter fails', async () => {
  await assert.rejects(() => searchAcrossResearchProviders({
    query: 'market',
    providers: [
      { id: 'provider-alpha', search: async () => { throw new Error('offline'); } },
      { id: 'provider-beta', search: async () => { throw new Error('offline'); } },
    ],
  }), /All configured research providers failed/);
});

test('multi-provider search rejects duplicate adapters and honors cancellation', async () => {
  const provider = { id: 'same-provider', search: async () => [] };
  await assert.rejects(() => searchAcrossResearchProviders({ query: 'market', providers: [provider, provider] }), /duplicate adapter/);
  const controller = new AbortController();
  controller.abort(new Error('owner emergency stop'));
  await assert.rejects(() => searchAcrossResearchProviders({
    query: 'market', providers: [provider], signal: controller.signal,
  }), /owner emergency stop/);
});

test('Tavily adapter conforms to the common provider interface', async () => {
  const adapter = createTavilyResearchProvider({
    apiKey: 'test-key',
    fetchImpl: async (_input, init) => {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.query, 'adapter query');
      assert.equal(body.max_results, 2);
      return new Response(JSON.stringify({ results: [
        { title: 'Tavily result', url: 'https://tavily.example/story', content: 'A retrieved extract.' },
      ] }), { status: 200 });
    },
  });
  assert.equal(adapter.id, 'tavily');
  const sources = await adapter.search({ query: 'adapter query', maxResults: 2 });
  assert.equal(sources.length, 1);
  assert.equal(sources[0].url, 'https://tavily.example/story');
});

test('multi-provider search rejects invalid limits and malformed adapter responses safely', async () => {
  const provider = { id: 'provider-alpha', search: async () => [] };
  await assert.rejects(() => searchAcrossResearchProviders({ query: 'market', providers: [provider], maxResults: Number.NaN }), /positive integer/);
  await assert.rejects(() => searchAcrossResearchProviders({
    query: 'market',
    providers: [{ id: 'malformed-provider', search: async () => null as unknown as readonly any[] }],
  }), /All configured research providers failed/);
});


test('Brave adapter calls its independent live search endpoint with server-side authentication', async () => {
  const adapter = createBraveResearchProvider({
    apiKey: 'brave-secret',
    fetchImpl: async (input, init) => {
      const url = new URL(String(input));
      assert.equal(url.origin, 'https://api.search.brave.com');
      assert.equal(url.pathname, '/res/v1/web/search');
      assert.equal(url.searchParams.get('q'), 'Nigeria startup demand');
      assert.equal(url.searchParams.get('country'), 'NG');
      assert.equal(url.searchParams.get('count'), '2');
      assert.equal(new Headers(init?.headers).get('X-Subscription-Token'), 'brave-secret');
      return new Response(JSON.stringify({ web: { results: [
        { title: 'Brave result', url: 'https://brave.example/report', description: 'Brave search extract with useful detail.', page_age: '2026-11-20' },
        { title: 'Unsafe URL', url: 'javascript:alert(1)', description: 'Unsafe' },
      ] } }), { status: 200 });
    },
  });
  const result = await adapter.search({ query: 'Nigeria startup demand', maxResults: 2 });
  assert.equal(result.length, 1);
  assert.equal(result[0].url, 'https://brave.example/report');
  assert.equal(result[0].content, 'Brave search extract with useful detail.');
});

test('Serper adapter calls Google SERP endpoint with scoped result count and authentication', async () => {
  const adapter = createSerperResearchProvider({
    apiKey: 'serper-secret',
    fetchImpl: async (input, init) => {
      assert.equal(String(input), 'https://google.serper.dev/search');
      assert.equal(new Headers(init?.headers).get('X-API-KEY'), 'serper-secret');
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(body, { q: 'Nigeria startup demand', gl: 'ng', hl: 'en', num: 3 });
      return new Response(JSON.stringify({ organic: [
        { title: 'Serper result', link: 'https://serper.example/report', snippet: 'Serper search extract with useful detail.', date: 'Nov 20, 2026' },
      ] }), { status: 200 });
    },
  });
  const result = await adapter.search({ query: 'Nigeria startup demand', maxResults: 3 });
  assert.equal(result.length, 1);
  assert.equal(result[0].url, 'https://serper.example/report');
  assert.equal(result[0].content, 'Serper search extract with useful detail.');
});

test('configured provider registry includes only adapters with supplied server secrets', () => {
  const none = createConfiguredResearchProviders({});
  assert.deepEqual(none, []);
  const configured = createConfiguredResearchProviders({
    tavilyApiKey: 'tavily', braveApiKey: 'brave', serperApiKey: 'serper',
  });
  assert.deepEqual(configured.map(provider => provider.id), ['tavily', 'brave', 'serper']);
  assert.deepEqual(createConfiguredResearchProviders({ braveApiKey: 'brave' }).map(provider => provider.id), ['brave']);
});

test('Brave and Serper adapters fail closed on upstream HTTP errors', async () => {
  const fetchImpl = async () => new Response('unavailable', { status: 503 });
  await assert.rejects(() => createBraveResearchProvider({ apiKey: 'key', fetchImpl }).search({ query: 'market', maxResults: 2 }), /unsuccessful HTTP/);
  await assert.rejects(() => createSerperResearchProvider({ apiKey: 'key', fetchImpl }).search({ query: 'market', maxResults: 2 }), /unsuccessful HTTP/);
});

test('multi-provider authorization hook runs immediately before each provider request', async () => {
  const events:string[]=[];
  const result=await searchAcrossResearchProviders({
    query:'authorized refresh',
    providers:[
      {id:'tavily',search:async()=>{events.push('request:tavily');return [{title:'A',url:'https://a.example',publishedDate:null,content:'A'}];}},
      {id:'brave',search:async()=>{events.push('request:brave');return [{title:'B',url:'https://b.example',publishedDate:null,content:'B'}];}},
    ],
    beforeProviderRequest:async id=>{events.push('authorize:'+id);},
  });
  assert.deepEqual(events,['authorize:tavily','request:tavily','authorize:brave','request:brave']);
  assert.equal(result.providersSucceeded.length,2);
});
test('provider authorization denial prevents that adapter request', async () => {
  let requested=false;
  await assert.rejects(()=>searchAcrossResearchProviders({
    query:'blocked refresh',
    providers:[{id:'tavily',search:async()=>{requested=true;return [];}}],
    beforeProviderRequest:async()=>{throw new Error('cost ceiling exceeded');},
  }),/All configured research providers failed/);
  assert.equal(requested,false);
});


test('connectivity probe checks configured providers without exposing source content or raw errors', async () => {
  const checkedAt = new Date('2026-11-29T21:00:00.000Z');
  const result = await checkResearchProviderConnectivity({
    checkedAt,
    providers: [
      { id: 'provider-alpha', search: async () => [{ title: 'Secret title', url: 'https://alpha.example', publishedDate: null, content: 'Private extract' }] },
      { id: 'provider-beta', search: async () => { throw new Error('secret upstream response'); } },
      { id: 'provider-gamma', search: async () => [] },
    ],
  });
  assert.equal(result.checkedAt, checkedAt.toISOString());
  assert.deepEqual(result.providers, [
    { providerId: 'provider-alpha', status: 'reachable', sourceCount: 1 },
    { providerId: 'provider-beta', status: 'failed', sourceCount: 0, failureCode: 'provider_request_failed' },
    { providerId: 'provider-gamma', status: 'reachable', sourceCount: 0 },
  ]);
  assert.equal(JSON.stringify(result).includes('Private extract'), false);
  assert.equal(JSON.stringify(result).includes('secret upstream response'), false);
});

test('connectivity probe rejects duplicate adapters and reports cancellation without invoking them', async () => {
  await assert.rejects(() => checkResearchProviderConnectivity({
    providers: [{ id: 'duplicate', search: async () => [] }, { id: 'duplicate', search: async () => [] }],
  }), /invalid or duplicated/);
  const controller = new AbortController();
  controller.abort();
  let called = false;
  const result = await checkResearchProviderConnectivity({
    signal: controller.signal,
    providers: [{ id: 'provider-alpha', search: async () => { called = true; return []; } }],
  });
  assert.equal(called, false);
  assert.equal(result.providers[0].status, 'cancelled');
});


test('connectivity probe bounds adapters that ignore abort and redacts timeout details', async () => {
  const result = await checkResearchProviderConnectivity({
    timeoutMs: 100,
    providers: [{ id: 'stalled-provider', search: async () => new Promise<readonly any[]>(() => {}) }],
  });
  assert.deepEqual(result.providers, [{
    providerId: 'stalled-provider', status: 'failed', sourceCount: 0, failureCode: 'provider_request_failed',
  }]);
});

test('connectivity probe returns promptly when an adapter ignores owner cancellation', async () => {
  const controller = new AbortController();
  const resultPromise = checkResearchProviderConnectivity({
    timeoutMs: 5_000,
    signal: controller.signal,
    providers: [{
      id: 'uncooperative-provider',
      search: async () => new Promise<readonly any[]>(() => {}),
    }],
  });
  setTimeout(() => controller.abort(new Error('owner stop')), 10);
  const result = await resultPromise;
  assert.equal(result.providers[0].status, 'cancelled');
  assert.equal(result.providers[0].sourceCount, 0);
});

test('connectivity probe rejects malformed source records and invalid check timestamps', async () => {
  const result = await checkResearchProviderConnectivity({
    providers: [{
      id: 'malformed-source-provider',
      search: async () => [{ title: 'Bad', url: 'javascript:alert(1)', publishedDate: null, content: 'Extract' }],
    }],
  });
  assert.deepEqual(result.providers[0], {
    providerId: 'malformed-source-provider', status: 'failed', sourceCount: 0,
    failureCode: 'provider_returned_invalid_source_list',
  });
  await assert.rejects(() => checkResearchProviderConnectivity({
    checkedAt: new Date(Number.NaN),
    providers: [{ id: 'valid-provider', search: async () => [] }],
  }), /valid date/);
});
