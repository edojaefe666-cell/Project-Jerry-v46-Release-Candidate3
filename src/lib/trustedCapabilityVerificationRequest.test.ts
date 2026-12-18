import test from 'node:test';
import assert from 'node:assert/strict';
import { hasTrustedVerifierBearerToken, isTrustedVerificationUuid } from './trustedCapabilityVerificationRequest.ts';

const token = 'test-trusted-verifier-token-with-more-than-32-bytes';
const validUuid = '11111111-1111-4111-8111-111111111111';

test('trusted verifier accepts only the exact configured bearer token', () => {
  assert.equal(hasTrustedVerifierBearerToken('Bearer ' + token, token), true);
  assert.equal(hasTrustedVerifierBearerToken('bearer ' + token, token), false);
  assert.equal(hasTrustedVerifierBearerToken('Basic ' + token, token), false);
  assert.equal(hasTrustedVerifierBearerToken(undefined, token), false);
  assert.equal(hasTrustedVerifierBearerToken('Bearer ', token), false);
  assert.equal(hasTrustedVerifierBearerToken('Bearer wrong', token), false);
});

test('trusted verifier rejects weak server configuration and malformed token lengths safely', () => {
  assert.equal(hasTrustedVerifierBearerToken('Bearer short', 'short'), false);
  assert.equal(hasTrustedVerifierBearerToken('Bearer ' + 'x'.repeat(31), 'x'.repeat(32)), false);
  assert.equal(hasTrustedVerifierBearerToken('Bearer ' + 'x'.repeat(4096), token), false);
});

test('tenant and agent identifiers must be valid UUIDs', () => {
  assert.equal(isTrustedVerificationUuid(validUuid), true);
  assert.equal(isTrustedVerificationUuid(validUuid.toUpperCase()), true);
  for (const value of [undefined, null, '', 7, 'not-a-uuid', '11111111-1111-0111-8111-111111111111',
    '11111111-1111-4111-7111-111111111111', '11111111-1111-4111-c111-111111111111',
    validUuid + 'x']) {
    assert.equal(isTrustedVerificationUuid(value), false, String(value));
  }
});
