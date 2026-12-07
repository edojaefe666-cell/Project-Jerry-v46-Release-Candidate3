import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createNetServer } from 'node:net';
import { webcrypto } from 'node:crypto';
import express from 'express';
import { Pool } from 'pg';
import {
  createDeviceRequestProofMiddleware,
} from './deviceRequestAuth.ts';
import {
  canonicalDeviceRequest,
  sha256Hex,
  verifyDeviceRequestProof,
  type DeviceRequestProof,
} from '../lib/deviceRequestProof.ts';

test('unavailable PostgreSQL returns HTTP 503 on every request without stale authorization', async () => {
  // Reserve an ephemeral TCP port, then close it so PostgreSQL connections
  // are refused locally. This never touches a configured or production DB.
  const reservation = createNetServer();
  await new Promise<void>((resolve, reject) => {
    reservation.once('error', reject);
    reservation.listen(0, '127.0.0.1', resolve);
  });
  const address = reservation.address();
  assert.ok(address && typeof address !== 'string');
  const unavailablePort = address.port;
  await new Promise<void>((resolve, reject) =>
    reservation.close((error) => error ? reject(error) : resolve()),
  );

  const pool = new Pool({
    host: '127.0.0.1',
    port: unavailablePort,
    user: 'jerry_fault_test',
    password: 'not-used',
    database: 'jerry_fault_test',
    max: 1,
    connectionTimeoutMillis: 500,
    idleTimeoutMillis: 100,
  });
  const ownerUid = 'owner-postgres-outage-test';
  const deviceId = 'fault_test_device_identifier';
  const body = Buffer.from('{"probe":"device-proof-body-v1"}', 'utf8');
  const keyPair = await webcrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'],
  );
  const publicJwk = await webcrypto.subtle.exportKey('jwk', keyPair.publicKey);
  const publicKey = {
    kty: 'EC' as const,
    crv: 'P-256' as const,
    x: publicJwk.x!,
    y: publicJwk.y!,
  };
  let keyLookupAttempts = 0;
  let nonceAttempts = 0;
  let routeCalls = 0;
  const middleware = createDeviceRequestProofMiddleware({
    getActiveKey: async () => {
      keyLookupAttempts += 1;
      await pool.query('SELECT 1');
      return publicKey;
    },
    verify: (proof, key) => verifyDeviceRequestProof(
      proof, key, Date.now(), webcrypto as unknown as Crypto,
    ),
    consumeNonce: async () => {
      nonceAttempts += 1;
      await pool.query('SELECT 1');
      return 'consumed';
    },
    hashBody: (bytes) => sha256Hex(bytes, webcrypto as unknown as Crypto),
  });

  const app = express();
  app.use(express.json({
    verify: (req, _res, bytes) => {
      (req as typeof req & { rawBody?: Buffer }).rawBody = Buffer.from(bytes);
    },
  }));
  app.use((req, _res, next) => {
    (req as typeof req & { user?: unknown }).user = {
      uid: ownerUid, email: 'owner@example.test',
    };
    next();
  });
  app.post('/api/security/device-request-body-check', middleware, (_req, res) => {
    routeCalls += 1;
    res.status(200).json({ authorized: true });
  });
  const httpServer = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      httpServer.once('listening', resolve);
      httpServer.once('error', reject);
    });
    const httpAddress = httpServer.address();
    assert.ok(httpAddress && typeof httpAddress !== 'string');
    const url = `http://127.0.0.1:${httpAddress.port}/api/security/device-request-body-check`;

    const unsigned: Omit<DeviceRequestProof, 'signature'> = {
      ownerUid,
      deviceId,
      method: 'POST',
      path: '/api/security/device-request-body-check',
      bodySha256: await sha256Hex(body, webcrypto as unknown as Crypto),
      timestamp: String(Date.now()),
      nonce: Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64url'),
    };
    const signature = await webcrypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      keyPair.privateKey,
      canonicalDeviceRequest(unsigned),
    );
    const header = Buffer.from(JSON.stringify({
      ...unsigned, signature: Buffer.from(signature).toString('base64url'),
    })).toString('base64url');

    const send = () => fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-jerry-device-proof': header,
      },
      body,
    });
    const first = await send();
    const second = await send();
    assert.deepEqual([first.status, second.status], [503, 503]);
    assert.equal(keyLookupAttempts, 2,
      'Each request must re-check the database rather than reuse a cached active-device decision.');
    assert.equal(nonceAttempts, 0,
      'A failed active-key lookup must stop before nonce consumption.');
    assert.equal(routeCalls, 0,
      'No protected handler may run while the authorization database is unavailable.');
    assert.deepEqual(await first.json(), {
      error: 'Device authorization is temporarily unavailable.',
    });
    assert.deepEqual(await second.json(), {
      error: 'Device authorization is temporarily unavailable.',
    });
  } finally {
    await new Promise<void>((resolve, reject) =>
      httpServer.close((error) => error ? reject(error) : resolve()),
    );
    await pool.end();
  }
});
