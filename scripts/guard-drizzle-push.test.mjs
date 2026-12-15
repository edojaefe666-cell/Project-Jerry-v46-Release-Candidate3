import assert from 'node:assert/strict';
import test from 'node:test';
import { validateDrizzlePushEnvironment } from './guard-drizzle-push.mjs';

const approved = {
  NODE_ENV: 'test',
  JERRY_ALLOW_DRIZZLE_PUSH: '1',
  SQL_DB_NAME: 'jerry_tenant_test',
};

test('allows explicit forced schema push only for an approved disposable database', () => {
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

test('rejects a malformed database URL without printing credentials', () => {
  assert.throws(() => validateDrizzlePushEnvironment({
    NODE_ENV: 'test',
    JERRY_ALLOW_DRIZZLE_PUSH: '1',
    DATABASE_URL: 'not-a-valid-url-with-secret',
  }), /Database URL is invalid/);
});

test('extracts and validates the database name from a connection URL', () => {
  assert.deepEqual(validateDrizzlePushEnvironment({
    NODE_ENV: 'test',
    JERRY_ALLOW_DRIZZLE_PUSH: '1',
    MIGRATION_DATABASE_URL: 'postgresql://user:password@localhost/jerry_ci_42?sslmode=disable',
  }), { databaseName: 'jerry_ci_42' });
});
