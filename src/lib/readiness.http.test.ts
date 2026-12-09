import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import type { SQL } from 'drizzle-orm';
import { createReadinessHandler } from './readiness.ts';

type Scenario = {
  env?: NodeJS.ProcessEnv;
  failAt?: 'database' | 'registry' | 'latest' | 'execution-control';
  registryExists?: boolean;
  latestMigrationExists?: boolean;
};

async function requestReadyz(scenario: Scenario = {}) {
  const calls: string[] = [];
  const app = express();
  const db = {
    async execute(_query: SQL) {
      const index = calls.length;
      calls.push(`query-${index}`);
      if (scenario.failAt === 'database' && index === 0) throw new Error('private database detail');
      if (scenario.failAt === 'registry' && index === 1) throw new Error('private registry detail');
      if (scenario.failAt === 'latest' && index === 2) throw new Error('private migration detail');
      if (index === 1) {
        return { rows: [{ migration_table: scenario.registryExists === false ? null : 'app_sql_migrations' }] };
      }
      if (index === 2) {
        return { rows: scenario.latestMigrationExists === false ? [] : [{ '?column?': 1 }] };
      }
      return { rows: [{ '?column?': 1 }] };
    },
  };
  const readSharedExecutionControl = async () => {
    calls.push('execution-control');
    if (scenario.failAt === 'execution-control') throw new Error('private execution-control detail');
    return { stopped: true, epoch: 1 };
  };

  app.get('/readyz', createReadinessHandler({
    db,
    readSharedExecutionControl,
    env: scenario.env ?? { NODE_ENV: 'production', JERRY_OWNER_UID: 'owner-test' },
  }));

  const server: Server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/readyz`);
    return { response, body: await response.json(), calls };
  } finally {
    server.close();
    await once(server, 'close');
  }
}

test('production readiness rejects a missing owner UID without touching dependencies', async () => {
  const { response, body, calls } = await requestReadyz({
    env: { NODE_ENV: 'production', JERRY_OWNER_UID: '   ' },
  });
  assert.equal(response.status, 503);
  assert.deepEqual(body, { status: 'not_ready' });
  assert.deepEqual(calls, []);
});

test('readiness rejects an unavailable database without exposing diagnostics', async () => {
  const { response, body, calls } = await requestReadyz({ failAt: 'database' });
  assert.equal(response.status, 503);
  assert.deepEqual(body, { status: 'not_ready' });
  assert.equal(calls.length, 1);
  assert.equal(JSON.stringify(body).includes('private'), false);
});

test('readiness rejects a missing migration registry', async () => {
  const { response, body, calls } = await requestReadyz({ registryExists: false });
  assert.equal(response.status, 503);
  assert.deepEqual(body, { status: 'not_ready' });
  assert.equal(calls.length, 2);
});

test('readiness rejects a missing latest migration', async () => {
  const { response, body, calls } = await requestReadyz({ latestMigrationExists: false });
  assert.equal(response.status, 503);
  assert.deepEqual(body, { status: 'not_ready' });
  assert.equal(calls.length, 3);
});

test('readiness rejects an unreadable durable execution-control row', async () => {
  const { response, body, calls } = await requestReadyz({ failAt: 'execution-control' });
  assert.equal(response.status, 503);
  assert.deepEqual(body, { status: 'not_ready' });
  assert.equal(calls.at(-1), 'execution-control');
  assert.equal(JSON.stringify(body).includes('private'), false);
});

test('readiness succeeds only after every dependency check succeeds', async () => {
  const { response, body, calls } = await requestReadyz();
  assert.equal(response.status, 200);
  assert.deepEqual(body, { status: 'ready' });
  assert.deepEqual(calls, ['query-0', 'query-1', 'query-2', 'execution-control']);
});

test('non-production readiness does not require a pinned owner UID', async () => {
  const { response, body } = await requestReadyz({
    env: { NODE_ENV: 'test' },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(body, { status: 'ready' });
});
