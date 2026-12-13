import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { inspectMigrationLedger } from './inspect-sql-migration-ledger.ts';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'jerry-ledger-inspector-'));
  await mkdir(path.join(root, 'drizzle'));
  const names = ['0001_first.sql', '0002_second.sql'];
  for (const name of names) await writeFile(path.join(root, 'drizzle', name), 'SELECT 1;\n');
  const manifest = {
    manifestVersion: 1, algorithm: 'SHA-256', baselineCommit: 'a'.repeat(40),
    provenanceNote: 'Fixture only.', grandfatheredDuplicatePrefixes: {},
    migrations: names.map((filename) => ({ filename, sha256: hash('SELECT 1;\n'), provenance: 'manifest_managed' })),
  };
  await writeFile(path.join(root, 'drizzle', 'migration-manifest.json'), JSON.stringify(manifest));
  return { root, names };
}
function fakePool(rows: Array<Record<string, unknown>>, exists = true) {
  const calls: string[] = [];
  const pool = {
    connect: async () => ({
      query: async (sql: string) => {
        calls.push(sql);
        if (sql.includes('to_regclass')) return { rows: [{ ledger_table: exists ? 'app_sql_migrations' : null }] };
        if (sql.includes('SELECT migration_name')) return { rows };
        return { rows: [] };
      },
      release: () => { calls.push('RELEASE'); },
    }),
  };
  return { pool, calls };
}
test('reconciles matching ledger rows without writes', async () => {
  const f = await fixture();
  try {
    const db = fakePool(f.names.map((migration_name) => ({ migration_name, applied_at: new Date() })));
    const report = await inspectMigrationLedger({ pool: db.pool, rootDir: f.root });
    assert.equal(report.status, 'PASS');
    assert.equal(report.ledgerEntryCount, 2);
    assert.ok(db.calls.includes('BEGIN READ ONLY'));
    assert.ok(db.calls.includes('COMMIT'));
    assert.ok(db.calls.every((sql) => !/^\s*(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|GRANT|REVOKE)\b/i.test(sql)));
    assert.equal(db.calls.at(-1), 'RELEASE');
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
test('reports repository migrations absent from ledger as warnings', async () => {
  const f = await fixture();
  try {
    const db = fakePool([{ migration_name: f.names[0] }]);
    const report = await inspectMigrationLedger({ pool: db.pool, rootDir: f.root });
    assert.equal(report.status, 'WARN');
    assert.deepEqual(report.repositoryNotRecorded, [f.names[1]]);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
test('fails when ledger references a file absent from repository', async () => {
  const f = await fixture();
  try {
    const db = fakePool([{ migration_name: f.names[0] }, { migration_name: '0009_removed.sql' }]);
    const report = await inspectMigrationLedger({ pool: db.pool, rootDir: f.root });
    assert.equal(report.status, 'FAIL');
    assert.deepEqual(report.ledgerWithoutRepositoryFile, ['0009_removed.sql']);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
test('fails closed when the ledger table is absent without creating it', async () => {
  const f = await fixture();
  try {
    const db = fakePool([], false);
    const report = await inspectMigrationLedger({ pool: db.pool, rootDir: f.root });
    assert.equal(report.status, 'FAIL');
    assert.equal(report.ledgerPresent, false);
    assert.ok(!db.calls.some((sql) => /CREATE TABLE/i.test(sql)));
    assert.ok(db.calls.includes('ROLLBACK'));
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
test('rejects invalid ledger migration names', async () => {
  const f = await fixture();
  try {
    const db = fakePool([{ migration_name: '../escape.sql' }]);
    const report = await inspectMigrationLedger({ pool: db.pool, rootDir: f.root });
    assert.equal(report.status, 'FAIL');
    assert.ok(report.findings.some((item) => item.code === 'LEDGER_NAME_INVALID'));
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
