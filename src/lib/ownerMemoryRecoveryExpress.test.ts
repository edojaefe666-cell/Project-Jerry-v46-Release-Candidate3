import test from 'node:test';
import assert from 'node:assert/strict';
import express, { type RequestHandler } from 'express';
import { registerOwnerMemoryRecoveryRoutes } from './ownerMemoryRecoveryExpress.ts';

async function withServer(run: (baseUrl: string) => Promise<void>) {
  const app = express();
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

function rejectAt(stage: 'auth' | 'stop' | 'rate') {
  const calls: string[] = [];
  const gate = (name: string, status: number, shouldReject: boolean): RequestHandler =>
    (_req, res, next) => {
      calls.push(name);
      if (shouldReject) {
        res.status(status).json({ error: name });
        return;
      }
      next();
    };
  const handlers = {
    store: (_req: express.Request, res: express.Response) => {
      calls.push('store');
      res.status(201).json({ stored: true });
    },
    retrieve: (_req: express.Request, res: express.Response) => {
      calls.push('retrieve');
      res.status(200).json({ envelope: { ciphertext: 'opaque' } });
    },
  };
  const app = express();
  registerOwnerMemoryRecoveryRoutes(app, {
    authenticate: gate('auth', 401, stage === 'auth'),
    requireExecutionEnabled: gate('stop', 423, stage === 'stop'),
    rateLimit: gate('rate', 429, stage === 'rate'),
  }, handlers);
  return { app, calls };
}

test('Express recovery routes set no-store before every rejecting middleware', async () => {
  for (const [stage, status, expectedCalls] of [
    ['auth', 401, ['auth']],
    ['stop', 423, ['auth', 'stop']],
    ['rate', 429, ['auth', 'stop', 'rate']],
  ] as const) {
    const { app, calls } = rejectAt(stage);
    await withServer(async (baseUrl) => {
      // Re-register the same production registration function on the live app.
      const serverApp = express();
      registerOwnerMemoryRecoveryRoutes(serverApp, {
        authenticate: (_req, res, next) => {
          calls.push('auth');
          if (stage === 'auth') return void res.status(401).json({ error: 'auth' });
          next();
        },
        requireExecutionEnabled: (_req, res, next) => {
          calls.push('stop');
          if (stage === 'stop') return void res.status(423).json({ error: 'stop' });
          next();
        },
        rateLimit: (_req, res, next) => {
          calls.push('rate');
          if (stage === 'rate') return void res.status(429).json({ error: 'rate' });
          next();
        },
      }, {
        store: (_req, res) => { calls.push('store'); res.status(201).json({ stored: true }); },
        retrieve: (_req, res) => { calls.push('retrieve'); res.status(200).json({ envelope: { ciphertext: 'opaque' } }); },
      });
      // A separate ephemeral listener is used for the route under test.
      const live = serverApp.listen(0);
      try {
        await new Promise<void>((resolve, reject) => {
          live.once('listening', resolve);
          live.once('error', reject);
        });
        const addr = live.address();
        assert.ok(addr && typeof addr !== 'string');
        const response = await fetch(`http://127.0.0.1:${addr.port}/api/memory/recovery-envelope`, { method: 'POST' });
        assert.equal(response.status, status);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('pragma'), 'no-cache');
        assert.deepEqual(calls.slice(-expectedCalls.length), expectedCalls);
      } finally {
        await new Promise<void>((resolve, reject) => live.close((error) => error ? reject(error) : resolve()));
      }
    });
  }
});

test('both live Express recovery routes preserve no-store headers on successful handler responses', async () => {
  const app = express();
  registerOwnerMemoryRecoveryRoutes(app, {
    authenticate: (_req, _res, next) => next(),
    requireExecutionEnabled: (_req, _res, next) => next(),
    rateLimit: (_req, _res, next) => next(),
  }, {
    store: (_req, res) => res.status(201).json({ stored: true }),
    retrieve: (_req, res) => res.status(200).json({ envelope: { ciphertext: 'opaque' } }),
  });
  await withServer(async () => {
    const server = app.listen(0);
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
      });
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      const base = `http://127.0.0.1:${address.port}`;
      for (const [path, method, status] of [
        ['/api/memory/recovery-envelope', 'POST', 201],
        ['/api/memory/recovery-envelope/1', 'GET', 200],
      ] as const) {
        const response = await fetch(base + path, { method });
        assert.equal(response.status, status);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('pragma'), 'no-cache');
      }
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
