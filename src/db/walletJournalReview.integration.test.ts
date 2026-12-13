import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';

test('wallet journal review audit enforces owner binding, uniqueness and immutability', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database with SQL migrations applied.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Review integration requires a disposable PostgreSQL database name containing test/tenant.');
  const pool = new Pool({ host: process.env.SQL_HOST, user: process.env.SQL_USER, password: process.env.SQL_PASSWORD, database: process.env.SQL_DB_NAME, max: 2, connectionTimeoutMillis: 10000 });
  const client = await pool.connect();
  const suffix = randomUUID();
  const uidA = 'journal-review-a-' + suffix;
  const uidB = 'journal-review-b-' + suffix;
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const users = await client.query(
      'INSERT INTO users (uid, email) VALUES ($1, $2), ($3, $4) RETURNING id, uid',
      [uidA, uidA + '@example.invalid', uidB, uidB + '@example.invalid'],
    );
    const userA = users.rows.find((row: any) => row.uid === uidA);
    const userB = users.rows.find((row: any) => row.uid === uidB);
    assert.ok(userA && userB);
    const outbox = await client.query(
      `INSERT INTO wallet_journal_outbox (user_id, event_key, tx_ref, payload_json, status, attempts, available_at)
       VALUES ($1, $2, 'review-fixture-a', '{}'::jsonb, 'pending', 5, now()),
              ($3, $4, 'review-fixture-b', '{}'::jsonb, 'pending', 7, now())
       RETURNING id, user_id`,
      [userA.id, 'review-a-' + suffix, userB.id, 'review-b-' + suffix],
    );
    const eventA = outbox.rows.find((row: any) => Number(row.user_id) === Number(userA.id));
    const eventB = outbox.rows.find((row: any) => Number(row.user_id) === Number(userB.id));
    assert.ok(eventA && eventB);

    const crossOwner = await client.query(
      `INSERT INTO wallet_journal_outbox_reviews (user_id, outbox_id, reviewed_by_uid)
       SELECT u.id, o.id, u.uid FROM users u
       JOIN wallet_journal_outbox o ON o.user_id = u.id
       WHERE u.uid = $1 AND o.id = $2 AND o.status <> 'processed' AND o.attempts >= 5
       ON CONFLICT (user_id, outbox_id) DO NOTHING RETURNING id`,
      [uidA, eventB.id],
    );
    assert.equal(crossOwner.rowCount, 0, 'owner A must not acknowledge owner B event');

    // Even a direct SQL insert that pairs owner A's event with owner B's UID
    // must fail at the database constraint, independently of application SQL.
    await client.query('SAVEPOINT reviewer_owner_mismatch');
    await assert.rejects(
      client.query(
        `INSERT INTO wallet_journal_outbox_reviews (user_id, outbox_id, reviewed_by_uid)
         VALUES ($1, $2, $3)`,
        [userA.id, eventA.id, uidB],
      ),
      /foreign key constraint/i,
    );
    await client.query('ROLLBACK TO SAVEPOINT reviewer_owner_mismatch');

    const acknowledged = await client.query(
      `INSERT INTO wallet_journal_outbox_reviews (user_id, outbox_id, reviewed_by_uid)
       SELECT u.id, o.id, u.uid FROM users u
       JOIN wallet_journal_outbox o ON o.user_id = u.id
       WHERE u.uid = $1 AND o.id = $2 AND o.status <> 'processed' AND o.attempts >= 5
       ON CONFLICT (user_id, outbox_id) DO NOTHING RETURNING id`,
      [uidA, eventA.id],
    );
    assert.equal(acknowledged.rowCount, 1);
    const duplicate = await client.query(
      `INSERT INTO wallet_journal_outbox_reviews (user_id, outbox_id, reviewed_by_uid)
       SELECT u.id, o.id, u.uid FROM users u
       JOIN wallet_journal_outbox o ON o.user_id = u.id
       WHERE u.uid = $1 AND o.id = $2 AND o.status <> 'processed' AND o.attempts >= 5
       ON CONFLICT (user_id, outbox_id) DO NOTHING RETURNING id`,
      [uidA, eventA.id],
    );
    assert.equal(duplicate.rowCount, 0, 'repeated acknowledgement must not create duplicate audit rows');

    const savepointUpdate = await client.query('SAVEPOINT immutable_update');
    assert.ok(savepointUpdate);
    await assert.rejects(
      client.query('UPDATE wallet_journal_outbox_reviews SET reviewed_by_uid = $1 WHERE outbox_id = $2', ['tampered', eventA.id]),
      /append-only/i,
    );
    await client.query('ROLLBACK TO SAVEPOINT immutable_update');
    await client.query('SAVEPOINT immutable_delete');
    await assert.rejects(
      client.query('DELETE FROM wallet_journal_outbox_reviews WHERE outbox_id = $1', [eventA.id]),
      /append-only/i,
    );
    await client.query('ROLLBACK TO SAVEPOINT immutable_delete');

    const ownerRows = await client.query(
      `SELECT r.outbox_id FROM wallet_journal_outbox_reviews r
       JOIN users u ON u.id = r.user_id
       WHERE u.uid = $1`,
      [uidA],
    );
    assert.equal(ownerRows.rowCount, 1);
    assert.equal(String(ownerRows.rows[0].outbox_id), String(eventA.id));
  } finally {
    if (transactionOpen) await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});
