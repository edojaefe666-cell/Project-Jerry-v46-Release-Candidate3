import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSeoPublishingScopes,
  validateSeoPublishingSiteIdentifier,
  validateSeoPublishingVaultReference,
} from './seoPublishingConnectionPolicy.ts';

test('normalizes bounded site identifiers and granted scopes', () => {
  assert.equal(validateSeoPublishingSiteIdentifier('  example-shop  '), 'example-shop');
  assert.deepEqual(normalizeSeoPublishingScopes(['read:articles', 'read:site', 'read:articles']), ['read:articles', 'read:site']);
});

test('rejects malformed site identifiers and scope lists', () => {
  for (const value of ['', '  ', 'x'.repeat(513), 'bad\u0000site', 42, null]) {
    assert.throws(() => validateSeoPublishingSiteIdentifier(value));
  }
  for (const value of [null, 'read:site', ['x'.repeat(129)], ['read:site', 4], new Array(101).fill('read:site')]) {
    assert.throws(() => normalizeSeoPublishingScopes(value));
  }
});

test('accepts opaque vault references but rejects raw credentials and unsafe values', () => {
  assert.equal(validateSeoPublishingVaultReference('vault:jerry/seo/shopify/site-1'), 'vault:jerry/seo/shopify/site-1');
  for (const value of ['shpat_raw_token_value', 'Bearer secret', '', 'vault:short', null, 'vault:../secret', 'vault:%2e%2e/secret', 'vault:a//b', 'vault:/absolute/path', 'vault:a/%2Fsecret']) {
    assert.throws(() => validateSeoPublishingVaultReference(value));
  }
});
