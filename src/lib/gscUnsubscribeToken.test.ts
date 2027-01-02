import assert from 'node:assert/strict';
import test from 'node:test';
import { createGscUnsubscribeToken, verifyGscUnsubscribeToken } from './gscUnsubscribeToken.ts';

const secret = 'test-only-unsubscribe-signing-secret-at-least-32-bytes';
const now = Date.parse('2026-12-21T15:00:00.000Z');

test('unsubscribe token is signed, scoped to one owner and prospect, and expires', () => {
  const token = createGscUnsubscribeToken({ ownerUid: 'owner-1', prospectId: 'prospect-1' }, secret, now);
  const claims = verifyGscUnsubscribeToken(token, secret, now);
  assert.equal(claims?.ownerUid, 'owner-1');
  assert.equal(claims?.prospectId, 'prospect-1');
  assert.ok(claims?.tokenId);
  assert.equal(verifyGscUnsubscribeToken(token, secret, now + 91 * 24 * 60 * 60 * 1000), null);
});

test('unsubscribe token rejects tampering, wrong secrets and malformed input', () => {
  const token = createGscUnsubscribeToken({ ownerUid: 'owner-1', prospectId: 'prospect-1' }, secret, now);
  const [payload, sig] = token.split('.');
  const tamperedSignature = `${sig[0] === 'A' ? 'B' : 'A'}${sig.slice(1)}`;
  assert.equal(verifyGscUnsubscribeToken(`${payload}.${tamperedSignature}`, secret, now), null);
  assert.equal(verifyGscUnsubscribeToken(token, 'wrong-secret-that-is-long-enough-to-pass-minimum', now), null);
  assert.equal(verifyGscUnsubscribeToken('not-a-token', secret, now), null);
});

test('unsubscribe token fails closed for weak secrets, future issuance and invalid lifetimes', () => {
  assert.throws(() => createGscUnsubscribeToken({ ownerUid: 'owner-1', prospectId: 'prospect-1' }, 'short', now));
  assert.throws(() => createGscUnsubscribeToken({ ownerUid: 'owner-1', prospectId: 'prospect-1' }, secret, now, 0));
  const future = createGscUnsubscribeToken({ ownerUid: 'owner-1', prospectId: 'prospect-1' }, secret, now + 60_000);
  assert.equal(verifyGscUnsubscribeToken(future, secret, now), null);
});
