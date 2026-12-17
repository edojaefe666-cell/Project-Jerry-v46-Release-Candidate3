import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { createPendingSponsorship, listPendingSponsorships, SponsorshipIdempotencyConflictError } from './sponsorshipStore.ts';
import { verifySharedSecurityAudit } from './approvalStore.ts';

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
    // The second sequential integration test closes the shared module-level pool.
  }
});


test('pending sponsorship service fences STOP and atomically audits owner-scoped creation', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Sponsorship service integration requires a disposable PostgreSQL database.');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `sponsorship-service-owner-${suffix}`;
  const otherUid = `sponsorship-service-other-${suffix}`;
  let ownerId: number | undefined;
  let otherId: number | undefined;
  const initial = await pool.query('SELECT stopped FROM jerry_execution_control WHERE id=1');
  assert.equal(typeof initial.rows[0]?.stopped, 'boolean', 'Shared STOP fixture must exist.');
  const originalStopped = initial.rows[0].stopped as boolean;
  try {
    const owner = await pool.query(
      'INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id',
      [ownerUid, `${ownerUid}@example.invalid`],
    );
    ownerId = Number(owner.rows[0].id);
    const other = await pool.query(
      'INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id',
      [otherUid, `${otherUid}@example.invalid`],
    );
    otherId = Number(other.rows[0].id);
    const evidenceId = `sponsorship-service-evidence-${suffix}`;
    await pool.query(
      'INSERT INTO storage_objects(id,user_id,object_key,content_type,file_name,byte_size) VALUES($1,$2,$3,$4,$5,$6)',
      [evidenceId, ownerId, `private/${evidenceId}`, 'application/pdf', 'offer.pdf', 2048],
    );

    await pool.query(
      "UPDATE jerry_execution_control SET stopped=false,epoch=epoch+1,reason='disposable sponsorship service fixture',updated_by='test-fixture',updated_at=now() WHERE id=1",
    );
    const input = {
      ownerUid,
      sponsorName: 'Sponsor One',
      amount: '1250',
      currencyCode: 'usd',
      purpose: 'Support product research and testing',
      terms: { deliverable: 'research report', durationDays: 30 },
      evidenceObjectId: evidenceId,
      idempotencyKey: 'service-idempotency-1',
    };
    const created = await createPendingSponsorship(input, pool);
    assert.equal(created.replayed, false);
    assert.equal(created.sponsorship.amount, '1250.0000');
    assert.equal(created.sponsorship.currencyCode, 'USD');
    assert.equal(created.sponsorship.status, 'pending');

    const replay = await createPendingSponsorship(input, pool);
    assert.equal(replay.replayed, true);
    assert.equal(replay.sponsorship.id, created.sponsorship.id);

    await assert.rejects(
      createPendingSponsorship({ ...input, amount: '1300' }, pool),
      SponsorshipIdempotencyConflictError,
    );

    const listed = await listPendingSponsorships(ownerUid, pool);
    assert.equal(listed.items.length, 1);
    assert.equal(listed.totalsByCurrency.length, 1);
    assert.deepEqual(listed.totalsByCurrency[0], { currencyCode: 'USD', pendingAmount: '1250.0000' });
    assert.equal((await listPendingSponsorships(otherUid, pool)).items.length, 0);

    const audit = await pool.query(
      "SELECT count(*)::int AS count FROM jerry_security_audit WHERE owner_uid=$1 AND event='sponsorship.pending_submission.created'",
      [ownerUid],
    );
    assert.equal(audit.rows[0].count, 1, 'Only the first committed creation should append an audit event.');
    assert.deepEqual(await verifySharedSecurityAudit(ownerUid), { valid: true, count: 1 });

    await pool.query(
      "UPDATE jerry_execution_control SET stopped=true,epoch=epoch+1,reason='disposable sponsorship STOP fence probe',updated_by='test-fixture',updated_at=now() WHERE id=1",
    );
    await assert.rejects(
      createPendingSponsorship({ ...input, idempotencyKey: 'blocked-while-stopped' }, pool),
      /Emergency STOP is engaged|shared execution control is unavailable/,
    );
    const afterStop = await pool.query(
      'SELECT count(*)::int AS count FROM jerry_sponsorship_submissions WHERE owner_user_id=$1',
      [ownerId],
    );
    assert.equal(afterStop.rows[0].count, 1, 'STOP must block a new sponsorship mutation.');
  } finally {
    await pool.query(
      "UPDATE jerry_execution_control SET stopped=$1,epoch=epoch+1,reason='restore disposable sponsorship service fixture',updated_by='test-fixture',updated_at=now() WHERE id=1",
      [originalStopped],
    );
    if (ownerId !== undefined && otherId !== undefined) {
      await pool.query('DELETE FROM jerry_sponsorship_submissions WHERE owner_user_id = ANY($1::int[])', [[ownerId, otherId]]);
      await pool.query('DELETE FROM storage_objects WHERE user_id = ANY($1::int[])', [[ownerId, otherId]]);
    }
    await pool.query('DELETE FROM users WHERE uid = ANY($1::text[])', [[ownerUid, otherUid]]);
    await pool.end();
  }
});
