import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDomainVerificationChallenge, normalizePublicDomain,
  verifyDomainTxtProof, DOMAIN_VERIFICATION_GUARDRAILS
} from './digitalDominanceDomainVerification.ts';

test('normalizes internationalized hostnames and removes a final DNS dot', () => {
  assert.equal(normalizePublicDomain('EXAMPLE.COM.'), 'example.com');
  assert.equal(normalizePublicDomain('bücher.example'), 'xn--bcher-kva.example');
});

test('rejects URLs, IPs, local names, wildcards and malformed domains', () => {
  for (const value of ['https://example.com', 'example.com/path', 'example.com:443',
    '*.example.com', '127.0.0.1', 'localhost', 'service.local', 'bad..example.com']) {
    assert.throws(() => normalizePublicDomain(value));
  }
});

test('issues owner-bound DNS TXT instructions and stores only a token hash', () => {
  const result = createDomainVerificationChallenge({
    ownerUid: 'firebase-owner-uid', domain: 'www.example.com', now: 1_800_000_000_000
  });
  assert.equal(result.challenge.ownerUid, 'firebase-owner-uid');
  assert.equal(result.instructions.recordType, 'TXT');
  assert.equal(result.instructions.recordName, '_jerry-verification.www.example.com');
  assert.match(result.instructions.recordValue, /^jerry-domain-verification=[A-Za-z0-9_-]{43}$/);
  assert.equal(result.challenge.tokenSha256.length, 64);
  assert.equal('recordValue' in result.challenge, false);
});

test('accepts only an exact TXT proof within the challenge lifetime', () => {
  const now = 1_800_000_000_000;
  const result = createDomainVerificationChallenge({ ownerUid: 'owner-1', domain: 'example.com', now });
  assert.equal(verifyDomainTxtProof(result.challenge, [result.instructions.recordValue], now + 10_000), true);
  assert.equal(verifyDomainTxtProof(result.challenge, ['jerry-domain-verification=wrong'], now + 10_000), false);
  assert.equal(verifyDomainTxtProof(result.challenge, [result.instructions.recordValue], now + 3_600_001), false);
  assert.equal(verifyDomainTxtProof(result.challenge, [result.instructions.recordValue], now - 1), false);
});

test('rejects altered owner, record name, hash, timestamps and excessive resolver data', () => {
  const now = 1_800_000_000_000;
  const result = createDomainVerificationChallenge({ ownerUid: 'owner-1', domain: 'example.com', now });
  const value = result.instructions.recordValue;
  assert.equal(verifyDomainTxtProof({...result.challenge, ownerUid: ''}, [value], now + 1), false);
  assert.equal(verifyDomainTxtProof({...result.challenge, recordName: 'example.com'}, [value], now + 1), false);
  assert.equal(verifyDomainTxtProof({...result.challenge, tokenSha256: 'x'.repeat(64)}, [value], now + 1), false);
  assert.equal(verifyDomainTxtProof({...result.challenge, createdAt: 'invalid'}, [value], now + 1), false);
  assert.equal(verifyDomainTxtProof(result.challenge, Array(1001).fill(value), now + 1), false);
});

test('challenge lifetime and owner identity are bounded', () => {
  assert.throws(() => createDomainVerificationChallenge({ownerUid: '', domain: 'example.com'}), /owner identity/);
  assert.throws(() => createDomainVerificationChallenge({ownerUid: 'owner', domain: 'example.com', ttlMs: 1}), /lifetime/);
  assert.equal(DOMAIN_VERIFICATION_GUARDRAILS.storesRawVerificationToken, false);
  assert.equal(DOMAIN_VERIFICATION_GUARDRAILS.enablesPublishing, false);
  assert.equal(DOMAIN_VERIFICATION_GUARDRAILS.paidBudgetMinorUnits, 0);
});
