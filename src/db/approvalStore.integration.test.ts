import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import {
  createSharedApproval, decideSharedApproval, reserveSharedApproval,
  finalizeSharedApprovalReservation, getSharedApproval, consumeSharedApproval, restoreSharedSecuritySnapshot,
} from './approvalStore.ts';
import { reserveTaskExecutionApproval } from '../lib/taskExecutionApproval.ts';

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
    const directApproval = await createSharedApproval({
      action: 'high_impact_change', summary: 'Stop-gated direct consumption test', ownerUid,
    });
    assert.equal((await decideSharedApproval(directApproval.id, 'approved', ownerUid))?.status, 'approved');

    // The stop latch must serialize with both reservation and direct consumption.
    await pool.query(
      "UPDATE jerry_execution_control SET stopped=true,epoch=epoch+1,reason='approval stop-gate test',updated_by='test-fixture',updated_at=now() WHERE id=1");
    await assert.rejects(
      reserveSharedApproval(approval.id, 'high_impact_change', ownerUid, idA),
      /emergency stop/i,
    );
    await assert.rejects(
      consumeSharedApproval(directApproval.id, 'high_impact_change', ownerUid),
      /emergency stop/i,
    );
    await pool.query(
      "UPDATE jerry_execution_control SET stopped=false,epoch=epoch+1,reason='approval test resumed',updated_by='test-fixture',updated_at=now() WHERE id=1");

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
      await pool.query('DELETE FROM jerry_security_approval_audit WHERE owner_uid=$1', [ownerUid]);
      await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1', [ownerUid]);
    }
    await pool.query(
      "UPDATE jerry_execution_control SET stopped=$1,epoch=epoch+1,reason='approval test fixture cleanup',updated_by='test-fixture',updated_at=now() WHERE id=1", [originalStopped]);
    await pool.end();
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
    const restore = await createSharedApproval({action:'high_impact_change',summary:'Authorize security backup restore',ownerUid,scope:{operation:'security_backup_restore'}});
    assert.equal((await decideSharedApproval(restore.id,'approved',ownerUid))?.status,'approved');
    const pending = await createSharedApproval({action:'high_impact_change',summary:'Pending action must be invalidated',ownerUid});
    const approved = await createSharedApproval({action:'high_impact_change',summary:'Approved action must be invalidated',ownerUid});
    assert.equal((await decideSharedApproval(approved.id,'approved',ownerUid))?.status,'approved');
    await restoreSharedSecuritySnapshot({version:1,approvals:[
      {id:ids[0],action:'high_impact_change',summary:'Historical approved action',status:'approved',createdAt:new Date().toISOString()},
      {id:ids[1],action:'high_impact_change',summary:'Historical pending action',status:'pending',createdAt:new Date().toISOString()},
    ],contacts:[{id:ids[2],name:'Test Contact',email:'test@example.invalid',purpose:'Restore test',status:'active',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}],audit:[]},ownerUid,restore.id);
    const rows = await pool.query('SELECT id,status,consumed_at FROM jerry_security_approvals WHERE owner_uid=$1',[ownerUid]);
    const byId = new Map(rows.rows.map(row=>[row.id,row]));
    assert.equal(byId.get(restore.id)?.consumed_at !== null,true);
    assert.equal(byId.get(pending.id)?.status,'rejected');
    assert.equal(byId.get(approved.id)?.consumed_at !== null,true);
    assert.equal(byId.get(ids[0])?.consumed_at !== null,true,'Imported approved authority must be inert.');
    assert.equal(byId.get(ids[1])?.status,'rejected','Imported pending authority must not become actionable.');
    const contacts=await pool.query('SELECT id FROM jerry_security_approved_contacts WHERE owner_uid=$1',[ownerUid]);
    assert.equal(contacts.rows.length,1);
    const audit=await pool.query('SELECT event FROM jerry_security_audit WHERE owner_uid=$1',[ownerUid]);
    assert.ok(audit.rows.some(row=>row.event==='security.backup.restored'));
  } finally {
    await pool.query('DELETE FROM jerry_security_approval_audit WHERE owner_uid=$1',[ownerUid]);
    await pool.query('DELETE FROM jerry_security_audit WHERE owner_uid=$1',[ownerUid]);
    await pool.query('DELETE FROM jerry_security_legacy_audit_archive WHERE owner_uid=$1',[ownerUid]);
    await pool.query('DELETE FROM jerry_security_approved_contacts WHERE owner_uid=$1',[ownerUid]);
    await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1',[ownerUid]);
    await pool.end();
  }
});


test('task-scoped approval reservation enforces the exact canonical scope in PostgreSQL', {
  skip: process.env.JERRY_JOURNAL_TEST_DATABASE !== '1'
    ? 'Requires disposable PostgreSQL test database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Task approval integration requires a disposable PostgreSQL database.');
  const pool = createPool();
  const ownerUid = `task-approval-${randomUUID()}`;
  const reservationId = randomUUID();
  let approvalId = '';
  const control = await pool.query('SELECT stopped FROM jerry_execution_control WHERE id=1');
  if (typeof control.rows[0]?.stopped !== 'boolean') throw new Error('Shared execution control fixture is missing.');
  const originalStopped = control.rows[0].stopped as boolean;
  const expectedScope = {
    kind: 'jerry_task_execution',
    ownerUid,
    taskId: randomUUID(),
    tenantId: randomUUID(),
    taskDefinitionSha256: 'a'.repeat(64),
    action: 'confidential_external_share',
    payloadSha256: 'b'.repeat(64),
    allowedScopes: ['email.send'],
    maxUsdMinor: null,
  };
  try {
    await pool.query(
      "UPDATE jerry_execution_control SET stopped=false,epoch=epoch+1,reason='task approval test fixture enabled',updated_by='test-fixture',updated_at=now() WHERE id=1");
    const created = await createSharedApproval({
      action: 'confidential_external_share',
      summary: 'Exact task execution approval integration test',
      ownerUid,
      scope: expectedScope,
    });
    approvalId = created.id;
    assert.equal((await decideSharedApproval(created.id, 'approved', ownerUid))?.status, 'approved');

    const reserved = await reserveTaskExecutionApproval({
      approvalId: created.id, reservationId, ownerUid,
      action: 'confidential_external_share', expectedScope,
    });
    assert.equal(reserved?.reservationId, reservationId);
    assert.equal(reserved?.scopeHash, created.scopeHash);

    const changedPayloadScope = { ...expectedScope, payloadSha256: 'c'.repeat(64) };
    assert.equal(await reserveTaskExecutionApproval({
      approvalId: created.id, reservationId: randomUUID(), ownerUid,
      action: 'confidential_external_share', expectedScope: changedPayloadScope,
    }), null, 'A different payload digest must not reserve this approval.');
    assert.equal(await reserveTaskExecutionApproval({
      approvalId: created.id, reservationId: randomUUID(), ownerUid: 'different-owner',
      action: 'confidential_external_share', expectedScope,
    }), null, 'A different owner must not reserve this approval.');

    const recovered = await reserveTaskExecutionApproval({
      approvalId: created.id, reservationId, ownerUid,
      action: 'confidential_external_share', expectedScope,
    });
    assert.equal(recovered?.reservationId, reservationId,
      'The exact reservation ID must be recoverable without changing its scope.');
    const consumed = await finalizeSharedApprovalReservation(created.id, ownerUid, reservationId);
    assert.ok(consumed?.consumedAt);
    assert.equal(await reserveTaskExecutionApproval({
      approvalId: created.id, reservationId, ownerUid,
      action: 'confidential_external_share', expectedScope,
    }), null, 'A consumed task approval must never be reserved again.');
  } finally {
    if (approvalId) {
      await pool.query('DELETE FROM jerry_security_approval_audit WHERE owner_uid=$1', [ownerUid]);
      await pool.query('DELETE FROM jerry_security_approvals WHERE owner_uid=$1', [ownerUid]);
    }
    await pool.query(
      "UPDATE jerry_execution_control SET stopped=$1,epoch=epoch+1,reason='task approval test fixture cleanup',updated_by='test-fixture',updated_at=now() WHERE id=1",
      [originalStopped],
    );
    await pool.end();
  }
});
