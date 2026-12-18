import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

// This test must never accept a production or remote database target.
if (process.env.CI !== 'true' || process.env.NODE_ENV !== 'test') {
  throw new Error('Foundational schema verification is restricted to CI test mode.');
}
const host = required('PGHOST').toLowerCase();
const database = required('PGDATABASE');
const user = required('PGUSER');
const password = required('PGPASSWORD');
const port = Number(process.env.PGPORT || '5432');
if (!['127.0.0.1', 'localhost', '::1'].includes(host)
  || database !== 'jerry_test'
  || user !== 'jerry_test'
  || port !== 5432) {
  throw new Error('Foundational schema verification requires the disposable local jerry_test PostgreSQL service.');
}

const pool = new Pool({ host, port, user, password, database, ssl: false, max: 1 });
try {
  const existing = await pool.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
  );
  assert.deepEqual(existing.rows, [], 'CI foundation database must start empty.');

  const sql = await readFile('drizzle/0000_foundational_schema.sql', 'utf8');
  await pool.query(sql);

  const tables = await pool.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
  );
  const names = new Set(tables.rows.map((row) => row.tablename));
  for (const name of ['users', 'workspaces', 'ledger_transactions', 'daily_summary_reports']) {
    assert.ok(names.has(name), `Foundational migration must create ${name}`);
  }

  const columns = await pool.query(
    `SELECT table_name, column_name
       FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (table_name, column_name) IN (
          ('users', 'uid'), ('users', 'email'),
          ('workspaces', 'user_id'), ('workspaces', 'state_json'),
          ('ledger_transactions', 'tx_ref'), ('ledger_transactions', 'amount'),
          ('daily_summary_reports', 'daily_profit_usd')
        )`,
  );
  const found = new Set(columns.rows.map((row) => `${row.table_name}.${row.column_name}`));
  for (const column of [
    'users.uid', 'users.email', 'workspaces.user_id', 'workspaces.state_json',
    'ledger_transactions.tx_ref', 'ledger_transactions.amount',
    'daily_summary_reports.daily_profit_usd',
  ]) assert.ok(found.has(column), `Foundational schema is missing ${column}`);

  const workspaceForeignKey = await pool.query(
    `SELECT 1 FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
      WHERE t.relname = 'workspaces' AND c.contype = 'f'`,
  );
  assert.equal(workspaceForeignKey.rowCount, 1, 'Workspaces must retain its users foreign key.');

  // A second application must be safe for a database that already has the baseline.
  await pool.query(sql);
  const after = await pool.query(
    "SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'",
  );
  assert.equal(after.rows[0].count, 4, 'Reapplying the baseline must not create duplicate objects.');
  process.stdout.write('PASS: foundational schema creates and idempotently reuses the four base tables.\\n');
} finally {
  await pool.end();
}
