import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isGscSeoPublicAddress,
  resolveGscSeoPublicTarget
} from './gscSeoDnsPolicy.ts';

test('allows ordinary public IPv4 and global IPv6 addresses', () => {
  assert.equal(isGscSeoPublicAddress('8.8.8.8'), true);
  assert.equal(isGscSeoPublicAddress('1.1.1.1'), true);
  assert.equal(isGscSeoPublicAddress('2606:4700:4700::1111'), true);
});

test('rejects private, loopback, link-local, shared, documentation and reserved IPv4', () => {
  for (const address of [
    '0.1.2.3', '10.0.0.1', '100.64.0.1', '127.0.0.1', '169.254.1.1',
    '172.16.0.1', '192.168.1.1', '192.0.2.1', '198.18.0.1',
    '198.51.100.1', '203.0.113.1', '224.0.0.1', '240.0.0.1'
  ]) assert.equal(isGscSeoPublicAddress(address), false, address);
});

test('rejects non-global and special-use IPv6 ranges', () => {
  for (const address of [
    '::', '::1', 'fc00::1', 'fd00::1', 'fe80::1', 'ff02::1',
    '2001:db8::1', '2002::1', '2001:2::1', '2001:10::1',
    '2001::1', '::ffff:8.8.8.8'
  ]) assert.equal(isGscSeoPublicAddress(address), false, address);
});

test('resolves all DNS answers and returns only an all-public set', async () => {
  const result = await resolveGscSeoPublicTarget('https://example.com/path', {
    resolveAll: async hostname => {
      assert.equal(hostname, 'example.com');
      return ['8.8.8.8', '2606:4700:4700::1111'];
    }
  });
  assert.deepEqual(result.addresses, ['8.8.8.8', '2606:4700:4700::1111']);
  assert.equal(result.url.href, 'https://example.com/path');
});

test('fails closed if any DNS answer is private or malformed', async () => {
  for (const answers of [
    ['8.8.8.8', '10.0.0.2'],
    ['not-an-ip'],
    ['8.8.8.8', '8.8.8.8'],
    []
  ]) {
    await assert.rejects(() => resolveGscSeoPublicTarget('https://example.com', {
      resolveAll: async () => answers
    }));
  }
});

test('rejects excessive DNS answer sets and invalid configured bounds', async () => {
  await assert.rejects(() => resolveGscSeoPublicTarget('https://example.com', {
    resolveAll: async () => Array.from({ length: 3 }, (_, i) => `8.8.8.${i + 1}`)
  }, 2), /complete address set/);
  await assert.rejects(() => resolveGscSeoPublicTarget('https://example.com', {
    resolveAll: async () => ['8.8.8.8']
  }, 0), /between 1 and 32/);
});

test('rejects unsafe target before invoking DNS', async () => {
  let called = false;
  await assert.rejects(() => resolveGscSeoPublicTarget('https://localhost/admin', {
    resolveAll: async () => { called = true; return ['8.8.8.8']; }
  }));
  assert.equal(called, false);
});
