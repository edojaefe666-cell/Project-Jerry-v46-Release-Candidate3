import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMigrationPool } from '../src/db/migrationPool.ts';
import { validateMigrationManifest, formatReport } from './verify-sql-migration-manifest.ts';

const here = path.dirname(fileURLToPath(import.meta.url));

export async function applySqlMigrations(options: {
  rootDir?: string;
  createPool?: typeof createMigrationPool;
  readMigrationFile?: (filePath: string) => Promise<Buffer>;
} = {}) {
  const rootDir = path.resolve(options.rootDir ?? path.resolve(here, '..'));
  const migrationDirectory = path.join(rootDir, 'drizzle');

  // Validate the complete migration inventory before creating any database pool.
  const manifestReport = await validateMigrationManifest({ rootDir });
  if (manifestReport.status === 'FAIL' || manifestReport.status === 'ERROR') {
    throw new Error(`Refusing to execute SQL migrations because the manifest is ${manifestReport.status}.\\n${formatReport(manifestReport)}`);
  }
  if (manifestReport.status === 'WARN') console.warn(formatReport(manifestReport));

  // Read and hash the exact SQL bytes that will be executed. Do not re-scan the
  // directory or re-read migration files after opening the database connection.
  const readMigrationFile = options.readMigrationFile ?? ((filePath: string) => fs.readFile(filePath));
  const verifiedFiles: Array<{ name: string; sql: string }> = [];
  for (const entry of manifestReport.checked) {
    const bytes = await readMigrationFile(path.join(migrationDirectory, entry.filename));
    const actualSha256 = createHash('sha256').update(bytes).digest('hex');
    if (actualSha256 !== entry.sha256) {
      throw new Error(`Refusing to execute SQL migrations because ${entry.filename} changed after manifest verification.`);
    }
    verifiedFiles.push({ name: entry.filename, sql: bytes.toString('utf8') });
  }

  const pool = (options.createPool ?? createMigrationPool)();
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS app_sql_migrations (
      migration_name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

    for (const { name, sql } of verifiedFiles) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT pg_advisory_xact_lock(hashtext('project-jerry-sql-migrations'))");
        const alreadyApplied = await client.query(
          'SELECT 1 FROM app_sql_migrations WHERE migration_name = $1', [name],
        );
        if (alreadyApplied.rowCount) {
          await client.query('COMMIT');
          continue;
        }
        await client.query(sql);
        await client.query('INSERT INTO app_sql_migrations (migration_name) VALUES ($1)', [name]);
        await client.query('COMMIT');
        console.log(`Applied SQL migration: ${name}`);
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch { /* retain migration error */ }
        throw error;
      } finally {
        client.release();
      }
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await applySqlMigrations();
}
