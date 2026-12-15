import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { applySqlMigrations } from './apply-sql-migrations.ts';

test('rejects a corrupted migration manifest before creating a database pool', async () => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), 'jerry-migration-runner-'));
  let poolFactoryCalls = 0;
  try {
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
        sha256: createHash('sha256').update('tampered SQL').digest('hex'),
        provenance: 'manifest_managed',
      }],
    };
    await writeFile(path.join(drizzleDir, 'migration-manifest.json'), JSON.stringify(manifest), 'utf8');

    await assert.rejects(
      applySqlMigrations({
        rootDir,
        createPool: () => {
          poolFactoryCalls += 1;
          throw new Error('Database pool must not be created for an invalid manifest.');
        },
      }),
      /manifest is FAIL/,
    );
    assert.equal(poolFactoryCalls, 0, 'database pool factory must remain untouched');
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
});
