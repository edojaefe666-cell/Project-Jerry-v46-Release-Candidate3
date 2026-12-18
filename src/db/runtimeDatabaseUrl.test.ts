import assert from 'node:assert/strict';
import test from 'node:test';
import { assertSafePostgresConnectionUrl, resolveRuntimeDatabaseUrl } from './runtimeDatabaseUrl.ts';

test('runtime database URL is optional when local SQL settings are used', () => {
  assert.equal(resolveRuntimeDatabaseUrl({}), undefined);
  assert.equal(resolveRuntimeDatabaseUrl({ DATABASE_URL: '  ' }), undefined);
});

test('accepts a plain PostgreSQL URL while TLS is supplied by the Pool config', () => {
  const url = 'postgresql://user:pass@ep-example.region.aws.neon.tech/jerry';
  assert.equal(resolveRuntimeDatabaseUrl({ DATABASE_URL: url }), url);
});

test('accepts non-security application metadata parameters', () => {
  const url = 'postgresql://user:pass@db.example.test/jerry?application_name=jerry-api';
  assert.equal(resolveRuntimeDatabaseUrl({ DATABASE_URL: url }), url);
});

test('rejects SSL parameters that replace the explicit TLS object', () => {
  for (const query of [
    'ssl=0',
    'ssl=false',
    'sslmode=no-verify',
    'sslmode=require',
    'sslcert=/tmp/client.crt',
    'sslkey=/tmp/client.key',
    'sslrootcert=/tmp/root.crt',
    'sslpassword=secret',
    'sslnegotiation=direct',
    'uselibpqcompat=true',
  ]) {
    assert.throws(
      () => resolveRuntimeDatabaseUrl({ DATABASE_URL: `postgresql://user:pass@db.example.test/jerry?${query}` }),
      /connection-string overrides/,
      query,
    );
  }
});

test('rejects query parameters that can replace the URL endpoint or credentials', () => {
  for (const query of ['host=remote.example.test', 'hostaddr=192.0.2.1', 'port=6543', 'dbname=other', 'user=other', 'password=other']) {
    assert.throws(
      () => assertSafePostgresConnectionUrl(`postgresql://user:pass@db.example.test/jerry?${query}`),
      /connection-string overrides/,
      query,
    );
  }
});

test('rejects non-PostgreSQL and malformed URLs', () => {
  assert.throws(() => assertSafePostgresConnectionUrl('not-a-url'), /valid PostgreSQL URL/);
  assert.throws(() => assertSafePostgresConnectionUrl('https://example.test'), /PostgreSQL protocol/);
  assert.throws(() => assertSafePostgresConnectionUrl('file:///tmp/db'), /PostgreSQL protocol/);
});
