import test from 'node:test';
import assert from 'node:assert/strict';
import {
  admitControlledSourceDocument, isPublicResolvedAddress, type ControlledFetchReceipt,
} from './controlledSourceRetrievalPolicy.ts';

const now = '2026-12-06T12:00:00.000Z';
const receipt = (): ControlledFetchReceipt => ({
  requestedUrl: 'https://example.org/report',
  finalUrl: 'https://example.org/report',
  statusCode: 200,
  contentType: 'text/html; charset=utf-8',
  body: '<html><body>Primary source text</body></html>',
  redirectChain: [],
  resolvedAddressesByHop: [{ url: 'https://example.org/report', addresses: ['93.184.216.34'] }],
  fetchedAt: now,
});

test('admits bounded HTTPS source content with public DNS evidence and computes digest', () => {
  const admitted = admitControlledSourceDocument(receipt(), 'https://example.org/report', now);
  assert.equal(admitted.contentType, 'text/html');
  assert.equal(admitted.redirectCount, 0);
  assert.equal(admitted.resolvedAddresses[0], '93.184.216.34');
  assert.match(admitted.bodySha256, /^[a-f0-9]{64}$/);
});

test('rejects private, loopback, link-local, documentation and reserved addresses', () => {
  for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.1.1', '172.16.0.1',
    '192.168.1.1', '192.0.2.10', '198.18.0.1', '203.0.113.4', '224.0.0.1',
    '::1', 'fc00::1', 'fe80::1', '2001:db8::1', '::ffff:127.0.0.1']) {
    assert.equal(isPublicResolvedAddress(ip), false, ip);
  }
  assert.equal(isPublicResolvedAddress('8.8.8.8'), true);
  assert.equal(isPublicResolvedAddress('2606:4700:4700::1111'), true);
});

test('rejects a private DNS answer even when the requested hostname looks public', () => {
  const item = receipt();
  item.resolvedAddressesByHop[0].addresses = ['93.184.216.34', '127.0.0.1'];
  assert.throws(() => admitControlledSourceDocument(item, item.requestedUrl, now), /public DNS/);
});

test('requires every redirect hop to be separately DNS checked and rejects loops', () => {
  const item = receipt();
  item.finalUrl = 'https://cdn.example.org/page';
  item.redirectChain = ['https://cdn.example.org/page'];
  item.resolvedAddressesByHop = [
    { url: item.requestedUrl, addresses: ['93.184.216.34'] },
    { url: item.finalUrl, addresses: ['1.1.1.1'] },
  ];
  assert.throws(() => admitControlledSourceDocument(item, item.requestedUrl, now), /loop/);
  item.finalUrl = 'https://cdn.example.org/page2';
  item.redirectChain = ['https://cdn.example.org/redirect'];
  item.resolvedAddressesByHop[1].url = item.redirectChain[0];
  assert.throws(() => admitControlledSourceDocument(item, item.requestedUrl, now), /every controlled source redirect hop/);
});

test('rejects unsafe redirect URLs, excessive redirects and mismatched receipt URLs', () => {
  const item = receipt();
  item.redirectChain = ['http://127.0.0.1/private'];
  item.resolvedAddressesByHop = [{ url: item.requestedUrl, addresses: ['93.184.216.34'] }];
  assert.throws(() => admitControlledSourceDocument(item, item.requestedUrl, now), /redirect chain/);
  assert.throws(() => admitControlledSourceDocument(receipt(), 'https://other.example/', now), /does not match/);
  const many = receipt();
  many.redirectChain = ['https://a.example/', 'https://b.example/', 'https://c.example/', 'https://d.example/'];
  assert.throws(() => admitControlledSourceDocument(many, many.requestedUrl, now), /redirect limit/);
});

test('rejects bad status, content type, oversized body and stale fetch receipts', () => {
  const status = receipt(); status.statusCode = 206;
  assert.throws(() => admitControlledSourceDocument(status, status.requestedUrl, now), /HTTP 200/);
  const type = receipt(); type.contentType = 'application/pdf';
  assert.throws(() => admitControlledSourceDocument(type, type.requestedUrl, now), /content type/);
  const size = receipt(); size.body = 'x'.repeat(256_001);
  assert.throws(() => admitControlledSourceDocument(size, size.requestedUrl, now), /size limit/);
  const stale = receipt(); stale.fetchedAt = '2026-12-04T00:00:00.000Z';
  assert.throws(() => admitControlledSourceDocument(stale, stale.requestedUrl, now), /stale/);
});
