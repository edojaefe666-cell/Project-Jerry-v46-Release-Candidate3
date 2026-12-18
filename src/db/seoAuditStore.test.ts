import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSeoHistoryLimit } from './seoAuditStore.ts';

test('SEO history limit defaults safely and accepts bounded values', () => {
  assert.equal(normalizeSeoHistoryLimit(undefined), 20);
  assert.equal(normalizeSeoHistoryLimit('1'), 1);
  assert.equal(normalizeSeoHistoryLimit('50'), 50);
});

test('SEO history limit rejects malformed and out-of-range values', () => {
  for (const value of ['', '0', '51', '-1', '1.5', 'abc', '9999', 10, null]) {
    assert.equal(normalizeSeoHistoryLimit(value), null);
  }
});
