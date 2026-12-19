import test from 'node:test';
import assert from 'node:assert/strict';
import express, { type RequestHandler } from 'express';
import { registerDeviceRevocationRoute } from './deviceRevocationExpress.ts';

async function requestFromLiveApp(app: express.Express, path: string): Promise<Response> {
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, { method: 'POST' });
    await response.arrayBuffer();
    return response;
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()));
  }
}

test('live revocation route sets no-store before auth, STOP and rate-limit rejections', async () => {
  for (const [stage, status, expectedCalls] of [
    ['auth', 401, ['auth']],
    ['stop', 423, ['auth', 'stop']],
    ['rate', 429, ['auth', 'stop', 'rate']],
  ] as const) {
    const calls: string[] = [];
    const gate = (name: string, rejectStatus: number, rejects: boolean): RequestHandler =>
      (_req, res, next) => {
        calls.push(name);
        if (rejects) {
          res.status(rejectStatus).json({ error: name });
          return;
        }
        next();
      };
    const app = express();
    registerDeviceRevocationRoute(app, {
      authenticate: gate('auth', 401, stage === 'auth'),
      requireExecutionEnabled: gate('stop', 423, stage === 'stop'),
      rateLimit: gate('rate', 429, stage === 'rate'),
    }, (_req, res) => res.status(200).json({ revoked: true }));

    const response = await requestFromLiveApp(app, '/api/devices/registration_123456789/revoke');
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('pragma'), 'no-cache');
    assert.deepEqual(calls, expectedCalls);
  }
});

test('live revocation route preserves middleware order and no-store on success', async () => {
  const calls: string[] = [];
  const pass = (name: string): RequestHandler => (_req, _res, next) => {
    calls.push(name);
    next();
  };
  const app = express();
  registerDeviceRevocationRoute(app, {
    authenticate: pass('auth'),
    requireExecutionEnabled: pass('stop'),
    rateLimit: pass('rate'),
  }, (_req, res) => {
    calls.push('handler');
    res.status(200).json({ revoked: true });
  });

  const response = await requestFromLiveApp(app, '/api/devices/registration_123456789/revoke');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('pragma'), 'no-cache');
  assert.deepEqual(calls, ['auth', 'stop', 'rate', 'handler']);
});
