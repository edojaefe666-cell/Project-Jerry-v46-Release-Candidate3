import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { isAllowedEncryptedMemoryTarget } from '../lib/deviceHttpRequestProof.ts';

const migrationUrl = new URL('../../drizzle/0042_device_http_request_challenges.sql', import.meta.url);

test('device request challenge migration permits only bounded signed device-revocation paths', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  const match = sql.match(/path ~ '([^']+)'/g)?.find((clause) => clause.includes('/api/devices/'));
  assert.ok(match, 'Migration must include a SQL CHECK constraint for signed device revocation.');
  const patternText = match.match(/'([^']+)'/)?.[1];
  assert.ok(patternText, 'Migration revocation constraint must contain a regex.');
  const databasePattern = new RegExp(patternText);

  const validPath = '/api/devices/device_1234567890/revoke';
  assert.equal(databasePattern.test(validPath), true);
  assert.equal(isAllowedEncryptedMemoryTarget('POST', validPath), true);

  for (const invalidPath of [
    '/api/devices/short/revoke',
    '/api/devices/device_1234567890/revoke/extra',
    '/api/devices/device.1234567890/revoke',
    '/api/devices/device_1234567890/restore',
  ]) {
    assert.equal(databasePattern.test(invalidPath), false, invalidPath);
    assert.equal(isAllowedEncryptedMemoryTarget('POST', invalidPath), false, invalidPath);
  }
  assert.equal(isAllowedEncryptedMemoryTarget('GET', validPath), false);
});
