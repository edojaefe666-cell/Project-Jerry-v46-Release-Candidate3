import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchPrimarySource, isPublicResolvedAddress, pinnedHttpsSourceTransport, type PinnedSourceTransport } from './primarySourceFetch.ts';

const dns = async () => [{ address: '93.184.216.34', family: 4 }];
const response = (status: number, body = '<html>Page</html>', location: string | null = null) => ({
  status,
  headers: { get: (name: string) => name === 'content-type' ? 'text/html; charset=utf-8' : name === 'location' ? location : null },
  body,
});
test('rejects non-HTTPS, credentials, nonstandard ports and IP-literal hosts', async () => {
  for (const url of ['http://example.org','https://user:pass@example.org','https://example.org:8443','https://127.0.0.1']) {
    await assert.rejects(() => fetchPrimarySource({ url, transport: async () => response(200), resolve: dns }), /Primary source/);
  }
});
test('rejects private and special-use DNS answers, including mixed answer sets', async () => {
  for (const ip of ['127.0.0.1','10.0.0.1','169.254.1.1','192.168.1.1','100.64.0.1','198.51.100.1','2001:db8::1','2001:10::1','2001:20::1','3fff::1','::1']) {
    assert.equal(isPublicResolvedAddress(ip), false, ip);
  }
  await assert.rejects(() => fetchPrimarySource({
    url: 'https://example.org', transport: async () => response(200),
    resolve: async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.1', family: 4 }],
  }), /unsafe or non-public/);
});
test('revalidates redirects and rejects redirect to unsafe host', async () => {
  let calls = 0;
  await assert.rejects(() => fetchPrimarySource({
    url: 'https://example.org',
    resolve: async host => host === 'example.org' ? dns() : [{ address: '127.0.0.1', family: 4 }],
    transport: async () => { calls++; return response(302, '', 'https://internal.example/secret'); },
  }), /unsafe or non-public/);
  assert.equal(calls, 1);
});
test('enforces redirect count, content type, and response byte limit', async () => {
  await assert.rejects(() => fetchPrimarySource({
    url: 'https://example.org', resolve: dns, maxRedirects: 0,
    transport: async () => response(302, '', '/next'),
  }), /redirect limit/);
  await assert.rejects(() => fetchPrimarySource({
    url: 'https://example.org', resolve: dns,
    transport: async () => ({ status: 200, headers: { get: () => 'application/pdf' }, body: 'x' }),
  }), /content type/);
  await assert.rejects(() => fetchPrimarySource({
    url: 'https://example.org', resolve: dns, maxBytes: 1024,
    transport: async () => response(200, 'é'.repeat(600)),
  }), /size limit/);
});
test('applies the overall deadline while DNS resolution is still pending', async () => {
  await assert.rejects(() => fetchPrimarySource({
    url: 'https://example.org',
    timeoutMs: 1000,
    transport: async () => response(200),
    resolve: () => new Promise(() => undefined),
  }), /timed out/);
});

test('requires pinned transport and rejects unsafe transport input', async () => {
  await assert.rejects(() => fetchPrimarySource({ url: 'https://example.org' }), /Pinned primary-source transport/);
  await assert.rejects(() => pinnedHttpsSourceTransport({
    url: 'https://example.org', hostname: 'example.org',
    addresses: [{ address: '127.0.0.1', family: 4 }], timeoutMs: 1000, maxBytes: 1024,
  }), /unsafe DNS address/);
});
