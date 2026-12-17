import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { getOrCreateUser } from './users.ts';
import { saveResearchMemoryEntryForUser, searchMemoryForUser } from './memoryStore.ts';
import type { MemoryEntry } from '../lib/types.ts';

const enabled = process.env.JERRY_RESEARCH_MEMORY_TEST_DATABASE === '1';
const disposable = /test|tenant/i.test(process.env.SQL_DB_NAME ?? '');

function makeEntry(
  id: string,
  content = '{"recordType":"research_evidence_review","claims":[]}',
  createdAt = '2026-11-29T20:00:00.000Z',
): MemoryEntry {
  return {
    id,
    category: 'lesson',
    area: 'knowledge_experience',
    title: 'Research review: concurrency test',
    content,
    outcome: 'correction',
    tags: ['research', 'evidence-review', 'phase-6'],
    createdAt,
  };
}

test('PostgreSQL research memory is immutable, idempotent under concurrency and owner-scoped', {
  skip: !enabled
    ? 'Set JERRY_RESEARCH_MEMORY_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Research memory integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_DB_NAME);
  const pool = createPool();
  const ownerUid = 'research-memory-owner-' + randomUUID();
  const otherUid = 'research-memory-other-' + randomUUID();
  const ownerEmail = ownerUid + '@example.invalid';
  const otherEmail = otherUid + '@example.invalid';
  const id = 'research-' + randomUUID();
  const olderId = 'research-' + randomUUID();
  let ownerId: number | undefined;
  let otherId: number | undefined;
  try {
    const [owner, other] = await Promise.all([
      getOrCreateUser(ownerUid, ownerEmail),
      getOrCreateUser(otherUid, otherEmail),
    ]);
    ownerId = owner.id;
    otherId = other.id;
    const entry = makeEntry(id);

    const concurrent = await Promise.all(Array.from({ length: 8 }, () =>
      saveResearchMemoryEntryForUser(ownerUid, ownerEmail, entry),
    ));
    assert.equal(concurrent.length, 8);
    assert.ok(concurrent.every(record => record.id === id && record.content === entry.content));

    await saveResearchMemoryEntryForUser(
      ownerUid,
      ownerEmail,
      makeEntry(olderId, undefined, '2026-11-28T20:00:00.000Z'),
    );

    const rows = await pool.query(
      'SELECT id,title,content,tags FROM memory_entries WHERE user_id=$1 AND id=$2',
      [owner.id, id],
    );
    assert.equal(rows.rowCount, 1, 'Concurrent retries must create exactly one durable row.');
    assert.equal(rows.rows[0].content, entry.content);

    await assert.rejects(
      saveResearchMemoryEntryForUser(ownerUid, ownerEmail, makeEntry(id, '{"altered":true}')),
      /replay does not match/i,
      'A same-owner replay with changed content must be rejected.',
    );
    await assert.rejects(
      saveResearchMemoryEntryForUser(otherUid, otherEmail, entry),
      /already owned by another workspace/i,
      'A different owner must not claim an existing research identity.',
    );

    const visibleToOwner = await searchMemoryForUser(ownerUid, ownerEmail, {
      query: 'concurrency test',
      area: 'knowledge_experience',
      category: 'lesson',
    });
    assert.ok(visibleToOwner.some(record => record.id === id));
    assert.ok(visibleToOwner.some(record => record.id === olderId));

    const firstPage = await searchMemoryForUser(ownerUid, ownerEmail, {
      query: 'concurrency test',
      limit: 1,
    });
    assert.equal(firstPage.length, 1);
    const secondPage = await searchMemoryForUser(ownerUid, ownerEmail, {
      query: 'concurrency test',
      limit: 1,
      before: { createdAt: firstPage[0].createdAt, id: firstPage[0].id },
    });
    assert.equal(secondPage.length, 1);
    assert.notEqual(secondPage[0].id, firstPage[0].id);
    assert.ok(
      new Date(secondPage[0].createdAt).getTime() <= new Date(firstPage[0].createdAt).getTime(),
      'Cursor pagination must continue in stable descending timestamp order.',
    );
    const visibleToOther = await searchMemoryForUser(otherUid, otherEmail, { query: 'concurrency test' });
    assert.equal(visibleToOther.some(record => record.id === id), false,
      'Memory search must not reveal another owner\'s research record.');
    assert.notEqual(otherId, ownerId);
  } finally {
    if (ownerId !== undefined) await pool.query(
      'DELETE FROM memory_entries WHERE user_id=$1 AND id = ANY($2::text[])',
      [ownerId, [id, olderId]],
    );
    if (ownerId !== undefined) await pool.query('DELETE FROM users WHERE id=$1 AND uid=$2', [ownerId, ownerUid]);
    if (otherId !== undefined) await pool.query('DELETE FROM users WHERE id=$1 AND uid=$2', [otherId, otherUid]);
    await pool.end();
  }
});
