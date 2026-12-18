import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateDrizzlePushEnvironment } from './guard-drizzle-push.mjs';

const approved = {
  NODE_ENV: 'test',
  JERRY_ALLOW_DRIZZLE_PUSH: '1',
  SQL_HOST: '127.0.0.1',
  SQL_DB_NAME: 'jerry_tenant_test',
};

test('allows explicit forced schema push only for an approved disposable loopback database', () => {
  assert.deepEqual(validateDrizzlePushEnvironment(approved), { databaseName: 'jerry_tenant_test' });
});

test('rejects missing test mode', () => {
  assert.throws(() => validateDrizzlePushEnvironment({ ...approved, NODE_ENV: 'production' }), /NODE_ENV=test/);
});

test('rejects missing explicit opt-in', () => {
  assert.throws(() => validateDrizzlePushEnvironment({ ...approved, JERRY_ALLOW_DRIZZLE_PUSH: undefined }), /JERRY_ALLOW_DRIZZLE_PUSH=1/);
});

test('rejects production and unrecognized database names', () => {
  assert.throws(() => validateDrizzlePushEnvironment({ ...approved, SQL_DB_NAME: 'jerry_production' }), /not on the disposable-test allowlist/);
});

test('rejects non-loopback SQL hosts even when the database name is allowlisted', () => {
  assert.throws(() => validateDrizzlePushEnvironment({
    ...approved,
    SQL_HOST: 'db.example.invalid',
  }), /host must be loopback/);
});

test('rejects a malformed database URL without printing credentials', () => {
  assert.throws(() => validateDrizzlePushEnvironment({
    NODE_ENV: 'test',
    JERRY_ALLOW_DRIZZLE_PUSH: '1',
    DATABASE_URL: 'not-a-valid-url-with-secret',
  }), /Database URL is invalid/);
});

test('extracts and validates the database name from a loopback PostgreSQL URL', () => {
  assert.deepEqual(validateDrizzlePushEnvironment({
    NODE_ENV: 'test',
    JERRY_ALLOW_DRIZZLE_PUSH: '1',
    MIGRATION_DATABASE_URL: 'postgresql://user:password@localhost/jerry_ci_42?sslmode=disable',
  }), { databaseName: 'jerry_ci_42' });
});

test('rejects PostgreSQL URL query parameters that could override the validated target', () => {
  assert.throws(() => validateDrizzlePushEnvironment({
    NODE_ENV: 'test',
    JERRY_ALLOW_DRIZZLE_PUSH: '1',
    MIGRATION_DATABASE_URL: 'postgresql://user:password@localhost/jerry_ci_42?host=remote.example.invalid',
  }), /query parameters are not permitted/);
});

test('rejects target override parameters even alongside the bootstrap SSL exception', () => {
  assert.throws(() => validateDrizzlePushEnvironment({
    NODE_ENV: 'test',
    JERRY_ALLOW_DRIZZLE_PUSH: '1',
    MIGRATION_DATABASE_URL: 'postgresql://user:password@localhost/jerry_ci_42?sslmode=disable&host=remote.example.invalid',
  }), /query parameters are not permitted/);
});

test('rejects duplicate sslmode values', () => {
  assert.throws(() => validateDrizzlePushEnvironment({
    NODE_ENV: 'test',
    JERRY_ALLOW_DRIZZLE_PUSH: '1',
    MIGRATION_DATABASE_URL: 'postgresql://user:password@localhost/jerry_ci_42?sslmode=disable&sslmode=disable',
  }), /query parameters are not permitted/);
});

test('rejects a remote PostgreSQL URL even when its database name is allowlisted', () => {
  assert.throws(() => validateDrizzlePushEnvironment({
    NODE_ENV: 'test',
    JERRY_ALLOW_DRIZZLE_PUSH: '1',
    MIGRATION_DATABASE_URL: 'postgresql://user:password@db.example.invalid/jerry_ci_42',
  }), /host must be loopback/);
});

test('rejects non-PostgreSQL connection URL schemes', () => {
  assert.throws(() => validateDrizzlePushEnvironment({
    NODE_ENV: 'test',
    JERRY_ALLOW_DRIZZLE_PUSH: '1',
    DATABASE_URL: 'https://localhost/jerry_ci_42',
  }), /must use PostgreSQL/);
});

test('CLI invocation fails closed when test opt-in is absent', () => {
  const scriptPath = fileURLToPath(new URL('./guard-drizzle-push.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [scriptPath], {
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'production', JERRY_ALLOW_DRIZZLE_PUSH: '', SQL_HOST: '127.0.0.1', SQL_DB_NAME: 'jerry_production' },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /DRIZZLE PUSH BLOCKED/);
});
