import assert from 'node:assert/strict';
import test from 'node:test';
import { crawlGscSeoPage, type GscSeoPinnedHttpsRequest, type GscSeoPinnedHttpsTransport } from './gscSeoCrawler.ts';

function response(statusCode: number, body = '<html>ok</html>', headers: Record<string, string> = { 'content-type': 'text/html; charset=utf-8' }) {
  return { statusCode, headers, body: new TextEncoder().encode(body) };
}

function transportFor(handler: (request: GscSeoPinnedHttpsRequest) => ReturnType<typeof response>): GscSeoPinnedHttpsTransport {
  return { request: async request => handler(request) };
}

test('uses a validated literal address while preserving hostname, SNI and Host', async () => {
  let observed: GscSeoPinnedHttpsRequest | undefined;
  const result = await crawlGscSeoPage('https://example.com/products?q=1', {
    resolveAll: async () => ['8.8.8.8']
  }, {
    request: async request => { observed = request; return response(200); }
  });
  assert.equal(observed?.address, '8.8.8.8');
  assert.equal(observed?.hostname, 'example.com');
  assert.equal(observed?.servername, 'example.com');
  assert.equal(observed?.hostHeader, 'example.com');
  assert.equal(observed?.path, '/products?q=1');
  assert.equal(observed?.method, 'GET');
  assert.equal(observed?.headers['Accept-Encoding'], 'identity');
  assert.equal(result.executionAuthorized, false);
  assert.equal(result.html, '<html>ok</html>');
});

test('fails before transport when any DNS answer is non-public', async () => {
  let requested = false;
  await assert.rejects(() => crawlGscSeoPage('https://example.com', {
    resolveAll: async () => ['8.8.8.8', '127.0.0.1']
  }, transportFor(() => { requested = true; return response(200); })));
  assert.equal(requested, false);
});

test('re-resolves DNS for each same-host redirect and follows only bounded redirects', async () => {
  let dnsCalls = 0;
  let requests = 0;
  const result = await crawlGscSeoPage('https://example.com/start', {
    resolveAll: async () => { dnsCalls += 1; return [dnsCalls === 1 ? '8.8.8.8' : '1.1.1.1']; }
  }, {
    request: async () => {
      requests += 1;
      return requests === 1
        ? response(302, '', { location: '/final' })
        : response(200);
    }
  });
  assert.equal(dnsCalls, 2);
  assert.equal(requests, 2);
  assert.equal(result.url, 'https://example.com/final');
  assert.equal(result.redirectsFollowed, 1);
});

test('rejects cross-host redirects before making a second request', async () => {
  let requests = 0;
  await assert.rejects(() => crawlGscSeoPage('https://example.com', {
    resolveAll: async () => ['8.8.8.8']
  }, {
    request: async () => {
      requests += 1;
      return response(302, '', { location: 'https://attacker.example/path' });
    }
  }), /Cross-host/);
  assert.equal(requests, 1);
});

test('rejects non-HTML, non-200, excessive bodies and malformed UTF-8', async () => {
  const resolver = { resolveAll: async () => ['8.8.8.8'] };
  await assert.rejects(() => crawlGscSeoPage('https://example.com', resolver,
    transportFor(() => response(200, 'ok', { 'content-type': 'application/json' }))), /HTML/);
  await assert.rejects(() => crawlGscSeoPage('https://example.com', resolver,
    transportFor(() => response(503))), /HTTP 200/);
  await assert.rejects(() => crawlGscSeoPage('https://example.com', resolver, {
    request: async () => ({ statusCode: 200, headers: { 'content-type': 'text/html' }, body: new Uint8Array(20) })
  }, { maxBytes: 10 }), /byte limit/);
  await assert.rejects(() => crawlGscSeoPage('https://example.com', resolver, {
    request: async () => ({ statusCode: 200, headers: { 'content-type': 'text/html' }, body: new Uint8Array([0xff]) })
  }));
});

test('validates bounds and refuses redirects beyond the configured maximum', async () => {
  const resolver = { resolveAll: async () => ['8.8.8.8'] };
  await assert.rejects(() => crawlGscSeoPage('https://example.com', resolver, transportFor(() => response(200)), { maxBytes: 2_000_000 }));
  await assert.rejects(() => crawlGscSeoPage('https://example.com', resolver, transportFor(() => response(302, '', { location: '/again' })), { maxRedirects: 0 }), /redirect limit/);
});


test('rejects malformed, unsafe and mismatched Content-Length from injected transports', async () => {
  const resolver = { resolveAll: async () => ['8.8.8.8'] };
  for (const value of ['', '-1', '1.5', '1e3', '9007199254740992']) {
    await assert.rejects(() => crawlGscSeoPage('https://example.com', resolver, {
      request: async () => response(200, 'ok', {
        'content-type': 'text/html',
        'content-length': value
      })
    }), /Content-Length/);
  }
  await assert.rejects(() => crawlGscSeoPage('https://example.com', resolver, {
    request: async () => response(200, 'body', {
      'content-type': 'text/html',
      'content-length': '2'
    })
  }), /does not match/);
  const valid = await crawlGscSeoPage('https://example.com', resolver, {
    request: async () => response(200, 'ok', {
      'content-type': 'text/html',
      'content-length': '2'
    })
  });
  assert.equal(valid.bytesReceived, 2);
});


test('aborts after an in-flight response when the emergency-stop signal activates', async () => {
  const controller = new AbortController();
  const resolver = { resolveAll: async () => ['8.8.8.8'] };
  await assert.rejects(() => crawlGscSeoPage('https://example.com', resolver, {
    request: async () => {
      controller.abort();
      return response(200, 'ok', {
        'content-type': 'text/html',
        'content-length': '2'
      });
    }
  }, { signal: controller.signal }), /aborted by owner emergency stop/);
});
