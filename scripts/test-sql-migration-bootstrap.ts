import { inspectMigrationLedger } from './inspect-sql-migration-ledger.ts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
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
const testRoleOwner = process.env.PGUSER!.replaceAll('"', '""');
let createdRuntimeRole = false;
let createdControlOwnerRole = false;
let addedRuntimeMembership = false;
let addedOwnerMembership = false;
const existingRuntimeRole = await admin.query(
  "SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime'",
);
if (!existingRuntimeRole.rowCount) {
  await admin.query('CREATE ROLE jerry_runtime NOLOGIN');
  createdRuntimeRole = true;
}
const existingControlOwnerRole = await admin.query(
  "SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'jerry_execution_control_owner'",
);
if (!existingControlOwnerRole.rowCount) {
  await admin.query('CREATE ROLE jerry_execution_control_owner NOLOGIN');
  createdControlOwnerRole = true;
}
const adminRole = await admin.query(
  'SELECT oid FROM pg_catalog.pg_roles WHERE rolname = $1',
  [pgUser],
);
const runtimeMembership = await admin.query(
  "SELECT 1 FROM pg_catalog.pg_auth_members WHERE roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime') AND member = $1",
  [adminRole.rows[0].oid],
);
if (!runtimeMembership.rowCount) {
  await admin.query(`GRANT jerry_runtime TO "${testRoleOwner}"`);
  addedRuntimeMembership = true;
}
const ownerMembership = await admin.query(
  "SELECT 1 FROM pg_catalog.pg_auth_members WHERE roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_execution_control_owner') AND member = $1",
  [adminRole.rows[0].oid],
);
if (!ownerMembership.rowCount) {
  await admin.query(`GRANT jerry_execution_control_owner TO "${testRoleOwner}"`);
  addedOwnerMembership = true;
}

const databases = [
  `jerry_bootstrap_empty_${suffix}`,
  `jerry_bootstrap_existing_${suffix}`,
  `jerry_bootstrap_partial_${suffix}`,
];
const migrationFiles = (await readdir('drizzle'))
  .filter((name) => /^\d{4}_.+\.sql$/.test(name))
  .sort();
const baselineSql = await readFile('drizzle/0000_foundational_schema.sql', 'utf8');

assert.ok(migrationFiles.includes('0000_foundational_schema.sql'),
  'The foundational migration must be present');
assert.ok(!migrationFiles.includes('0023_owner_first_device_recovery.sql'),
  'Owner-first device recovery is outside this migration-foundation scope');
assert.equal(new Set(migrationFiles).size, migrationFiles.length,
  'Migration filenames must be unique');

const prefixCounts = new Map<string, number>();
for (const name of migrationFiles) {
  const prefix = name.slice(0, 4);
  prefixCounts.set(prefix, (prefixCounts.get(prefix) || 0) + 1);
}
const duplicatePrefixGroups = [...prefixCounts.values()].filter((count) => count > 1).length;

function migrationUrl(database: string): string {
  const url = new URL('postgresql://localhost/postgres');
  url.hostname = pgHost;
  url.port = String(port);
  url.username = pgUser;
  url.password = pgPassword;
  url.pathname = `/${database}`;
  url.searchParams.set('sslmode', 'disable');
  return url.toString();
}

function runMigrations(database: string): void {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/apply-sql-migrations.ts'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      JERRY_TEST_DATABASE_SSL: 'disable',
      MIGRATION_DATABASE_URL: migrationUrl(database),
    },
  });
  if (result.status !== 0) {
    throw new Error(`Migration runner failed for ${database}.\n${result.stdout}\n${result.stderr}`);
  }
}

async function withDatabase(database: string, run: (pool: Pool) => Promise<void>): Promise<void> {
  const pool = new Pool({
    host: pgHost,
    port,
    user: pgUser,
    password: pgPassword,
    database,
    ssl: false,
    max: 2,
  });
  try {
    await run(pool);
  } finally {
    await pool.end();
  }
}

async function seedLegacyRecord(pool: Pool): Promise<void> {
  const user = await pool.query(
    'INSERT INTO users (uid, email) VALUES ($1, $2) RETURNING id',
    ['legacy-bootstrap-user', 'legacy-bootstrap@example.invalid'],
  );
  await pool.query(
    'INSERT INTO workspaces (user_id, state_json) VALUES ($1, $2::jsonb)',
    [user.rows[0].id, JSON.stringify({ preserved: true })],
  );
}

async function applyPartialHistory(database: string): Promise<void> {
  await withDatabase(database, async (pool) => {
    await pool.query(baselineSql);
    await pool.query(`CREATE TABLE IF NOT EXISTS app_sql_migrations (
      migration_name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    await pool.query(
      'INSERT INTO app_sql_migrations (migration_name) VALUES ($1)',
      ['0000_foundational_schema.sql'],
    );
    await seedLegacyRecord(pool);

    const remaining = migrationFiles.filter((name) => name !== '0000_foundational_schema.sql');
    const partialCount = Math.max(1, Math.floor(remaining.length / 2));
    for (const name of remaining.slice(0, partialCount)) {
      const sql = await readFile(`drizzle/${name}`, 'utf8');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtext('project-jerry-sql-migrations'))",
        );
        await client.query(sql);
        await client.query(
          'INSERT INTO app_sql_migrations (migration_name) VALUES ($1)',
          [name],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }
  });
}

async function verifyDatabase(database: string, expectLegacyRecord: boolean): Promise<void> {
  await withDatabase(database, async (pool) => {
    const tables = await pool.query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    const names = new Set(tables.rows.map((row) => row.tablename));
    for (const name of [
      'users', 'workspaces', 'ledger_transactions', 'daily_summary_reports',
      'idempotency_keys', 'task_executions', 'journal_accounts', 'journal_entries',
      'journal_lines', 'wallet_journal_outbox', 'memory_entries', 'storage_objects',
      'device_registrations', 'device_approval_challenges', 'device_request_nonces',
      'jerry_execution_control', 'jerry_security_approvals',
      'jerry_security_approval_audit', 'jerry_security_approved_contacts',
      'jerry_security_audit', 'jerry_security_legacy_audit_archive',
      'jerry_emergency_stop_requests', 'jerry_owner_rate_limits',
      'jerry_provider_daily_usage', 'jerry_provider_daily_operations',
      'jerry_provider_daily_cost', 'jerry_provider_cost_reservations',
      'jerry_provider_token_reservations',
    ]) {
      assert.ok(names.has(name), `Expected table ${name} in ${database}`);
    }

    const inspectorBefore = await pool.query(
      'SELECT migration_name, applied_at FROM app_sql_migrations ORDER BY migration_name',
    );
    const inspection = await inspectMigrationLedger({ pool, rootDir: process.cwd() });
    assert.equal(inspection.readOnly, true, 'Ledger inspector must declare read-only behavior');
    assert.equal(inspection.status, 'WARN',
      'Legacy provenance warnings should remain visible without ledger discrepancies');
    assert.deepEqual(inspection.repositoryNotRecorded, []);
    assert.deepEqual(inspection.ledgerWithoutRepositoryFile, []);
    assert.deepEqual(inspection.ledgerNotInManifest, []);
    assert.deepEqual(inspection.manifestNotInRepository, []);
    const inspectorAfter = await pool.query(
      'SELECT migration_name, applied_at FROM app_sql_migrations ORDER BY migration_name',
    );
    assert.deepEqual(inspectorAfter.rows, inspectorBefore.rows,
      'Read-only ledger inspection must not change ledger rows');

    // Add a deliberately unknown row to this disposable database to exercise
    // discrepancy reporting, then remove only that test fixture row.
    await pool.query(
      'INSERT INTO app_sql_migrations (migration_name) VALUES ($1)',
      ['9999_inspector_fixture_only.sql'],
    );
    const mismatchBefore = await pool.query(
      'SELECT migration_name, applied_at FROM app_sql_migrations ORDER BY migration_name',
    );
    const mismatch = await inspectMigrationLedger({ pool, rootDir: process.cwd() });
    assert.equal(mismatch.status, 'FAIL');
    assert.deepEqual(mismatch.ledgerWithoutRepositoryFile, ['9999_inspector_fixture_only.sql']);
    assert.deepEqual(mismatch.ledgerNotInManifest, ['9999_inspector_fixture_only.sql']);
    const mismatchAfter = await pool.query(
      'SELECT migration_name, applied_at FROM app_sql_migrations ORDER BY migration_name',
    );
    assert.deepEqual(mismatchAfter.rows, mismatchBefore.rows,
      'Inspector must not alter even a deliberately inconsistent ledger');
    await pool.query(
      'DELETE FROM app_sql_migrations WHERE migration_name = $1',
      ['9999_inspector_fixture_only.sql'],
    );

    const registry = await pool.query(
      'SELECT migration_name FROM app_sql_migrations ORDER BY migration_name',
    );
    assert.deepEqual(
      registry.rows.map((row) => row.migration_name),
      migrationFiles,
      'The registry must contain every numbered migration exactly once',
    );

    const profitColumn = await pool.query(
      `SELECT is_nullable FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'daily_summary_reports'
         AND column_name = 'daily_profit_usd'`,
    );
    assert.equal(profitColumn.rows[0]?.is_nullable, 'YES',
      'Migration 0009 must preserve NULL as unavailable financial data');

    const uidIndex = await pool.query(
      "SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'users' AND indexname = 'users_uid_unique'",
    );
    assert.equal(uidIndex.rowCount, 1, 'The unique user UID index must exist');

    const runtimeSchemaIndexes = [
      'jerry_security_approvals_owner_status_created',
      'jerry_security_approval_audit_owner_seq',
      'jerry_security_contacts_owner_created',
      'jerry_security_audit_owner_seq',
      'jerry_security_legacy_audit_owner_id',
      'jerry_owner_rate_limits_window',
      'jerry_provider_cost_reservations_owner_day',
      'jerry_provider_token_reservations_owner_day',
    ];
    for (const indexName of runtimeSchemaIndexes) {
      const index = await pool.query(
        'SELECT 1 FROM pg_indexes WHERE schemaname = $1 AND indexname = $2',
        ['public', indexName],
      );
      assert.equal(index.rowCount, 1, `Expected migration-managed index ${indexName} in ${database}`);
    }

    const tokenCounterTypes = await pool.query(
      `SELECT column_name, data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'jerry_provider_daily_usage'
         AND column_name IN ('reserved_tokens', 'actual_tokens')`,
    );
    assert.deepEqual(
      Object.fromEntries(tokenCounterTypes.rows.map((row) => [row.column_name, row.data_type])),
      { reserved_tokens: 'bigint', actual_tokens: 'bigint' },
      'Provider usage counters must retain the bigint migration upgrade',
    );

    const workspaceForeignKey = await pool.query(
      `SELECT 1 FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       WHERE t.relname = 'workspaces' AND c.contype = 'f'`,
    );
    assert.ok((workspaceForeignKey.rowCount || 0) >= 1,
      'Workspace ownership must retain its user foreign key');

    const stop = await pool.query(
      'SELECT stopped, epoch FROM jerry_execution_control WHERE id = 1',
    );
    assert.equal(stop.rows[0]?.stopped, true, 'Execution must initialize stopped');
    assert.equal(Number(stop.rows[0]?.epoch), 1);

    const runtimePrivileges = await pool.query(`
      SELECT
        has_table_privilege('jerry_runtime', 'public.jerry_execution_control', 'SELECT') AS can_read_control,
        has_table_privilege('jerry_runtime', 'public.jerry_execution_control', 'INSERT') AS can_insert_control,
        has_table_privilege('jerry_runtime', 'public.jerry_execution_control', 'UPDATE') AS can_update_control,
        has_table_privilege('jerry_runtime', 'public.jerry_execution_control', 'DELETE') AS can_delete_control,
        has_table_privilege('jerry_runtime', 'public.jerry_execution_control', 'TRUNCATE') AS can_truncate_control,
        has_table_privilege('jerry_runtime', 'public.jerry_execution_control_audit', 'INSERT') AS can_insert_audit,
        has_table_privilege('jerry_runtime', 'public.jerry_execution_control_audit', 'UPDATE') AS can_update_audit,
        has_table_privilege('jerry_runtime', 'public.jerry_execution_control_audit', 'DELETE') AS can_delete_audit,
        has_table_privilege('jerry_runtime', 'public.jerry_execution_control_audit', 'TRUNCATE') AS can_truncate_audit,
        has_table_privilege('jerry_runtime', 'public.jerry_emergency_stop_requests', 'INSERT') AS can_insert_receipt,
        has_function_privilege('jerry_runtime', 'public.jerry_lock_execution_control()', 'EXECUTE') AS can_lock_control,
        has_function_privilege('jerry_runtime', 'public.jerry_update_execution_control(boolean,text,text,boolean,boolean,bigint)', 'EXECUTE') AS can_transition_control,
        has_function_privilege('jerry_runtime', 'public.jerry_acquire_execution_lease()', 'EXECUTE') AS can_acquire_lease,
        has_function_privilege('jerry_runtime', 'public.audit_jerry_execution_control_transition()', 'EXECUTE') AS can_call_audit_trigger,
        (SELECT count(*) = 3
           FROM pg_catalog.pg_proc p
           JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public'
            AND p.proname IN ('jerry_lock_execution_control', 'jerry_update_execution_control', 'jerry_acquire_execution_lease')
            AND pg_catalog.pg_get_userbyid(p.proowner) = 'jerry_execution_control_owner') AS functions_have_restricted_owner,
        has_schema_privilege('jerry_runtime', 'public', 'CREATE') AS can_create_public_objects
    `);
    const sharedAuditPrivileges = await pool.query(`
      SELECT
        has_table_privilege('jerry_runtime', 'public.jerry_security_audit', 'SELECT') AS security_read,
        has_table_privilege('jerry_runtime', 'public.jerry_security_audit', 'INSERT') AS security_insert,
        has_table_privilege('jerry_runtime', 'public.jerry_security_audit', 'UPDATE') AS security_update,
        has_table_privilege('jerry_runtime', 'public.jerry_security_audit', 'DELETE') AS security_delete,
        has_table_privilege('jerry_runtime', 'public.jerry_security_audit', 'TRUNCATE') AS security_truncate,
        has_table_privilege('jerry_runtime', 'public.jerry_security_approval_audit', 'SELECT') AS approval_read,
        has_table_privilege('jerry_runtime', 'public.jerry_security_approval_audit', 'INSERT') AS approval_insert,
        has_table_privilege('jerry_runtime', 'public.jerry_security_approval_audit', 'UPDATE') AS approval_update,
        has_table_privilege('jerry_runtime', 'public.jerry_security_approval_audit', 'DELETE') AS approval_delete,
        has_table_privilege('jerry_runtime', 'public.jerry_security_approval_audit', 'TRUNCATE') AS approval_truncate,
        has_table_privilege('jerry_runtime', 'public.jerry_security_legacy_audit_archive', 'SELECT') AS archive_read,
        has_table_privilege('jerry_runtime', 'public.jerry_security_legacy_audit_archive', 'INSERT') AS archive_insert,
        has_table_privilege('jerry_runtime', 'public.jerry_security_legacy_audit_archive', 'UPDATE') AS archive_update,
        has_table_privilege('jerry_runtime', 'public.jerry_security_legacy_audit_archive', 'DELETE') AS archive_delete,
        has_table_privilege('jerry_runtime', 'public.jerry_security_legacy_audit_archive', 'TRUNCATE') AS archive_truncate
    `);
    assert.deepEqual(sharedAuditPrivileges.rows[0], {
      security_read: true, security_insert: true, security_update: false, security_delete: false, security_truncate: false,
      approval_read: true, approval_insert: true, approval_update: false, approval_delete: false, approval_truncate: false,
      archive_read: true, archive_insert: true, archive_update: false, archive_delete: false, archive_truncate: false,
    }, 'Runtime may read and append shared security audit records, but may not rewrite or truncate history.');

    assert.deepEqual(runtimePrivileges.rows[0], {
      can_read_control: true,
      can_insert_control: false,
      can_update_control: false,
      can_delete_control: false,
      can_truncate_control: false,
      can_insert_audit: false,
      can_update_audit: false,
      can_delete_audit: false,
      can_truncate_audit: false,
      can_insert_receipt: true,
      can_lock_control: true,
      can_transition_control: true,
      can_acquire_lease: true,
      can_call_audit_trigger: false,
      functions_have_restricted_owner: true,
      can_create_public_objects: false,
    }, 'Runtime must have only the intended table and controlled-function privileges');

    const runtimeClient = await pool.connect();
    try {
      await runtimeClient.query('BEGIN');
      await runtimeClient.query('SET LOCAL ROLE jerry_runtime');
      await runtimeClient.query('SAVEPOINT direct_control_write_denied');
      await assert.rejects(
        runtimeClient.query("UPDATE jerry_execution_control SET stopped = true WHERE id = 1"),
        /permission denied/i,
      );
      await runtimeClient.query('ROLLBACK TO SAVEPOINT direct_control_write_denied');

      await runtimeClient.query('SAVEPOINT direct_audit_write_denied');
      await assert.rejects(
        runtimeClient.query("INSERT INTO jerry_execution_control_audit(epoch, stopped, actor_uid, reason) VALUES (999999, false, 'runtime', 'unauthorized direct insert')"),
        /permission denied/i,
      );
      await runtimeClient.query('ROLLBACK TO SAVEPOINT direct_audit_write_denied');

      const locked = await runtimeClient.query('SELECT * FROM public.jerry_lock_execution_control()');
      assert.equal(locked.rows[0]?.stopped, true, 'Runtime can use the controlled STOP lock function');

      const transitioned = await runtimeClient.query(
        'SELECT * FROM public.jerry_update_execution_control($1, $2, $3, $4, $5, $6)',
        [false, 'bootstrap-runtime-test', 'bootstrap controlled resume verification', false, true, 1],
      );
      assert.equal(transitioned.rows[0]?.stopped, false);
      assert.equal(Number(transitioned.rows[0]?.epoch), 2);

      const lease = await runtimeClient.query('SELECT * FROM public.jerry_acquire_execution_lease()');
      assert.equal(lease.rows[0]?.stopped, false, 'Runtime lease function admits work only after controlled resume');

      await runtimeClient.query('RESET ROLE');
      const audit = await runtimeClient.query(
        "SELECT actor_uid, reason FROM jerry_execution_control_audit WHERE epoch = 2",
      );
      assert.equal(audit.rows.length, 1, 'Controlled runtime transition must be audited by the trigger');
      assert.equal(audit.rows[0].actor_uid, 'bootstrap-runtime-test');
      assert.equal(audit.rows[0].reason, 'bootstrap controlled resume verification');
      await runtimeClient.query('ROLLBACK');
    } catch (error) {
      try { await runtimeClient.query('ROLLBACK'); } catch { /* preserve original error */ }
      throw error;
    } finally {
      runtimeClient.release();
    }

    if (expectLegacyRecord) {
      const preserved = await pool.query(
        `SELECT u.uid, w.state_json
         FROM users u JOIN workspaces w ON w.user_id = u.id
         WHERE u.uid = $1`,
        ['legacy-bootstrap-user'],
      );
      assert.equal(preserved.rowCount, 1, 'Existing user/workspace data must survive migration');
      assert.equal(preserved.rows[0].state_json.preserved, true);
    }
  });
}

try {
  for (const database of databases) {
    await admin.query(`CREATE DATABASE "${database}"`);
  }

  // Fresh install: the runner must bootstrap the entire schema.
  runMigrations(databases[0]);
  await verifyDatabase(databases[0], false);
  runMigrations(databases[0]);
  await verifyDatabase(databases[0], false);

  // Existing baseline: preserve pre-existing owner and workspace data.
  await withDatabase(databases[1], async (pool) => {
    await pool.query(baselineSql);
    await seedLegacyRecord(pool);
  });
  runMigrations(databases[1]);
  await verifyDatabase(databases[1], true);
  runMigrations(databases[1]);
  await verifyDatabase(databases[1], true);

  // Partial history: resume after a subset of numbered migrations is recorded.
  await applyPartialHistory(databases[2]);
  runMigrations(databases[2]);
  await verifyDatabase(databases[2], true);
  runMigrations(databases[2]);
  await verifyDatabase(databases[2], true);

  process.stdout.write(
    `PASS: fresh, existing-data, and partial-history databases; ${migrationFiles.length} migrations; repeat runs idempotent; ${duplicatePrefixGroups} duplicate-prefix groups audited.\n`,
  );
} finally {
  for (const database of databases) {
    await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
  }

  if (addedRuntimeMembership) await admin.query(`REVOKE jerry_runtime FROM "${testRoleOwner}"`).catch(() => undefined);
  if (addedOwnerMembership) await admin.query(`REVOKE jerry_execution_control_owner FROM "${testRoleOwner}"`).catch(() => undefined);
  if (createdRuntimeRole) await admin.query('DROP ROLE IF EXISTS jerry_runtime');
  if (createdControlOwnerRole) await admin.query('DROP ROLE IF EXISTS jerry_execution_control_owner');
  await admin.end();
}
