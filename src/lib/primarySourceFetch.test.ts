import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchPrimarySource, isPublicResolvedAddress, pinnedHttpsSourceTransport, type PinnedSourceTransport } from './primarySourceFetch.ts';

const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];
const response = (status: number, body = '<html>Evidence document</html>', location: string | null = null) => ({
  status, body, headers: { get: (name: string) => name === 'content-type' ? 'text/html; charset=utf-8' : name === 'location' ? location : null },
});

test('public address filter rejects private, loopback, link-local and special-use ranges', () => {
  for (const address of ['10.0.0.1','127.0.0.1','169.254.169.254','172.16.0.1','192.168.1.1','100.64.0.1','198.18.0.1','224.0.0.1','::1','::ffff:127.0.0.1','fe80::1','fc00::1','2001:db8::1','2001:20::1','2002::1','3fff::1']) {
    assert.equal(isPublicResolvedAddress(address), false, address);
  }
  assert.equal(isPublicResolvedAddress('93.184.216.34'), true);
  assert.equal(isPublicResolvedAddress('2606:4700:4700::1111'), true);
  assert.equal(isPublicResolvedAddress('2001:4860:4860::8888'), true);
});

test('refuses unsafe URL schemes, credentials, nonstandard ports and IP literals', async () => {
  for (const url of ['http://example.org','https://user:pass@example.org','https://example.org:8443','https://127.0.0.1','https://[::1]','file:///etc/passwd']) {
    await assert.rejects(() => fetchPrimarySource({ url, transport: async () => response(200), resolve: publicDns }));
  }
});

test('refuses DNS answers containing any private address', async () => {
  await assert.rejects(() => fetchPrimarySource({
    url: 'https://example.org', transport: async () => response(200),
    resolve: async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.8', family: 4 }],
  }), /unsafe or non-public/);
});

test('refuses ordinary fetch when pinned transport is not configured', async () => {
  await assert.rejects(() => fetchPrimarySource({ url: 'https://example.org' }), /Pinned primary-source transport/);
});

test('passes vetted addresses and byte/time limits to the pinned transport', async () => {
  let observed: Parameters<PinnedSourceTransport>[0] | undefined;
  const result = await fetchPrimarySource({
    url: 'https://example.org/report', resolve: publicDns, maxBytes: 4096,
    transport: async (request) => { observed = request; return response(200); },
  });
  assert.equal(result.status, 200);
  assert.equal(result.finalUrl, 'https://example.org/report');
  assert.deepEqual(result.redirectChain, ['https://example.org/report']);
  assert.equal(observed?.addresses[0].address, '93.184.216.34');
  assert.equal(observed?.maxBytes, 4096);
  assert.equal(observed?.hostname, 'example.org');
});

test('revalidates redirect target DNS and blocks redirect to private address', async () => {
  let calls = 0;
  const resolve = async (host: string) => host === 'example.org'
    ? [{ address: '93.184.216.34', family: 4 }]
    : [{ address: '127.0.0.1', family: 4 }];
  await assert.rejects(() => fetchPrimarySource({
    url: 'https://example.org/start', resolve,
    transport: async () => { calls++; return response(302, '', 'https://internal.example/admin'); },
  }), /unsafe or non-public/);
  assert.equal(calls, 1);
});


test('records every validated URL in a redirect chain in request order', async () => {
  let calls = 0;
  const result = await fetchPrimarySource({
    url: 'https://example.org/start', resolve: publicDns,
    transport: async () => {
      calls++;
      return calls === 1
        ? response(302, '', '/middle')
        : calls === 2
          ? response(301, '', 'https://example.org/final')
          : response(200);
    },
  });
  assert.equal(result.redirects, 2);
  assert.deepEqual(result.redirectChain, [
    'https://example.org/start',
    'https://example.org/middle',
    'https://example.org/final',
  ]);
  assert.equal(result.finalUrl, result.redirectChain.at(-1));
});

test('enforces redirect count and content type', async () => {
  await assert.rejects(() => fetchPrimarySource({
    url: 'https://example.org', resolve: publicDns, maxRedirects: 0,
    transport: async () => response(302, '', '/again'),
  }), /redirect limit/);
  await assert.rejects(() => fetchPrimarySource({
    url: 'https://example.org', resolve: publicDns,
    transport: async () => ({ ...response(200), headers: { get: () => 'application/pdf' } }),
  }), /content type/);
});

test('enforces returned body byte limit', async () => {
  await assert.rejects(() => fetchPrimarySource({
    url: 'https://example.org', resolve: publicDns, maxBytes: 1024,
    transport: async () => response(200, 'é'.repeat(600)),
  }), /size limit/);
});

test('pinned HTTPS transport rejects unsafe addresses and hostname mismatch before connecting', async () => {
  await assert.rejects(() => pinnedHttpsSourceTransport({
    url: 'https://example.org', hostname: 'example.org',
    addresses: [{ address: '127.0.0.1', family: 4 }],
    timeoutMs: 1000, maxBytes: 1024,
  }), /unsafe DNS address/);
  await assert.rejects(() => pinnedHttpsSourceTransport({
    url: 'https://other.example', hostname: 'example.org',
    addresses: [{ address: '93.184.216.34', family: 4 }],
    timeoutMs: 1000, maxBytes: 1024,
  }), /do not match/);
});
