import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { createPool } from './index.ts';
import { drizzleForPoolClient } from './drizzlePoolClient.ts';

test('Drizzle PoolClient facade uses the caller connection and outer rollback', {
  skip: process.env.JERRY_DRIZZLE_POOLCLIENT_TEST_DATABASE !== '1'
    ? 'Set JERRY_DRIZZLE_POOLCLIENT_TEST_DATABASE=1 for disposable loopback PostgreSQL.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.equal(process.env.DATABASE_URL, undefined,
    'DATABASE_URL must be unset to prevent remote database redirection.');
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.SQL_HOST ?? ''),
    'Adapter proof requires loopback PostgreSQL.');
  assert.ok(process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Adapter proof requires a disposable test/tenant database.');

  const pool = createPool();
  const client = await pool.connect();
  const table = `drizzle_client_probe_${process.pid}_${Date.now()}`;
  const safeTable = `"${table.replace(/"/g, '""')}"`;

  try {
    await client.query(`CREATE TEMP TABLE ${safeTable} (id integer PRIMARY KEY, value text) ON COMMIT PRESERVE ROWS`);
    const clientPid = Number((await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
    const drizzleDb = drizzleForPoolClient(client);
    const drizzlePidResult = await drizzleDb.execute(sql`SELECT pg_backend_pid() AS pid`);
    const drizzlePid = Number((drizzlePidResult as unknown as { rows: Array<{ pid: number }> }).rows[0].pid);
    assert.equal(drizzlePid, clientPid, 'Drizzle facade must execute on the exact checked-out PoolClient.');

    await client.query('BEGIN');
    await drizzleDb.execute(sql.raw(`INSERT INTO ${safeTable} (id, value) VALUES (1, 'rollback-probe')`));
    const inside = await client.query(`SELECT count(*)::int AS count FROM ${safeTable}`);
    assert.equal(inside.rows[0].count, 1);
    await client.query('ROLLBACK');

    const after = await client.query(`SELECT count(*)::int AS count FROM ${safeTable}`);
    assert.equal(after.rows[0].count, 0, 'PoolClient rollback must undo Drizzle facade writes.');
  } finally {
    try { await client.query(`DROP TABLE IF EXISTS ${safeTable}`); } catch { /* connection cleanup below */ }
    client.release();
  }
});
