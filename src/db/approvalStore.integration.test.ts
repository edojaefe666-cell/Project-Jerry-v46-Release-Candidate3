import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import {
  createSharedApproval, decideSharedApproval, reserveSharedApproval,
  finalizeSharedApprovalReservation, getSharedApproval, restoreSharedSecuritySnapshot,
  auditSharedSecurityEvent, verifySharedSecurityAudit, setSharedContactStatus, createSharedContact,
  appendSharedSecurityAuditInTransaction, consumeSharedApproval, consumeSharedApprovalInTransaction,
  verifySharedSecurityAuditEntries,
} from './approvalStore.ts';

test('shared PostgreSQL approval reservation is single-winner across independent requests', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Approval integration requires a disposable PostgreSQL database name containing test/tenant.');
  const pool = createPool();
  const ownerUid = `approval-race-${randomUUID()}`;
  const idA = randomUUID();
  const idB = randomUUID();
  let approvalId = '';
  const initialControl = await pool.query('SELECT stopped FROM jerry_execution_control WHERE id=1');
  if (typeof initialControl.rows[0]?.stopped !== 'boolean') throw new Error('Shared execution control fixture is missing.');
  const originalStopped = initialControl.rows[0].stopped as boolean;
  try {
    await pool.query(
      "UPDATE jerry_execution_control SET stopped=false,epoch=epoch+1,reason='approval test fixture enabled',updated_by='test-fixture',updated_at=now() WHERE id=1");
    const approval = await createSharedApproval({
      action: 'high_impact_change', summary: 'Cross-instance single-use reservation test', ownerUid,
    });
    approvalId = approval.id;
    assert.equal((await decideSharedApproval(approval.id, 'approved', ownerUid))?.status, 'approved');

    const winners = await Promise.all([
      reserveSharedApproval(approval.id, 'high_impact_change', ownerUid, idA),
      reserveSharedApproval(approval.id, 'high_impact_change', ownerUid, idB),
    ]);
    const winningReservations = winners.filter(Boolean);
    assert.equal(winningReservations.length, 1, 'Only one distinct reservation ID may claim an approval.');
    const winningId = winningReservations[0]!.reservationId!;
    const losingId = winningId === idA ? idB : idA;
    assert.equal(await reserveSharedApproval(approval.id, 'high_impact_change', ownerUid, losingId), null,
      'A competing instance must not steal an active reservation.');

    assert.ok(await reserveSharedApproval(approval.id, 'high_impact_change', ownerUid, winningId),
      'The exact same reservation ID must be recoverable after a crash.');
    const finalized = await finalizeSharedApprovalReservation(approval.id, ownerUid, winningId);
    assert.ok(finalized?.consumedAt);
    assert.equal(await reserveSharedApproval(approval.id, 'high_impact_change', ownerUid, winningId), null,
      'A consumed approval must never be reserved again.');
    assert.ok((await getSharedApproval(approval.id, ownerUid))?.consumedAt);
  } finally {
    if (approvalId) {
      await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1', [ownerUid]);
    }
    await pool.query(
      "UPDATE jerry_execution_control SET stopped=$1,epoch=epoch+1,reason='approval test fixture cleanup',updated_by='test-fixture',updated_at=now() WHERE id=1", [originalStopped]);

  }
});
test('shared backup restore consumes its scoped approval and cannot revive historical authorizations', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1' ? 'Requires disposable PostgreSQL test database.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  const pool = createPool();
  const ownerUid = `security-restore-${randomUUID()}`;
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  try {
    await auditSharedSecurityEvent(ownerUid, 'security.audit.pre_restore_marker', { marker: 'must-survive-restore' });
    const beforeRestoreAudit = await pool.query('SELECT seq,event,entry_hash FROM jerry_security_audit WHERE owner_uid=$1 ORDER BY seq', [ownerUid]);
    assert.equal(beforeRestoreAudit.rows.length, 1);
    const importedAuditEntry = { event: 'backup.imported.untrusted', actorUid: ownerUid, details: { source: 'test-backup' } };
    const restore = await createSharedApproval({action:'high_impact_change',summary:'Authorize security backup restore',ownerUid,scope:{operation:'security_backup_restore'}});
    assert.equal((await decideSharedApproval(restore.id,'approved',ownerUid))?.status,'approved');
    const pending = await createSharedApproval({action:'high_impact_change',summary:'Pending action must be invalidated',ownerUid});
    const approved = await createSharedApproval({action:'high_impact_change',summary:'Approved action must be invalidated',ownerUid});
    assert.equal((await decideSharedApproval(approved.id,'approved',ownerUid))?.status,'approved');
    await restoreSharedSecuritySnapshot({version:1,approvals:[
      {id:ids[0],action:'high_impact_change',summary:'Historical approved action',status:'approved',createdAt:new Date().toISOString()},
      {id:ids[1],action:'high_impact_change',summary:'Historical pending action',status:'pending',createdAt:new Date().toISOString()},
    ],contacts:[{id:ids[2],name:'Test Contact',email:'test@example.invalid',purpose:'Restore test',status:'active',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}],audit:[importedAuditEntry]},ownerUid,restore.id);
    const rows = await pool.query('SELECT id,status,consumed_at FROM jerry_security_approvals WHERE owner_uid=$1',[ownerUid]);
    const byId = new Map(rows.rows.map(row=>[row.id,row]));
    assert.equal(byId.get(restore.id)?.consumed_at !== null,true);
    assert.equal(byId.get(pending.id)?.status,'rejected');
    assert.equal(byId.get(approved.id)?.consumed_at !== null,true);
    assert.equal(byId.get(ids[0])?.consumed_at !== null,true,'Imported approved authority must be inert.');
    assert.equal(byId.get(ids[1])?.status,'rejected','Imported pending authority must not become actionable.');
    const contacts=await pool.query('SELECT id,status FROM jerry_security_approved_contacts WHERE owner_uid=$1',[ownerUid]);
    assert.equal(contacts.rows.length,1);
    assert.equal(contacts.rows[0].status,'revoked','Restored contacts must never regain external-share trust automatically.');
    await assert.rejects(
      setSharedContactStatus(ids[2],'active',ownerUid),
      /fresh approved contact-reactivation authorization is required/,
      'Reactivation without a fresh owner approval must fail closed.',
    );
    const wrongContactApproval=await createSharedApproval({
      action:'high_impact_change',summary:'Approval for a different contact',ownerUid,
      scope:{operation:'approved_contact_reactivation',contactId:randomUUID()},
    });
    assert.equal((await decideSharedApproval(wrongContactApproval.id,'approved',ownerUid))?.status,'approved');
    await assert.rejects(
      setSharedContactStatus(ids[2],'active',ownerUid,wrongContactApproval.id),
      /fresh approved contact-reactivation authorization is required/,
      'An approval scoped to another contact must not authorize this contact.',
    );
    const wrongScopeState=await getSharedApproval(wrongContactApproval.id,ownerUid);
    assert.equal(wrongScopeState?.consumedAt,undefined,'A mismatched approval must remain unconsumed.');
    const contactApproval=await createSharedApproval({
      action:'high_impact_change',summary:'Reauthorize restored external-share contact',ownerUid,
      scope:{operation:'approved_contact_reactivation',contactId:ids[2]},
    });
    assert.equal((await decideSharedApproval(contactApproval.id,'approved',ownerUid))?.status,'approved');
    const reactivated=await setSharedContactStatus(ids[2],'active',ownerUid,contactApproval.id);
    assert.equal(reactivated?.status,'active','A fresh exact-scope owner approval may reactivate the contact.');
    const consumedContactApproval=await getSharedApproval(contactApproval.id,ownerUid);
    assert.ok(consumedContactApproval?.consumedAt,'Contact reactivation must consume its one-time approval.');
    const audit=await pool.query('SELECT seq,event,entry_hash FROM jerry_security_audit WHERE owner_uid=$1 ORDER BY seq',[ownerUid]);
    assert.ok(audit.rows.some(row=>row.event==='security.audit.pre_restore_marker'),
      'Pre-existing audit history must survive restoration.');
    assert.ok(audit.rows.some(row=>row.event==='security.backup.restored'),
      'The restore itself must be appended to the live audit chain.');
    const auditIntegrity = await verifySharedSecurityAudit(ownerUid);
    assert.deepEqual(auditIntegrity, { valid: true, count: audit.rows.length },
      'The preserved live audit chain must remain verifiable after restore.');
    const archived = await pool.query('SELECT source_entry FROM jerry_security_legacy_audit_archive WHERE owner_uid=$1',[ownerUid]);
    assert.ok(archived.rows.some(row=>row.source_entry.event==='backup.imported.untrusted'),
      'Imported backup audit entries must be retained as archived evidence, not inserted into the live chain.');
  } finally {
    await pool.query('DELETE FROM jerry_security_approved_contacts WHERE owner_uid=$1',[ownerUid]);
    await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1',[ownerUid]);

  }
});


test('shared snapshot restore and contact reactivation serialize without restoring external-share trust', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Requires disposable PostgreSQL test database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Contact restore race integration requires a disposable PostgreSQL database.');
  const pool = createPool();
  const ownerUid = `security-contact-race-${randomUUID()}`;
  try {
    const contact = await createSharedContact({
      name: 'Race Test Contact', email: 'race@example.invalid', purpose: 'Restore race test', ownerUid,
    });
    const restoreApproval = await createSharedApproval({
      action: 'high_impact_change', summary: 'Authorize concurrent security restore', ownerUid,
      scope: { operation: 'security_backup_restore' },
    });
    assert.equal((await decideSharedApproval(restoreApproval.id, 'approved', ownerUid))?.status, 'approved');
    const reactivationApproval = await createSharedApproval({
      action: 'high_impact_change', summary: 'Authorize concurrent contact reactivation', ownerUid,
      scope: { operation: 'approved_contact_reactivation', contactId: contact.id },
    });
    assert.equal((await decideSharedApproval(reactivationApproval.id, 'approved', ownerUid))?.status, 'approved');

    const snapshot = {
      version: 1 as const,
      approvals: [],
      contacts: [{
        id: contact.id, name: contact.name, email: contact.email, purpose: contact.purpose,
        status: 'active', createdAt: contact.createdAt, updatedAt: contact.updatedAt,
      }],
      audit: [],
    };
    const outcomes = await Promise.allSettled([
      restoreSharedSecuritySnapshot(snapshot, ownerUid, restoreApproval.id),
      setSharedContactStatus(contact.id, 'active', ownerUid, reactivationApproval.id),
    ]);
    assert.equal(outcomes[0].status, 'fulfilled', 'The approved restore must complete.');
    const finalContact = await pool.query(
      'SELECT status FROM jerry_security_approved_contacts WHERE id=$1 AND owner_uid=$2',
      [contact.id, ownerUid],
    );
    assert.equal(finalContact.rows[0]?.status, 'revoked',
      'Regardless of transaction order, restoration must leave the contact revoked.');
    const finalApproval = await getSharedApproval(reactivationApproval.id, ownerUid);
    assert.ok(finalApproval?.consumedAt,
      'The competing reactivation approval must be consumed or invalidated by the serialized restore.');
  } finally {
    await pool.query('DELETE FROM jerry_security_approved_contacts WHERE owner_uid=$1', [ownerUid]);
    await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1', [ownerUid]);

  }
});

test('shared security audit streams accept appends and reject update, delete, and truncate', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Append-only audit integration requires a disposable PostgreSQL database.');
  const pool = createPool();
  const ownerUid = `audit-append-only-${randomUUID()}`;
  try {
    await auditSharedSecurityEvent(ownerUid, 'security.audit.append_only_test', { accepted: true });
    await createSharedApproval({ action: 'high_impact_change', summary: 'Append-only approval audit fixture', ownerUid });
    await pool.query(
      'INSERT INTO jerry_security_legacy_audit_archive(owner_uid,source_entry) VALUES($1,$2::jsonb)',
      [ownerUid, JSON.stringify({ event: 'archive.append_only_test', actorUid: ownerUid })],
    );

    const tables = [
      'jerry_security_audit',
      'jerry_security_approval_audit',
      'jerry_security_legacy_audit_archive',
    ] as const;
    for (const table of tables) {
      const before = await pool.query(`SELECT count(*)::int AS count FROM public.${table} WHERE owner_uid=$1`, [ownerUid]);
      assert.ok(before.rows[0].count > 0, `${table} must accept legitimate append operations.`);

      await assert.rejects(
        pool.query(`UPDATE public.${table} SET owner_uid=owner_uid WHERE owner_uid=$1`, [ownerUid]),
        /append-only/i,
        `${table} must reject UPDATE.`,
      );
      await assert.rejects(
        pool.query(`DELETE FROM public.${table} WHERE owner_uid=$1`, [ownerUid]),
        /append-only/i,
        `${table} must reject DELETE.`,
      );
      await assert.rejects(
        pool.query(`TRUNCATE TABLE public.${table}`),
        /append-only/i,
        `${table} must reject TRUNCATE.`,
      );

      const after = await pool.query(`SELECT count(*)::int AS count FROM public.${table} WHERE owner_uid=$1`, [ownerUid]);
      assert.equal(after.rows[0].count, before.rows[0].count, `${table} evidence must remain unchanged after rejected mutations.`);
    }
  } finally {
    await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1', [ownerUid]);

  }
});


test('shared security audit writer participates in the caller transaction', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Transaction-scoped audit integration requires a disposable PostgreSQL database.');
  const pool = createPool();
  const ownerUid = `audit-transaction-${randomUUID()}`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await appendSharedSecurityAuditInTransaction(
      client, ownerUid, ownerUid, 'sponsorship.transaction.rollback_probe', { shouldPersist: false },
    );
    await client.query('ROLLBACK');
    const rolledBack = await pool.query(
      'SELECT count(*)::int AS count FROM jerry_security_audit WHERE owner_uid=$1', [ownerUid],
    );
    assert.equal(rolledBack.rows[0].count, 0, 'Audit append must roll back with its caller transaction.');

    await client.query('BEGIN');
    await appendSharedSecurityAuditInTransaction(
      client, ownerUid, ownerUid, 'sponsorship.transaction.created', { shouldPersist: true },
    );
    await appendSharedSecurityAuditInTransaction(
      client, ownerUid, ownerUid, 'sponsorship.transaction.evidence_linked', { evidenceCount: 1 },
    );
    await client.query('COMMIT');
    const integrity = await verifySharedSecurityAudit(ownerUid);
    assert.deepEqual(integrity, { valid: true, count: 2 },
      'Multiple appends in one caller transaction must preserve the canonical hash chain.');
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  } finally {
    client.release();

  }
});


test('transaction-scoped approval consumption commits and rolls back with caller transaction', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Requires disposable PostgreSQL test database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Transaction-scoped approval test requires a disposable PostgreSQL database.');
  const pool = createPool();
  const ownerUid = `approval-transaction-${randomUUID()}`;
  const scope = { operation: 'sponsorship_pledge', submissionId: randomUUID(), termsHash: 'a'.repeat(64) };
  const approval = await createSharedApproval({
    action: 'financial_commitment', summary: 'Authorize exact sponsorship pledge', amountUsd: 125,
    scope: { counterparty: 'Sponsor Counterparty', purpose: 'Sponsorship commitment under exact approved terms', ...scope },
    ownerUid,
  });
  try {
    assert.equal((await decideSharedApproval(approval.id, 'approved', ownerUid))?.status, 'approved');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const mismatch = await consumeSharedApprovalInTransaction(
        client, approval.id, 'financial_commitment', ownerUid,
        { counterparty: 'Different Counterparty', purpose: 'Sponsorship commitment under exact approved terms', ...scope },
      );
      assert.equal(mismatch, null, 'A changed counterparty must not match the approved scope.');
      const consumed = await consumeSharedApprovalInTransaction(
        client, approval.id, 'financial_commitment', ownerUid,
        { counterparty: 'Sponsor Counterparty', purpose: 'Sponsorship commitment under exact approved terms', ...scope },
      );
      assert.ok(consumed?.consumedAt);
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
    assert.equal((await getSharedApproval(approval.id, ownerUid))?.consumedAt, undefined,
      'Rollback must restore the approval to unconsumed state.');

    const committedClient = await pool.connect();
    try {
      await committedClient.query('BEGIN');
      const consumed = await consumeSharedApprovalInTransaction(
        committedClient, approval.id, 'financial_commitment', ownerUid,
        { counterparty: 'Sponsor Counterparty', purpose: 'Sponsorship commitment under exact approved terms', ...scope },
      );
      assert.ok(consumed?.consumedAt);
      await committedClient.query('COMMIT');
    } finally {
      committedClient.release();
    }
    assert.ok((await getSharedApproval(approval.id, ownerUid))?.consumedAt,
      'Commit must persist the one-time approval consumption.');
    const wrongScopeClient = await pool.connect();
    try {
      await wrongScopeClient.query('BEGIN');
      const mismatch = await consumeSharedApprovalInTransaction(
        wrongScopeClient, approval.id, 'financial_commitment', ownerUid,
        { counterparty: 'Different Counterparty', purpose: 'Sponsorship commitment under exact approved terms', ...scope },
      );
      assert.equal(mismatch, null, 'A changed counterparty must not match the approved scope.');
      await wrongScopeClient.query('ROLLBACK');
    } finally {
      wrongScopeClient.release();
    }
  } finally {
    await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1', [ownerUid]);

  }
});


test('standalone approval wrapper refuses financial actions without a caller-owned STOP-fenced transaction', async () => {
  for (const action of ['outgoing_payment', 'bitcoin_transfer', 'purchase', 'subscription', 'contract', 'financial_commitment'] as const) {
    await assert.rejects(
      consumeSharedApproval('approval-id', action, 'owner-uid', {
        recipient: 'counterparty@example.invalid',
        counterparty: 'Sponsor Counterparty',
        purpose: 'Exact approved purpose for regression coverage',
        amount: '125.00',
      }),
      /STOP-fenced domain transaction.*consumeSharedApprovalInTransaction.*Emergency STOP lease/i,
      `${action} must not be consumed through a transaction wrapper that does not acquire the shared STOP lease.`,
    );
  }
});

test('shared security audit verifier detects tampered persisted audit details', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Requires disposable PostgreSQL test database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Audit integrity integration requires a disposable PostgreSQL database name containing test/tenant.');
  const pool = createPool();
  const ownerUid = `audit-integrity-${randomUUID()}`;
  // GitHub Actions provisions a fresh PostgreSQL service container for this job.
  // Keep the uniquely scoped fixture append-only; the disposable service is discarded
  // with the job, so test cleanup must never DELETE immutable audit evidence.
  await auditSharedSecurityEvent(ownerUid, 'security.audit.integrity_fixture', { marker: 'original' });
  assert.deepEqual(await verifySharedSecurityAudit(ownerUid), { valid: true, count: 1 });
  const persisted = await pool.query(
    'SELECT actor_uid AS "actorUid",event,details,created_at AS "createdAt",previous_hash AS "previousHash",entry_hash AS "entryHash" FROM jerry_security_audit WHERE owner_uid=$1 ORDER BY seq',
    [ownerUid],
  );
  const tamperedSnapshot = persisted.rows.map((row) => ({ ...row, details: { marker: 'tampered' } }));
  assert.deepEqual(verifySharedSecurityAuditEntries(tamperedSnapshot), { valid: false, count: 1 },
    'Changing a verification snapshot’s event details must invalidate the cryptographic audit chain.');
  assert.deepEqual(await verifySharedSecurityAudit(ownerUid), { valid: true, count: 1 },
    'The persisted append-only audit evidence must remain untouched and valid.');
});

// approvalStore.ts owns a module-scoped singleton pool shared by every test in this file.
// Close it once after the complete test file, never from an individual test.
after(async () => {
  await createPool().end();
});
