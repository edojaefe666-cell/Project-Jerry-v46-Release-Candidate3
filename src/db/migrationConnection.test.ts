import test from 'node:test';
import assert from 'node:assert/strict';
import { isSqlMigrationFilename, resolveMigrationDatabaseUrl } from './migrationConnection.ts';

test('production requires a separate migration URL', () => {
  assert.throws(
    () => resolveMigrationDatabaseUrl({ NODE_ENV: 'production' }),
    /MIGRATION_DATABASE_URL must be set/,
  );
});

test('rejects pooled Neon migration endpoints', () => {
  assert.throws(
    () => resolveMigrationDatabaseUrl({
      NODE_ENV: 'production',
      MIGRATION_DATABASE_URL: 'postgresql://user:pass@ep-example-pooler.region.aws.neon.tech/db?sslmode=require',
    }),
    /direct database endpoint/,
  );
});

test('rejects migration URLs that explicitly permit plaintext or TLS downgrade', () => {
  for (const sslmode of ['disable', 'allow', 'prefer']) {
    assert.throws(
      () => resolveMigrationDatabaseUrl({
        NODE_ENV: 'production',
        MIGRATION_DATABASE_URL: `postgresql://user:pass@ep-example.region.aws.neon.tech/db?sslmode=${sslmode}`,
      }),
      /sslmode must require TLS/,
    );
  }
});

test('rejects non-PostgreSQL migration URLs', () => {
  assert.throws(
    () => resolveMigrationDatabaseUrl({ NODE_ENV: 'production', MIGRATION_DATABASE_URL: 'https://example.com/db' }),
    /PostgreSQL protocol/,
  );
});

test('accepts a valid direct migration endpoint', () => {
  const url = 'postgresql://user:pass@ep-example.region.aws.neon.tech/db?sslmode=require';
  assert.equal(
    resolveMigrationDatabaseUrl({ NODE_ENV: 'production', MIGRATION_DATABASE_URL: url }),
    url,
  );
});

test('allows local and test environments to use the existing runtime pool fallback', () => {
  assert.equal(resolveMigrationDatabaseUrl({ NODE_ENV: 'test' }), undefined);
  assert.equal(resolveMigrationDatabaseUrl({ NODE_ENV: 'development' }), undefined);
});

test('matches only four-digit SQL migration filenames', () => {
  assert.equal(isSqlMigrationFilename('0023_pnl_memory_snapshot.sql'), true);
  assert.equal(isSqlMigrationFilename('0001_schema.sql'), true);
  assert.equal(isSqlMigrationFilename('23_pnl_memory_snapshot.sql'), false);
  assert.equal(isSqlMigrationFilename('0023-pnl-memory-snapshot.sql'), false);
  assert.equal(isSqlMigrationFilename('0023_pnl_memory_snapshot.ts'), false);
  assert.equal(isSqlMigrationFilename('notes0023_pnl_memory_snapshot.sql'), false);
});
