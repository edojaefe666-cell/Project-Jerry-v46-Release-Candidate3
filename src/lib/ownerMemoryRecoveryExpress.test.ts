import test from 'node:test';
import assert from 'node:assert/strict';
import express, { type Express, type Request, type RequestHandler, type Response } from 'express';
import { registerOwnerMemoryRecoveryRoutes } from './ownerMemoryRecoveryExpress.ts';

async function requestFromLiveApp(
  app: Express,
  path: string,
  method: 'GET' | 'POST',
) {
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, { method });
    await response.arrayBuffer();
    return response;
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()));
  }
}

function handlers(calls: string[] = []) {
  return {
    store: (_req: Request, res: Response) => {
      calls.push('store');
      res.status(201).json({ stored: true });
    },
    retrieve: (_req: express.Request, res: express.Response) => {
      calls.push('retrieve');
      res.status(200).json({ envelope: { ciphertext: 'opaque' } });
    },
  };
}

test('live Express routes set no-store before auth, STOP and rate-limit rejections', async () => {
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
    registerOwnerMemoryRecoveryRoutes(app, {
      authenticate: gate('auth', 401, stage === 'auth'),
      requireExecutionEnabled: gate('stop', 423, stage === 'stop'),
      rateLimit: gate('rate', 429, stage === 'rate'),
    }, handlers(calls));

    const response = await requestFromLiveApp(app, '/api/memory/recovery-envelope', 'POST');
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('pragma'), 'no-cache');
    assert.deepEqual(calls, expectedCalls);
  }
});

test('both live Express recovery routes retain no-store headers on successful handlers', async () => {
  const app = express();
  registerOwnerMemoryRecoveryRoutes(app, {
    authenticate: (_req, _res, next) => next(),
    requireExecutionEnabled: (_req, _res, next) => next(),
    rateLimit: (_req, _res, next) => next(),
  }, handlers());

  for (const [path, method, status] of [
    ['/api/memory/recovery-envelope', 'POST', 201],
    ['/api/memory/recovery-envelope/1', 'GET', 200],
  ] as const) {
    const response = await requestFromLiveApp(app, path, method);
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('pragma'), 'no-cache');
  }
});
