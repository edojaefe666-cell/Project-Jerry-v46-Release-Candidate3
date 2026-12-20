import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveOwnerIdentity, type OwnerIdentityQueryable } from './ownerIdentity.ts';

function queryable(rows: Array<{ id: number | string }>, capture?: (sql: string, values?: unknown[]) => void): OwnerIdentityQueryable {
  return {
    async query(sql, values) {
      capture?.(sql, values);
      return { rows };
    },
  };
}

test('owner identity resolves only the authenticated Firebase UID to one internal user ID', async () => {
  let observedSql = '';
  let observedValues: unknown[] | undefined;
  const resolved = await resolveOwnerIdentity(
    queryable([{ id: '42' }], (sql, values) => { observedSql = sql; observedValues = values; }),
    '  firebase-owner-uid  ',
  );
  assert.deepEqual(resolved, { ownerUid: 'firebase-owner-uid', userId: 42 });
  assert.match(observedSql, /SELECT id FROM users WHERE uid = \$1 LIMIT 2/);
  assert.deepEqual(observedValues, ['firebase-owner-uid']);
});

test('owner identity rejects missing, malformed, unknown and ambiguous identities', async () => {
  const empty = queryable([]);
  await assert.rejects(resolveOwnerIdentity(empty, ''), /authenticated owner UID/i);
  await assert.rejects(resolveOwnerIdentity(empty, '   '), /authenticated owner UID/i);
  await assert.rejects(resolveOwnerIdentity(empty, 'bad\u0000uid'), /authenticated owner UID/i);
  await assert.rejects(resolveOwnerIdentity(empty, 'x'.repeat(257)), /authenticated owner UID/i);
  await assert.rejects(resolveOwnerIdentity(empty, 'unknown-owner'), /does not resolve to exactly one/i);
  await assert.rejects(
    resolveOwnerIdentity(queryable([{ id: 41 }, { id: 42 }]), 'ambiguous-owner'),
    /does not resolve to exactly one/i,
  );
});

test('owner identity rejects invalid internal database IDs', async () => {
  for (const id of [0, -1, 'not-a-number', Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(
      resolveOwnerIdentity(queryable([{ id }]), 'valid-owner'),
      /invalid internal owner ID/i,
    );
  }
});
