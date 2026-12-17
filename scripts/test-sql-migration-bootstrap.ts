import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required test environment variable: ${name}`);
  return value;
}

const pgHost = requiredEnv('PGHOST');
const pgUser = requiredEnv('PGUSER');
const pgPassword = requiredEnv('PGPASSWORD');
requiredEnv('PGDATABASE');
const port = Number(process.env.PGPORT || 5432);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PGPORT must be an integer between 1 and 65535.');
}
const migrationTimeoutMs = 120_000;
const admin = new Pool({
  host: pgHost,
  port,
  user: pgUser,
  password: pgPassword,
  database: 'postgres',
  ssl: false,
  max: 2,
});
const suffix = `${process.pid}_${Date.now()}`;
const databases = [
  `jerry_bootstrap_empty_${suffix}`,
  `jerry_bootstrap_existing_${suffix}`,
];
const migrationFiles = (await (await import('node:fs/promises')).readdir('drizzle'))
  .filter((name) => /^\d+_.+\.sql$/.test(name))
  .sort((left, right) => {
    const leftNumber = Number(left.match(/^\d+/)?.[0] ?? 0);
    const rightNumber = Number(right.match(/^\d+/)?.[0] ?? 0);
    return leftNumber - rightNumber || left.localeCompare(right);
  });
const baselineSql = await readFile('drizzle/0000_foundational_schema.sql', 'utf8');

function migrationUrl(database: string) {
  const url = new URL('postgresql://localhost/postgres');
  url.hostname = pgHost;
  url.port = String(port);
  url.username = pgUser;
  url.password = pgPassword;
  url.pathname = `/${database}`;
  url.searchParams.set('sslmode', 'disable');
  return url.toString();
}

function runMigrations(database: string) {
  // Pass only the variables required by the migration subprocess. In particular,
  // do not leak unrelated credentials or a production DATABASE_URL.
  const childEnv: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR,
    TEMP: process.env.TEMP,
    TMP: process.env.TMP,
    SystemRoot: process.env.SystemRoot,
    NODE_ENV: 'test',
    JERRY_TEST_DATABASE_SSL: 'disable',
    MIGRATION_DATABASE_URL: migrationUrl(database),
  };
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/apply-sql-migrations.ts'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: childEnv,
    timeout: migrationTimeoutMs,
    killSignal: 'SIGKILL',
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) {
    const timeout = (result.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? ` after ${migrationTimeoutMs}ms` : '';
    const reason = `${result.error.message}${timeout}`;
    throw new Error(
      `Migration runner could not complete for ${database} (${reason}).\n${result.stdout || ''}\n${result.stderr || ''}`,
      { cause: result.error },
    );
  }
  if (result.status !== 0) {
    const timeout = result.signal === 'SIGKILL' ? ` (timeout after ${migrationTimeoutMs}ms)` : '';
    throw new Error(
      `Migration runner failed for ${database}${timeout}; exit=${result.status}, signal=${result.signal || 'none'}.\n${result.stdout || ''}\n${result.stderr || ''}`,
    );
  }
  return result.stdout;
}

async function verifyDatabase(database: string) {
  const pool = new Pool({
    host: pgHost,
    port,
    user: pgUser,
    password: pgPassword,
    database,
    ssl: false,
  });
  try {
    const tables = await pool.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    const names = new Set(tables.rows.map((row) => row.tablename));
    for (const name of [
      'users', 'workspaces', 'ledger_transactions', 'daily_summary_reports',
      'idempotency_keys', 'task_executions', 'journal_accounts', 'journal_entries',
      'journal_lines', 'wallet_journal_outbox', 'memory_entries', 'storage_objects',
      'device_registrations', 'device_approval_challenges', 'device_request_nonces',
      'jerry_execution_control', 'jerry_security_approvals',
      'jerry_emergency_stop_requests', 'jerry_owner_rate_limits',
      'jerry_provider_daily_usage', 'jerry_provider_daily_operations',
      'jerry_provider_daily_cost', 'jerry_provider_cost_reservations',
      'jerry_provider_token_reservations', 'jerry_owner_recovery_credentials',
      'jerry_owner_recovery_challenges', 'jerry_owner_recovery_audit',
      'seo_content_draft_revisions', 'seo_content_editorial_events',
      'seo_publishing_oauth_states', 'seo_publishing_connections', 'seo_publishing_connection_events',
      'seo_publishing_token_vault_records', 'seo_publishing_vault_rotations',
      'seo_publishing_vault_rotation_events',
      'reconciliation_leases', 'wallet_journal_outbox', 'wallet_journal_outbox_reviews', 'jerry_gsc_competitor_observations',
      'jerry_gsc_seo_crawl_approvals', 'jerry_verified_domains', 'jerry_domain_verification_challenges',
      'jerry_integration_credentials', 'jerry_integration_credential_audit', 'jerry_integration_oauth_states',
    ]) {
      assert.ok(names.has(name), `Expected table ${name} in ${database}`);
    }

    const registry = await pool.query(
      'SELECT migration_name FROM app_sql_migrations ORDER BY migration_name',
    );
    assert.equal(registry.rowCount, migrationFiles.length, 'Every numbered migration must be registered');
    assert.ok(registry.rows.some((row) => row.migration_name === '0000_foundational_schema.sql'));
    assert.ok(registry.rows.some((row) => row.migration_name === '0022_device_request_nonces.sql'));
    assert.ok(registry.rows.some((row) => row.migration_name === '0023_owner_first_device_recovery.sql'));
    assert.ok(registry.rows.some((row) => row.migration_name === '10000_seo_content_draft_revisions.sql'));
    assert.ok(registry.rows.some((row) => row.migration_name === '10007_seo_publishing_vault_rotation_events.sql'));
    assert.ok(registry.rows.some((row) => row.migration_name === '0016_global_sales_competitor_ledger.sql'));
    assert.ok(registry.rows.some((row) => row.migration_name === '0018_bitcoin_reconciliation_lifecycle.sql'));
    assert.ok(registry.rows.some((row) => row.migration_name === '0038_digital_dominance_domain_verification.sql'));
    assert.ok(registry.rows.some((row) => row.migration_name === '0039_integration_credential_vault.sql'));
    assert.ok(registry.rows.some((row) => row.migration_name === '0040_integration_oauth_state.sql'));

    const auditTrigger = await pool.query(
      `SELECT DISTINCT trigger_name FROM information_schema.triggers
       WHERE event_object_table = 'jerry_owner_recovery_audit'
         AND trigger_name = 'jerry_owner_recovery_audit_immutable'`,
    );
    assert.equal(auditTrigger.rowCount, 1, 'Recovery audit must have an append-only trigger');

    const challengeTrigger = await pool.query(
      `SELECT DISTINCT trigger_name FROM information_schema.triggers
       WHERE event_object_table = 'jerry_owner_recovery_challenges'
         AND trigger_name = 'jerry_owner_recovery_challenge_immutable'`,
    );
    assert.equal(challengeTrigger.rowCount, 1, 'Recovery challenge payload must be immutable');

    const vaultAuditTrigger = await pool.query(
      `SELECT DISTINCT trigger_name FROM information_schema.triggers
       WHERE event_object_table = 'seo_publishing_vault_rotation_events'
         AND trigger_name = 'seo_publishing_vault_rotation_events_immutable'`,
    );
    assert.equal(vaultAuditTrigger.rowCount, 1, 'SEO vault rotation audit must be append-only');

    const credentialIndexes = await pool.query(
      `SELECT indexname FROM pg_indexes
       WHERE tablename = 'jerry_owner_recovery_credentials'
         AND indexname = 'jerry_owner_recovery_one_usable_credential'`,
    );
    assert.equal(credentialIndexes.rowCount, 1, 'Only one unconsumed/unrevoked credential per owner is allowed');

    const profitColumn = await pool.query(
      `SELECT is_nullable FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'daily_summary_reports'
         AND column_name = 'daily_profit_usd'`,
    );
    assert.equal(profitColumn.rows[0]?.is_nullable, 'YES',
      'Migration 0009 must preserve NULL as unavailable financial data');

    const stop = await pool.query(
      'SELECT stopped, epoch FROM jerry_execution_control WHERE id = 1',
    );
    assert.equal(stop.rows[0]?.stopped, true, 'Execution must initialize stopped');
    assert.equal(Number(stop.rows[0]?.epoch), 1);
  } finally {
    await pool.end();
  }
}

let primaryError: unknown;
let failed = false;
try {
  for (const database of databases) {
    await admin.query(`CREATE DATABASE "${database}"`);
  }

  // Empty-database path: the migration runner must create the full schema.
  runMigrations(databases[0]);
  await verifyDatabase(databases[0]);
  runMigrations(databases[0]);
  await verifyDatabase(databases[0]);

  // Existing-foundation path: simulate a legacy database whose base tables
  // exist but whose migration registry does not yet record the new bootstrap.
  const legacy = new Pool({
    host: pgHost,
    port,
    user: pgUser,
    password: pgPassword,
    database: databases[1],
    ssl: false,
  });
  try {
    await legacy.query(baselineSql);
  } finally {
    await legacy.end();
  }
  runMigrations(databases[1]);
  await verifyDatabase(databases[1]);
  runMigrations(databases[1]);
  await verifyDatabase(databases[1]);

  process.stdout.write(
    `PASS: fresh and pre-existing foundation databases; ${migrationFiles.length} migrations; repeat runs are idempotent.\n`,
  );
} catch (error) {
  failed = true;
  primaryError = error;
} finally {
  const cleanupErrors: unknown[] = [];
  for (const database of databases) {
    try {
      await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    } catch (error) {
      cleanupErrors.push(error);
    }
  }
  try {
    await admin.end();
  } catch (error) {
    cleanupErrors.push(error);
  }

  // Never replace the migration/test failure with a secondary cleanup failure.
  if (failed) {
    if (cleanupErrors.length) {
      process.stderr.write(`Cleanup also reported ${cleanupErrors.length} error(s).\n`);
    }
  } else if (cleanupErrors.length) {
    throw new AggregateError(cleanupErrors, 'PostgreSQL bootstrap test cleanup failed.');
  }
}

if (failed) throw primaryError;
