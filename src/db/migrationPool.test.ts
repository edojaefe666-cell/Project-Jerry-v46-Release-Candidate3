import assert from 'node:assert/strict';
import test from 'node:test';
import { validateTestMigrationTarget } from './migrationPool.ts';

const base = {
  NODE_ENV: 'test',
  JERRY_TEST_DATABASE_SSL: 'disable',
};

test('accepts loopback disposable PostgreSQL URL targets', () => {
  assert.doesNotThrow(() => validateTestMigrationTarget({
    ...base,
    MIGRATION_DATABASE_URL: 'postgresql://jerry_test:secret@127.0.0.1:5432/jerry_bootstrap_empty_123',
  }));
});

test('accepts loopback discrete PG environment targets', () => {
  assert.doesNotThrow(() => validateTestMigrationTarget({
    ...base,
    PGHOST: 'localhost',
    PGDATABASE: 'jerry_test',
  }));
});

test('rejects remote PostgreSQL URLs even when database name is disposable', () => {
  assert.throws(
    () => validateTestMigrationTarget({
      ...base,
      MIGRATION_DATABASE_URL: 'postgresql://user:secret@db.example.com/jerry_test',
    }),
    /loopback database host/,
  );
});

test('rejects remote DATABASE_URL when no migration URL is supplied', () => {
  assert.throws(
    () => validateTestMigrationTarget({
      ...base,
      DATABASE_URL: 'postgresql://user:secret@10.0.0.8/jerry_bootstrap_123',
    }),
    /loopback database host/,
  );
});

test('rejects non-disposable database names on loopback', () => {
  assert.throws(
    () => validateTestMigrationTarget({
      ...base,
      MIGRATION_DATABASE_URL: 'postgresql://user:secret@localhost/production',
    }),
    /disposable database name/,
  );
});

test('rejects non-PostgreSQL URL schemes', () => {
  assert.throws(
    () => validateTestMigrationTarget({
      ...base,
      MIGRATION_DATABASE_URL: 'https://localhost/jerry_test',
    }),
    /must use PostgreSQL/,
  );
});

test('does not impose test-target restrictions outside test mode', () => {
  assert.doesNotThrow(() => validateTestMigrationTarget({
    NODE_ENV: 'production',
    MIGRATION_DATABASE_URL: 'postgresql://migration:secret@db.example.com/jerry_core',
  }));
});

test('accepts local DATABASE_URL in validated test mode', () => {
  assert.doesNotThrow(() => validateTestMigrationTarget({
    ...base,
    DATABASE_URL: 'postgresql://user:secret@localhost/jerry_ci',
  }));
});

test('accepts IPv6 loopback disposable database URLs', () => {
  assert.doesNotThrow(() => validateTestMigrationTarget({
    ...base,
    MIGRATION_DATABASE_URL: 'postgresql://user:secret@[::1]/jerry_test',
  }));
});

test('accepts a safe loopback target without an additional SSL environment flag', () => {
  assert.doesNotThrow(() => validateTestMigrationTarget({
    NODE_ENV: 'test',
    PGHOST: '127.0.0.1',
    PGDATABASE: 'jerry_test',
  }));
});

test('rejects URL query parameters that could override the validated target', () => {
  assert.throws(
    () => validateTestMigrationTarget({
      ...base,
      MIGRATION_DATABASE_URL: 'postgresql://user:secret@localhost/jerry_test?host=remote.example.com',
    }),
    /query parameters are not permitted/,
  );
});

test('accepts the bootstrap workflow sslmode=disable URL parameter', () => {
  assert.doesNotThrow(() => validateTestMigrationTarget({
    ...base,
    MIGRATION_DATABASE_URL: 'postgresql://user:secret@localhost/jerry_test?sslmode=disable',
  }));
});

test('rejects test migration URL target overrides alongside sslmode', () => {
  assert.throws(
    () => validateTestMigrationTarget({
      ...base,
      MIGRATION_DATABASE_URL: 'postgresql://user:secret@localhost/jerry_test?sslmode=disable&host=remote.example.com',
    }),
    /query parameters are not permitted/,
  );
});
