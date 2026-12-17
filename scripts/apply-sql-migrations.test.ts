import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { applySqlMigrations } from './apply-sql-migrations.ts';

async function createFixture() {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), 'jerry-migration-runner-'));
  const drizzleDir = path.join(rootDir, 'drizzle');
  await mkdir(drizzleDir);
  const migrationSql = 'SELECT 1;\\n';
  await writeFile(path.join(drizzleDir, '0001_first.sql'), migrationSql, 'utf8');
  const manifest = {
    manifestVersion: 1,
    algorithm: 'SHA-256',
    baselineCommit: 'a'.repeat(40),
    provenanceNote: 'Test fixture only.',
    grandfatheredDuplicatePrefixes: {},
    migrations: [{
      filename: '0001_first.sql',
      sha256: createHash('sha256').update(migrationSql).digest('hex'),
      provenance: 'manifest_managed',
    }],
  };
  await writeFile(path.join(drizzleDir, 'migration-manifest.json'), JSON.stringify(manifest), 'utf8');
  return { rootDir, drizzleDir, migrationSql };
}

test('rejects a corrupted migration manifest before creating a database pool', async () => {
  const fixture = await createFixture();
  let poolFactoryCalls = 0;
  try {
    const manifestPath = path.join(fixture.drizzleDir, 'migration-manifest.json');
    const manifest = JSON.parse(await (await import('node:fs/promises')).readFile(manifestPath, 'utf8'));
    manifest.migrations[0].sha256 = createHash('sha256').update('tampered SQL').digest('hex');
    await writeFile(manifestPath, JSON.stringify(manifest), 'utf8');

    await assert.rejects(
      applySqlMigrations({
        rootDir: fixture.rootDir,
        createPool: () => {
          poolFactoryCalls += 1;
          throw new Error('Database pool must not be created for an invalid manifest.');
        },
      }),
      /manifest is FAIL/,
    );
    assert.equal(poolFactoryCalls, 0, 'database pool factory must remain untouched');
  } finally {
    await rm(fixture.rootDir, { recursive: true, force: true });
  }
});

test('rejects a migration file changed after manifest verification before creating a database pool', async () => {
  const fixture = await createFixture();
  let poolFactoryCalls = 0;
  try {
    await assert.rejects(
      applySqlMigrations({
        rootDir: fixture.rootDir,
        readMigrationFile: async (filePath) => {
          const tamperedSql = 'DROP TABLE users;';
          await writeFile(filePath, tamperedSql, 'utf8');
          return Buffer.from(tamperedSql, 'utf8');
        },
        createPool: () => {
          poolFactoryCalls += 1;
          throw new Error('Database pool must not be created for changed migration bytes.');
        },
      }),
      /changed after manifest verification/,
    );
    assert.equal(poolFactoryCalls, 0, 'database pool factory must remain untouched');
  } finally {
    await rm(fixture.rootDir, { recursive: true, force: true });
  }
});


test('executes only the exact manifest-verified SQL bytes from memory', async () => {
  const fixture = await createFixture();
  const statements: string[] = [];
  let poolCreated = false;
  let poolEnded = false;
  let clientReleased = false;
  try {
    await applySqlMigrations({
      rootDir: fixture.rootDir,
      createPool: () => {
        poolCreated = true;
        return {
          query: async (sql: string) => {
            statements.push(sql);
            return { rowCount: null, rows: [] };
          },
          connect: async () => ({
            query: async (sql: string) => {
              statements.push(sql);
              if (sql.startsWith('SELECT 1 FROM app_sql_migrations')) {
                return { rowCount: 0, rows: [] };
              }
              return { rowCount: null, rows: [] };
            },
            release: () => { clientReleased = true; },
          }),
          end: async () => { poolEnded = true; },
        } as never;
      },
    });

    assert.equal(poolCreated, true);
    assert.equal(poolEnded, true);
    assert.equal(clientReleased, true);
    assert.equal(statements.filter((sql) => sql === fixture.migrationSql).length, 1,
      'the exact verified migration SQL must be executed once');
    assert.equal(statements.some((sql) => sql.includes('DROP TABLE')), false);
    assert.ok(statements.includes("SELECT pg_advisory_xact_lock(hashtext('project-jerry-sql-migrations'))"));
    assert.ok(statements.some((sql) => sql.startsWith('INSERT INTO app_sql_migrations')));
  } finally {
    await rm(fixture.rootDir, { recursive: true, force: true });
  }
});
