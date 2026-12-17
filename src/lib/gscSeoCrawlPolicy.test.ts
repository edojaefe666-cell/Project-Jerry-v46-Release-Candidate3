import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveGscSeoRedirect } from './gscSeoCrawlPolicy.ts';

test('resolves relative redirects on the same HTTPS origin', () => {
  const next = resolveGscSeoRedirect('https://example.com/a/page', '../next?ref=1', 0);
  assert.equal(next.href, 'https://example.com/next?ref=1');
});

test('resolves absolute same-host redirects and strips fragments', () => {
  const next = resolveGscSeoRedirect('https://example.com/a', 'https://example.com/b#top', 0);
  assert.equal(next.href, 'https://example.com/b');
});

test('rejects redirects to another host, even when HTTPS', () => {
  assert.throws(
    () => resolveGscSeoRedirect('https://example.com/a', 'https://other.example/b', 0),
    /Cross-host/
  );
});

test('rejects HTTPS downgrade, local hosts, credentials and nonstandard ports', () => {
  for (const location of [
    'http://example.com/insecure',
    'https://localhost/admin',
    'https://user:pass@example.com/private',
    'https://example.com:8443/other'
  ]) {
    assert.throws(() => resolveGscSeoRedirect('https://example.com/a', location, 0));
  }
});

test('rejects malformed and oversized redirect locations', () => {
  assert.throws(() => resolveGscSeoRedirect('https://example.com/a', '', 0));
  assert.throws(() => resolveGscSeoRedirect('https://example.com/a', 'x'.repeat(2049), 0));
});

test('enforces a bounded redirect count', () => {
  assert.throws(
    () => resolveGscSeoRedirect('https://example.com/a', '/b', 3),
    /limit exceeded/
  );
  assert.throws(
    () => resolveGscSeoRedirect('https://example.com/a', '/b', 0, { maxRedirects: 6 }),
    /between 0 and 5/
  );
});

test('rejects invalid redirect counters', () => {
  assert.throws(() => resolveGscSeoRedirect('https://example.com/a', '/b', -1));
  assert.throws(() => resolveGscSeoRedirect('https://example.com/a', '/b', 0.5));
});
