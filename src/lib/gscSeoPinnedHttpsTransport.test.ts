import assert from 'node:assert/strict';
import test from 'node:test';
import { createGscSeoPinnedHttpsTransport, createGscSeoPinnedLookup, validateGscSeoContentLength } from './gscSeoPinnedHttpsTransport.ts';
import type { GscSeoPinnedHttpsRequest } from './gscSeoCrawler.ts';

test('pinned lookup returns only the prevalidated literal address for all-address lookups', () => {
  const lookup = createGscSeoPinnedLookup('8.8.8.8') as unknown as (
    hostname: string,
    options: { all: true },
    callback: (error: Error | null, addresses: { address: string; family: number }[]) => void
  ) => void;
  let result: { address: string; family: number }[] = [];
  lookup('attacker-controlled.example', { all: true }, (error, addresses) => {
    assert.equal(error, null);
    result = addresses;
  });
  assert.deepEqual(result, [{ address: '8.8.8.8', family: 4 }]);
});

test('pinned lookup returns only the prevalidated literal address for ordinary lookups', () => {
  const lookup = createGscSeoPinnedLookup('2606:4700:4700::1111') as unknown as (
    hostname: string,
    options: number,
    callback: (error: Error | null, address: string, family: number) => void
  ) => void;
  let result: { address?: string; family?: number } = {};
  lookup('attacker-controlled.example', 6, (error, address, family) => {
    assert.equal(error, null);
    result = { address, family };
  });
  assert.deepEqual(result, { address: '2606:4700:4700::1111', family: 6 });
});

test('pinned lookup refuses private, malformed and non-IP addresses', () => {
  for (const address of ['127.0.0.1', '10.0.0.1', 'not-an-ip', '::1']) {
    assert.throws(() => createGscSeoPinnedLookup(address));
  }
});

test('transport rejects forged or unsafe request options before opening a socket', async () => {
  const request: GscSeoPinnedHttpsRequest = {
    hostname: 'example.com',
    address: '127.0.0.1',
    port: 443,
    servername: 'example.com',
    hostHeader: 'example.com',
    path: '/',
    method: 'GET',
    headers: { Accept: 'text/html', 'Accept-Encoding': 'identity' },
    timeoutMs: 10_000,
    maxBytes: 1024
  };
  await assert.rejects(() => createGscSeoPinnedHttpsTransport().request(request), /security checks/);
});


test('Content-Length validation accepts bounded decimal byte counts', () => {
  assert.doesNotThrow(() => validateGscSeoContentLength(undefined, 1024));
  assert.doesNotThrow(() => validateGscSeoContentLength('0', 1024));
  assert.doesNotThrow(() => validateGscSeoContentLength('1024', 1024));
});

test('Content-Length validation rejects malformed, unsafe and oversized values', () => {
  for (const value of ['', '-1', '1.5', '1e3', ' 12', '12 ', 'abc', '9007199254740992', '1025']) {
    assert.throws(() => validateGscSeoContentLength(value, 1024));
  }
});
