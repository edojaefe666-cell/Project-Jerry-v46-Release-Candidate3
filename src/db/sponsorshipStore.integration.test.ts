import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';

test('pending sponsorship persistence enforces owner-bound evidence and idempotency', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Sponsorship persistence integration requires a disposable PostgreSQL database.');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerAUid = `sponsorship-owner-a-${suffix}`;
  const ownerBUid = `sponsorship-owner-b-${suffix}`;
  let ownerAId: number | undefined;
  let ownerBId: number | undefined;
  try {
    const ownerA = await pool.query(
      'INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id',
      [ownerAUid, `${ownerAUid}@example.invalid`],
    );
    ownerAId = Number(ownerA.rows[0].id);
    const ownerB = await pool.query(
      'INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id',
      [ownerBUid, `${ownerBUid}@example.invalid`],
    );
    ownerBId = Number(ownerB.rows[0].id);

    const evidenceA = `sponsorship-evidence-a-${suffix}`;
    const evidenceB = `sponsorship-evidence-b-${suffix}`;
    for (const [id, ownerId] of [[evidenceA, ownerAId], [evidenceB, ownerBId]] as const) {
      await pool.query(
        'INSERT INTO storage_objects(id,user_id,object_key,content_type,file_name,byte_size) VALUES($1,$2,$3,$4,$5,$6)',
        [id, ownerId, `private/${id}`, 'application/pdf', 'offer.pdf', 1024],
      );
    }

    const insert = `INSERT INTO jerry_sponsorship_submissions
      (id,owner_user_id,sponsor_name,amount,currency_code,purpose,terms_json,evidence_object_id,status,idempotency_key)
      VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,'pending',$9)`;
    await pool.query(insert, [
      randomUUID(), ownerAId, 'Sponsor A', '2500.0000', 'USD',
      'Research and development support', JSON.stringify({ deliverable: 'research report' }),
      evidenceA, 'submission-key-1',
    ]);

    await assert.rejects(
      pool.query(insert, [
        randomUUID(), ownerAId, 'Sponsor A duplicate', '100.0000', 'USD',
        'Duplicate idempotency request', JSON.stringify({}), evidenceA, 'submission-key-1',
      ]),
      (error: any) => error?.code === '23505',
      'An owner cannot reuse an idempotency key for a second sponsorship submission.',
    );

    await assert.rejects(
      pool.query(insert, [
        randomUUID(), ownerBId, 'Forged evidence owner', '100.0000', 'USD',
        'Attempt to attach another owner evidence', JSON.stringify({}), evidenceA, 'submission-key-1',
      ]),
      (error: any) => error?.code === '23503',
      'A submission cannot reference evidence owned by another user.',
    );

    await pool.query(insert, [
      randomUUID(), ownerBId, 'Sponsor B', '2500.0000', 'USD',
      'Independent owner submission', JSON.stringify({}), evidenceB, 'submission-key-1',
    ]);

    await assert.rejects(
      pool.query(
        "UPDATE jerry_sponsorship_submissions SET status='pledged' WHERE owner_user_id=$1",
        [ownerAId],
      ),
      (error: any) => error?.code === '23514',
      'This first persistence stage must not permit pledge or settlement status writes.',
    );

    const totals = await pool.query(
      'SELECT owner_user_id,status,sum(amount)::text AS amount FROM jerry_sponsorship_submissions GROUP BY owner_user_id,status ORDER BY owner_user_id',
    );
    assert.equal(totals.rows.length, 2);
    assert.ok(totals.rows.every((row: any) => row.status === 'pending' && row.amount === '2500.0000'));

    await assert.rejects(
      pool.query('DELETE FROM storage_objects WHERE id=$1', [evidenceA]),
      (error: any) => error?.code === '23503',
      'Evidence referenced by a sponsorship record must not be silently deleted.',
    );
  } finally {
    if (ownerAId !== undefined && ownerBId !== undefined) {
      await pool.query(
        'DELETE FROM jerry_sponsorship_submissions WHERE owner_user_id = ANY($1::int[])',
        [[ownerAId, ownerBId]],
      );
      await pool.query(
        'DELETE FROM storage_objects WHERE user_id = ANY($1::int[])',
        [[ownerAId, ownerBId]],
      );
    }
    await pool.query('DELETE FROM users WHERE uid = ANY($1::text[])', [[ownerAUid, ownerBUid]]);
    await pool.end();
  }
});
