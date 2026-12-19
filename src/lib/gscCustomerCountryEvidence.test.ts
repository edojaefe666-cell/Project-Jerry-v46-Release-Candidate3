import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  signGscCountryEvidence,
  gscCountryEvidenceSigningPayload,
  normalizeGscCustomerEmail,
  validateGscCountryEvidence,
  type GscCountryEvidenceEnvelope,
} from './gscCustomerCountryEvidence.ts';

const now = Date.parse('2026-12-19T12:00:00.000Z');
const secret = 'test-only-provider-secret-with-at-least-32-characters';
const envelope: GscCountryEvidenceEnvelope = {
  source: 'verified_provider_profile',
  customerEmail: ' Buyer@Example.com ',
  countryCode: 'NG',
  evidenceReference: 'provider-profile:customer-123',
  verifiedAt: new Date(now - 60_000).toISOString(),
  issuedAt: new Date(now - 10_000).toISOString(),
};
const validate = (patch: Partial<GscCountryEvidenceEnvelope> = {}, signaturePatch?: string) => {
  const value = { ...envelope, ...patch };
  return validateGscCountryEvidence({
    envelope: value,
    signature: signaturePatch ?? signGscCountryEvidence(value, secret),
    secret,
    now,
  });
};

test('accepts an authentic provider-profile assertion and hashes normalized customer identity', () => {
  const result = validate();
  assert.equal(result.source, 'verified_provider_profile');
  assert.equal(result.countryCode, 'NG');
  assert.equal(result.customerEmailSha256, createHash('sha256').update('buyer@example.com').digest('hex'));
  assert.equal(result.evidenceReference, envelope.evidenceReference);
});

test('accepts a separately signed billing-profile source', () => {
  const value = { ...envelope, source: 'verified_billing_profile' as const };
  const result = validateGscCountryEvidence({
    envelope: value, signature: signGscCountryEvidence(value, secret), secret, now,
  });
  assert.equal(result.source, 'verified_billing_profile');
});

test('rejects missing, forged and wrong-source signatures', () => {
  assert.throws(() => validate({}, ''));
  assert.throws(() => validate({}, '0'.repeat(64)));
  const changed = { ...envelope, source: 'verified_billing_profile' as const };
  assert.throws(() => validateGscCountryEvidence({
    envelope: changed,
    signature: signGscCountryEvidence(envelope, secret),
    secret,
    now,
  }));
});

test('rejects delivery outside replay window and evidence that is stale or future-dated', () => {
  assert.throws(() => validate({ issuedAt: new Date(now - 6 * 60_000).toISOString() }));
  assert.throws(() => validate({ issuedAt: new Date(now + 6 * 60_000).toISOString() }));
  assert.throws(() => validate({ verifiedAt: new Date(now - 31 * 86400_000).toISOString() }));
  assert.throws(() => validate({ verifiedAt: new Date(now + 1).toISOString() }));
});

test('rejects malformed country, email and unstable evidence reference', () => {
  assert.throws(() => validate({ countryCode: 'NGA' }));
  assert.throws(() => validate({ countryCode: 'ng' }));
  assert.throws(() => validate({ customerEmail: 'not-an-email' }));
  assert.throws(() => validate({ evidenceReference: 'short' }));
});

test('country changes are signed as distinct assertions and preserve customer identity binding', () => {
  const first = validate();
  const changed = validate({ countryCode: 'US', evidenceReference: 'provider-profile:customer-124' });
  assert.equal(first.customerEmailSha256, changed.customerEmailSha256);
  assert.notEqual(first.countryCode, changed.countryCode);
  assert.notEqual(first.evidenceReference, changed.evidenceReference);
});

test('requires a configured source secret of at least 32 characters', () => {
  assert.throws(() => validateGscCountryEvidence({
    envelope, signature: '0'.repeat(64), secret: 'too-short', now,
  }));
});

test('uses the documented newline-delimited HMAC contract and accepts ordinary email domains', () => {
  assert.equal(normalizeGscCustomerEmail(' Buyer@Example.com '), 'buyer@example.com');
  assert.equal(gscCountryEvidenceSigningPayload(envelope), [
    envelope.issuedAt, 'verified_provider_profile', 'buyer@example.com', 'NG',
    'provider-profile:customer-123', envelope.verifiedAt,
  ].join('\\n'));
});
