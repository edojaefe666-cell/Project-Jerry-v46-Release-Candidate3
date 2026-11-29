import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProviderResultMetadata } from './taskExecutionProvider.ts';

test('provider result metadata accepts bounded JSON-safe public fields', () => {
  assert.deepEqual(validateProviderResultMetadata({
    receiptType: 'transfer',
    settled: true,
    amountMinor: 1250,
    tags: ['confirmed', 'external'],
    details: { providerCode: 'OK' },
  }), {
    receiptType: 'transfer',
    settled: true,
    amountMinor: 1250,
    tags: ['confirmed', 'external'],
    details: { providerCode: 'OK' },
  });
});

test('provider result metadata rejects credential-like keys at every depth', () => {
  for (const value of [
    { accessToken: 'secret-value' },
    { details: { api_key: 'secret-value' } },
    { payment: { privateKey: 'secret-value' } },
    { auth: { authorization: 'Bearer secret-value' } },
  ]) {
    assert.throws(() => validateProviderResultMetadata(value), /sensitive field/);
  }
});

test('provider result metadata rejects non-object and non-JSON values', () => {
  assert.throws(() => validateProviderResultMetadata('receipt'), /plain JSON object/);
  assert.throws(() => validateProviderResultMetadata(['receipt']), /plain JSON object/);
  assert.throws(() => validateProviderResultMetadata({ amount: Number.NaN }), /non-finite/);
  assert.throws(() => validateProviderResultMetadata({ optional: undefined }), /JSON-safe/);
  assert.throws(() => validateProviderResultMetadata({ date: new Date() }), /JSON-safe/);
});

test('provider result metadata enforces nesting, array, string, and byte limits', () => {
  assert.throws(() => validateProviderResultMetadata({
    a: { b: { c: { d: { e: { f: { g: 'too deep' } } } } } },
  }), /nesting depth/);
  assert.throws(() => validateProviderResultMetadata({ items: Array(101).fill('x') }), /oversized array/);
  assert.throws(() => validateProviderResultMetadata({ note: 'x'.repeat(2_001) }), /oversized string/);
  assert.throws(() => validateProviderResultMetadata({ note: 'x'.repeat(16_000) }), /size limit/);
});

test('undefined provider metadata remains omitted', () => {
  assert.equal(validateProviderResultMetadata(undefined), undefined);
});
