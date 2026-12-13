import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { readFile } from 'node:fs/promises';
import { validateMigrationManifest } from './verify-sql-migration-manifest.ts';

export interface LedgerQueryResult { rows: Array<Record<string, unknown>>; rowCount?: number | null }
export interface LedgerClient {
  query(sql: string): Promise<LedgerQueryResult>;
  release(): void;
}
export interface LedgerPool { connect(): Promise<LedgerClient> }
export interface LedgerFinding { code: string; severity: 'warning' | 'error'; migrationName?: string; message: string }
export interface LedgerReport {
  status: 'PASS' | 'WARN' | 'FAIL' | 'ERROR';
  readOnly: true;
  ledgerPresent: boolean;
  repositoryMigrationCount: number;
  manifestMigrationCount: number;
  ledgerEntryCount: number;
  findings: LedgerFinding[];
  repositoryNotRecorded: string[];
  ledgerWithoutRepositoryFile: string[];
  ledgerNotInManifest: string[];
  manifestNotInRepository: string[];
}

const MIGRATION_NAME = /^\d{4}_[A-Za-z0-9][A-Za-z0-9._-]*\.sql$/;
const finding = (code: string, severity: 'warning' | 'error', message: string, migrationName?: string): LedgerFinding =>
  migrationName ? { code, severity, message, migrationName } : { code, severity, message };

export async function inspectMigrationLedger(options: {
  pool: LedgerPool;
  rootDir?: string;
}): Promise<LedgerReport> {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const manifestReport = await validateMigrationManifest({ rootDir });
  const findings: LedgerFinding[] = [];
  if (manifestReport.status === 'ERROR' || manifestReport.status === 'FAIL') {
    return {
      status: 'ERROR', readOnly: true, ledgerPresent: false,
      repositoryMigrationCount: 0, manifestMigrationCount: manifestReport.migrationCount,
      ledgerEntryCount: 0, findings: [finding('REPOSITORY_MANIFEST_INVALID', 'error',
        'Repository migration manifest validation must succeed before ledger reconciliation.')],
      repositoryNotRecorded: [], ledgerWithoutRepositoryFile: [], ledgerNotInManifest: [], manifestNotInRepository: [],
    };
  }
  const repositoryNames = manifestReport.checked.map((entry) => entry.filename).sort();
  const manifestDocument = JSON.parse(await readFile(path.join(rootDir, 'drizzle', 'migration-manifest.json'), 'utf8')) as { migrations: Array<{ filename: string }> };
  const manifestNames = manifestDocument.migrations.map((entry) => entry.filename).sort();
  const client = await options.pool.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN READ ONLY');
    transactionOpen = true;
    const existence = await client.query("SELECT to_regclass('public.app_sql_migrations') AS ledger_table");
    if (!existence.rows[0]?.ledger_table) {
      findings.push(finding('LEDGER_TABLE_MISSING', 'error',
        'public.app_sql_migrations does not exist; the inspector did not create it.'));
      await client.query('ROLLBACK');
      transactionOpen = false;
      return {
        status: 'FAIL', readOnly: true, ledgerPresent: false,
        repositoryMigrationCount: repositoryNames.length, manifestMigrationCount: manifestNames.length,
        ledgerEntryCount: 0, findings, repositoryNotRecorded: repositoryNames,
        ledgerWithoutRepositoryFile: [], ledgerNotInManifest: [],
        manifestNotInRepository: [],
      };
    }
    const ledger = await client.query(
      'SELECT migration_name, applied_at FROM public.app_sql_migrations ORDER BY migration_name',
    );
    const ledgerNames: string[] = [];
    for (const row of ledger.rows) {
      const name = row.migration_name;
      if (typeof name !== 'string' || !MIGRATION_NAME.test(name)) {
        findings.push(finding('LEDGER_NAME_INVALID', 'error',
          'Ledger contains a migration_name that does not match the numbered SQL migration format.',
          typeof name === 'string' ? name : undefined));
      } else {
        ledgerNames.push(name);
      }
    }
    const repositorySet = new Set(repositoryNames);
    const manifestSet = new Set(manifestNames);
    const ledgerSet = new Set(ledgerNames);
    const repositoryNotRecorded = repositoryNames.filter((name) => !ledgerSet.has(name));
    const ledgerWithoutRepositoryFile = ledgerNames.filter((name) => !repositorySet.has(name));
    const ledgerNotInManifest = ledgerNames.filter((name) => !manifestSet.has(name));
    const manifestNotInRepository = manifestNames.filter((name) => !repositorySet.has(name));
    for (const name of repositoryNotRecorded) findings.push(finding('REPOSITORY_MIGRATION_NOT_RECORDED', 'warning',
      'Repository migration has no matching ledger record; this may be pending and is not proof of failure.', name));
    for (const name of ledgerWithoutRepositoryFile) findings.push(finding('LEDGER_ENTRY_WITHOUT_FILE', 'error',
      'Ledger records a migration whose repository file is absent.', name));
    for (const name of ledgerNotInManifest) findings.push(finding('LEDGER_ENTRY_NOT_IN_MANIFEST', 'error',
      'Ledger records a migration absent from the validated repository manifest.', name));
    for (const name of manifestNotInRepository) findings.push(finding('MANIFEST_ENTRY_WITHOUT_FILE', 'error',
      'Manifest migration is absent from the repository inventory.', name));
    if (manifestReport.status === 'WARN') findings.push(finding('REPOSITORY_PROVENANCE_WARNING', 'warning',
      'Repository manifest contains legacy provenance or grandfathered duplicate-prefix warnings.'));
    await client.query('COMMIT');
    transactionOpen = false;
    const hasErrors = findings.some((item) => item.severity === 'error');
    const hasWarnings = findings.some((item) => item.severity === 'warning');
    return {
      status: hasErrors ? 'FAIL' : hasWarnings ? 'WARN' : 'PASS',
      readOnly: true, ledgerPresent: true,
      repositoryMigrationCount: repositoryNames.length, manifestMigrationCount: manifestNames.length,
      ledgerEntryCount: ledger.rows.length, findings, repositoryNotRecorded,
      ledgerWithoutRepositoryFile, ledgerNotInManifest, manifestNotInRepository,
    };
  } catch (error) {
    if (transactionOpen) {
      try { await client.query('ROLLBACK'); } catch { /* preserve the inspection error */ }
    }
    throw error;
  } finally {
    client.release();
  }
}

export function formatLedgerReport(report: LedgerReport, json = false): string {
  if (json) return JSON.stringify(report, null, 2);
  const lines = [
    '# SQL migration ledger reconciliation',
    '',
    '- Status: **' + report.status + '**',
    '- Read-only transaction: **yes**',
    '- Ledger present: **' + report.ledgerPresent + '**',
    '- Repository migrations: ' + report.repositoryMigrationCount,
    '- Manifest migrations: ' + report.manifestMigrationCount,
    '- Ledger entries: ' + report.ledgerEntryCount,
    '',
    '## Findings',
    '',
  ];
  if (!report.findings.length) lines.push('No discrepancies found.');
  for (const item of report.findings) lines.push('- [' + item.severity.toUpperCase() + '] ' + item.code +
    (item.migrationName ? ' (' + item.migrationName + ')' : '') + ': ' + item.message);
  lines.push('', '## Scope limitation', '',
    'This is a read-only comparison of repository filenames, manifest inventory and ledger names. It does not verify SQL effects, checksums of historically executed bytes, schema equivalence, or production readiness.', '');
  return lines.join('\n');
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('The migration ledger inspector CLI is restricted to NODE_ENV=test.');
  }
  const migrationUrl = process.env.MIGRATION_DATABASE_URL?.trim();
  if (!migrationUrl) throw new Error('MIGRATION_DATABASE_URL must identify a disposable test database.');
  let databaseName: string;
  try { databaseName = decodeURIComponent(new URL(migrationUrl).pathname.replace(/^\\//, '')); }
  catch { throw new Error('MIGRATION_DATABASE_URL must be a valid PostgreSQL URL.'); }
  if (!/^jerry_(?:test|ci|disposable|bootstrap)(?:_|$)/i.test(databaseName)) {
    throw new Error('Refusing ledger inspection: database name does not identify a disposable test database.');
  }
  const pool = new Pool({
    connectionString: migrationUrl,
    ssl: process.env.JERRY_TEST_DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: true },
    max: 3,
    connectionTimeoutMillis: 15000,
  });
  try {
    const report = await inspectMigrationLedger({ pool });
    process.stdout.write(formatLedgerReport(report, process.argv.includes('--format=json')) + '\n');
    if (report.status === 'FAIL' || report.status === 'ERROR') process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
