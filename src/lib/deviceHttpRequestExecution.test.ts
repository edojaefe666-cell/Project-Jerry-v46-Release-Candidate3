import test from 'node:test';
import assert from 'node:assert/strict';
import express, { type Express, type RequestHandler } from 'express';
import { webcrypto } from 'node:crypto';
import { createRequireAuth } from '../middleware/authCore.ts';
import {
  canonicalDeviceHttpChallenge,
  digestDeviceHttpBody,
  verifyDeviceHttpRequestProof,
  type DeviceHttpRequestChallenge,
} from './deviceHttpRequestProof.ts';
import { createDeviceHttpRequestExecutor } from './deviceHttpRequestExecution.ts';

const cryptoProvider = webcrypto as unknown as Crypto;
const ownerUid = 'owner-uid-1';
const challengeId = 'challenge_1234567890';
const deviceId = 'device_1234567890';
const originalBody = '{"value":"original"}';

async function fixture() {
  const pair = await cryptoProvider.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'],
  ) as CryptoKeyPair;
  const jwk = await cryptoProvider.subtle.exportKey('jwk', pair.publicKey);
  const publicKey = { kty: 'EC' as const, crv: 'P-256' as const, x: jwk.x!, y: jwk.y! };
  const challenge: DeviceHttpRequestChallenge = {
    challengeId,
    nonce: 'N'.repeat(43),
    ownerUid,
    deviceId,
    method: 'POST',
    path: '/signed/write',
    bodySha256: await digestDeviceHttpBody(new TextEncoder().encode(originalBody), cryptoProvider),
    expiresAt: new Date(Date.now() + 30_000).toISOString(),
  };
  const signatureBytes = await cryptoProvider.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey,
    canonicalDeviceHttpChallenge(challenge).slice().buffer as ArrayBuffer,
  );
  const signature = Buffer.from(signatureBytes).toString('base64url');
  return { challenge: { ...challenge, signingPublicKey: publicKey }, signature, publicKey };
}

async function liveRequest(app: Express, body?: string, token = 'owner-token', signature?: string) {
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const headers: Record<string, string> = {
      authorization: `Bearer ${token}`,
      'x-jerry-challenge-id': challengeId,
      'x-jerry-device-signature': signature ?? '',
    };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(`http://127.0.0.1:${address.port}/signed/write`, {
      method: 'POST', headers, ...(body === undefined ? {} : { body }),
    });
    const text = await response.text();
    return { status: response.status, body: text, headers: response.headers };
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()));
  }
}

function createApp(options: { stopped?: boolean; rateLimited?: boolean } = {}) {
  const state = { stopped: options.stopped ?? false, rateLimited: options.rateLimited ?? false };
  const calls: string[] = [];
  let sideEffects = 0;
  let consumed = false;
  let ownerLookupUid = '';
  const app = express();
  app.use(express.json({
    verify: (req, _res, buffer) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
    },
  }));
  const authenticate = createRequireAuth(async (token) => ({
    uid: token === 'owner-token' ? ownerUid : token === 'other-token' ? 'other-owner' : (() => { throw new Error('invalid token'); })(),
    email: 'owner@example.invalid',
  } as never));
  const stop: RequestHandler = (_req, res, next) => {
    calls.push('stop');
    if (state.stopped) { res.status(423).json({ error: 'stopped' }); return; }
    next();
  };
  const rate: RequestHandler = (_req, res, next) => {
    calls.push('rate');
    if (state.rateLimited) { res.status(429).json({ error: 'limited' }); return; }
    next();
  };
  const executor = createDeviceHttpRequestExecutor<{ marker: true }>({
    getChallenge: async (uid, _email, id) => uid === ownerUid && id === challengeId && !consumed
      ? challengeForRequest : null,
    verifyProof: (challenge, proof, key, body) =>
      verifyDeviceHttpRequestProof(challenge, proof, key, body, Date.now(), cryptoProvider),
    withExecutionLease: async (work) => work(),
    withConsumedChallenge: async (_uid, _email, _id, _key, work) => {
      if (consumed) return null;
      consumed = true;
      return work({ marker: true });
    },
    selectOwnerId: async (_tx, uid) => {
      ownerLookupUid = uid;
      return uid === ownerUid ? 7 : null;
    },
  });
  let challengeForRequest: Awaited<ReturnType<typeof fixture>>['challenge'];
  app.post('/signed/write', authenticate, stop, rate, async (req, res) => {
    await executor(req as never, res, async (_tx, ownerId) => {
      assert.equal(ownerId, 7);
      sideEffects += 1;
      return { stored: true };
    });
  });
  return {
    app, state, calls,
    setChallenge(value: Awaited<ReturnType<typeof fixture>>['challenge']) { challengeForRequest = value; },
    get sideEffects() { return sideEffects; },
    get ownerLookupUid() { return ownerLookupUid; },
  };
}

test('live HTTP request verifies exact raw bytes and consumes the signed challenge once', async () => {
  const signed = await fixture();
  const app = createApp();
  app.setChallenge(signed.challenge);
  const first = await liveRequest(app.app, originalBody, 'owner-token', signed.signature);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  assert.deepEqual(JSON.parse(first.body), { stored: true });
  const replay = await liveRequest(app.app, originalBody, 'owner-token', signed.signature);
  assert.equal(replay.status, 403);
  assert.equal(app.sideEffects, 1);
  assert.equal(app.ownerLookupUid, ownerUid);
});

test('invalid signature and tampered raw body never execute the operation', async () => {
  const signed = await fixture();
  const invalid = createApp(); invalid.setChallenge(signed.challenge);
  const invalidResponse = await liveRequest(invalid.app, originalBody, 'owner-token', 'A'.repeat(86));
  assert.equal(invalidResponse.status, 403);
  assert.equal(invalid.sideEffects, 0);

  const tampered = createApp(); tampered.setChallenge(signed.challenge);
  const tamperedResponse = await liveRequest(tampered.app, '{"value":"tampered"}', 'owner-token', signed.signature);
  assert.equal(tamperedResponse.status, 403);
  assert.equal(tampered.sideEffects, 0);
});

test('wrong authenticated owner and missing raw body are rejected before side effects', async () => {
  const signed = await fixture();
  const wrongOwner = createApp(); wrongOwner.setChallenge(signed.challenge);
  const wrongOwnerResponse = await liveRequest(wrongOwner.app, originalBody, 'other-token', signed.signature);
  assert.equal(wrongOwnerResponse.status, 403);
  assert.equal(wrongOwner.sideEffects, 0);

  const missingBody = createApp(); missingBody.setChallenge(signed.challenge);
  const missingBodyResponse = await liveRequest(missingBody.app, undefined, 'owner-token', signed.signature);
  assert.equal(missingBodyResponse.status, 403);
  assert.equal(missingBody.sideEffects, 0);
});

test('authentication, STOP and rate-limit middleware reject before signed operation', async () => {
  const signed = await fixture();
  const stopped = createApp({ stopped: true }); stopped.setChallenge(signed.challenge);
  const stoppedResponse = await liveRequest(stopped.app, originalBody, 'owner-token', signed.signature);
  assert.equal(stoppedResponse.status, 423);
  assert.deepEqual(stopped.calls, ['stop']);
  assert.equal(stopped.sideEffects, 0);

  const limited = createApp({ rateLimited: true }); limited.setChallenge(signed.challenge);
  const limitedResponse = await liveRequest(limited.app, originalBody, 'owner-token', signed.signature);
  assert.equal(limitedResponse.status, 429);
  assert.deepEqual(limited.calls, ['stop', 'rate']);
  assert.equal(limited.sideEffects, 0);

  const unauthenticated = createApp(); unauthenticated.setChallenge(signed.challenge);
  const authResponse = await liveRequest(unauthenticated.app, originalBody, 'invalid-token', signed.signature);
  assert.equal(authResponse.status, 401);
  assert.equal(unauthenticated.calls.length, 0);
  assert.equal(unauthenticated.sideEffects, 0);
});
