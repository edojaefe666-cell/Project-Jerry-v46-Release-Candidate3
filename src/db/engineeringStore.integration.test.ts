import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createPool, db } from './index.ts';
import { eq, inArray } from 'drizzle-orm';
import { engineeringWorkItems, users } from './schema.ts';
import {
  createDurableEngineeringProject,
  listDurableEngineeringProjects,
  createDurableEngineeringWorkItem,
  listDurableEngineeringWorkItems,
  setDurableWorkDependencies,
  setDurableWorkStatus,
  listDurableEngineeringAudit,
  requiresDurableEngineeringApproval,
} from './engineeringStore.ts';
import { requestEngineeringTaskApproval, releaseEngineeringTaskWithApproval } from './engineeringApprovalStore.ts';
import { decideSharedApproval } from './approvalStore.ts';
import { recordDurableEngineeringWorkspaceObject, getDurableEngineeringWorkspaceObject, buildDurableEngineeringCheckpoint, recordDurableEngineeringCheckpoint, listDurableEngineeringCheckpoints } from './engineeringStore.ts';

const enabled = process.env.JERRY_ENGINEERING_TEST_DATABASE === '1';
const disposable = /test|tenant/i.test(process.env.SQL_DB_NAME ?? '');

test('external communications, production changes and financial actions require owner approval', () => {
  for (const title of [
    'Email customer about the proposal',
    'Publish the production release',
    'Transfer funds to supplier',
    'Delete the customer account',
    'Sign the supplier contract',
  ]) {
    assert.equal(requiresDurableEngineeringApproval(title, 'Prepare the requested work.'), true, title);
  }
  assert.equal(requiresDurableEngineeringApproval('Research market demand', 'Collect public pricing evidence.'), false);
  assert.equal(requiresDurableEngineeringApproval('Write a draft report', 'Prepare a private analysis.'), false);
  assert.equal(requiresDurableEngineeringApproval('Research market demand', 'Collect evidence.', true), true);
});

test('durable engineering store persists owner-scoped projects, work, dependencies and audit', {
  skip: !enabled
    ? 'Set JERRY_ENGINEERING_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Engineering store integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  const pool = createPool();
  const ownerUid = 'engineering-store-test-' + randomUUID();
  const ownerEmail = ownerUid + '@example.invalid';
  const otherUid = 'engineering-store-other-' + randomUUID();
  const otherEmail = otherUid + '@example.invalid';

  try {
    const project = await createDurableEngineeringProject(ownerUid, ownerEmail, {
      name: 'Durable engineering test',
      kind: 'new',
      description: 'Verify PostgreSQL engineering persistence and isolation.',
    });
    assert.equal((await listDurableEngineeringProjects(ownerUid, ownerEmail)).length, 1);
    assert.equal((await listDurableEngineeringProjects(otherUid, otherEmail)).length, 0);

    const workspaceBytes = Buffer.from('Jerry private workspace checkpoint test');
    const workspaceSha256 = createHash('sha256').update(workspaceBytes).digest('hex');
    const workspacePrefix = `owners/${createHash('sha256').update(ownerUid, 'utf8').digest('hex')}/engineering/${project.id}/workspace/`;
    const workspaceObject = await recordDurableEngineeringWorkspaceObject(ownerUid, ownerEmail, project.id, {
      relativePath: 'docs/overview.txt', objectKey: workspacePrefix + randomUUID(),
      contentType: 'text/plain', byteSize: workspaceBytes.length, sha256: workspaceSha256,
    });
    assert.equal(workspaceObject.relativePath, 'docs/overview.txt');
    const retrievedWorkspaceObject = await getDurableEngineeringWorkspaceObject(ownerUid, ownerEmail, project.id, workspaceObject.id);
    assert.equal(retrievedWorkspaceObject?.objectKey, workspaceObject.objectKey);
    await assert.rejects(
      recordDurableEngineeringWorkspaceObject(ownerUid, ownerEmail, project.id, {
        relativePath: '../outside.txt', objectKey: workspacePrefix + randomUUID(),
        contentType: 'text/plain', byteSize: workspaceBytes.length, sha256: workspaceSha256,
      }),
      /metadata is invalid/i,
    );
    await assert.rejects(
      getDurableEngineeringWorkspaceObject(otherUid, otherEmail, project.id, workspaceObject.id),
      /project not found/i,
    );
    const checkpointDraft = await buildDurableEngineeringCheckpoint(ownerUid, ownerEmail, project.id, 'Initial test snapshot');
    assert.equal(checkpointDraft.manifest.objects.length, 1);
    assert.equal(checkpointDraft.totalBytes, workspaceBytes.length);
    const checkpoint = await recordDurableEngineeringCheckpoint(ownerUid, ownerEmail, project.id, checkpointDraft);
    assert.equal(checkpoint.manifestSha256, checkpointDraft.manifestSha256);
    assert.equal((await listDurableEngineeringCheckpoints(ownerUid, ownerEmail, project.id)).length, 1);
    const tamperedCheckpoint = {
      ...checkpointDraft,
      manifest: { ...checkpointDraft.manifest, createdAt: new Date(Date.now() + 60_000).toISOString() },
    };
    await assert.rejects(
      recordDurableEngineeringCheckpoint(ownerUid, ownerEmail, project.id, tamperedCheckpoint),
      /integrity validation failed/i,
    );
    await assert.rejects(
      recordDurableEngineeringWorkspaceObject(ownerUid, ownerEmail, project.id, {
        relativePath: 'docs\\\\..\\\\outside.txt', objectKey: workspacePrefix + randomUUID(),
        contentType: 'text/plain', byteSize: workspaceBytes.length, sha256: workspaceSha256,
      }),
      /metadata is invalid/i,
    );

    const first = await createDurableEngineeringWorkItem(ownerUid, ownerEmail, project.id, {
      title: 'Research the target market',
      description: 'Collect cited demand and competitor evidence.',
      agentRole: 'research',
    });
    const approval = await createDurableEngineeringWorkItem(ownerUid, ownerEmail, project.id, {
      title: 'Transfer funds to supplier',
      description: 'Prepare a supplier payment for owner review.',
      agentRole: 'research',
    });
    assert.equal(first.status, 'queued');
    assert.equal(approval.status, 'awaiting_approval');
    assert.equal(approval.approvalRequired, true);

    const releaseTask = await createDurableEngineeringWorkItem(ownerUid, ownerEmail, project.id, {
      title: 'Publish production release',
      description: 'Prepare the release and wait for explicit owner authorization.',
      agentRole: 'devops',
    });
    const scopedApproval = await requestEngineeringTaskApproval(ownerUid, ownerEmail, releaseTask.id);
    assert.equal(scopedApproval.action, 'high_impact_change');
    assert.equal(scopedApproval.scope?.workItemId, releaseTask.id);
    assert.equal(scopedApproval.scope?.projectId, project.id);
    assert.ok(await decideSharedApproval(scopedApproval.id, 'approved', ownerUid));
    await assert.rejects(
      releaseEngineeringTaskWithApproval(otherUid, otherEmail, releaseTask.id, scopedApproval.id),
      /not awaiting this exact owner approval/i,
    );
    await assert.rejects(
      releaseEngineeringTaskWithApproval(ownerUid, ownerEmail, approval.id, scopedApproval.id),
      /not awaiting this exact owner approval/i,
    );
    const released = await releaseEngineeringTaskWithApproval(ownerUid, ownerEmail, releaseTask.id, scopedApproval.id);
    assert.equal(released.status, 'queued');
    await assert.rejects(
      releaseEngineeringTaskWithApproval(ownerUid, ownerEmail, releaseTask.id, scopedApproval.id),
      /not awaiting this exact owner approval/i,
    );

    const editedTask = await createDurableEngineeringWorkItem(ownerUid, ownerEmail, project.id, {
      title: 'Publish approved website release',
      description: 'Publish only the reviewed build.',
      agentRole: 'devops',
    });
    const contentBoundApproval = await requestEngineeringTaskApproval(ownerUid, ownerEmail, editedTask.id);
    assert.ok(await decideSharedApproval(contentBoundApproval.id, 'approved', ownerUid));
    await db.update(engineeringWorkItems).set({ title: 'Publish a different release' })
      .where(eq(engineeringWorkItems.id, editedTask.id));
    await assert.rejects(
      releaseEngineeringTaskWithApproval(ownerUid, ownerEmail, editedTask.id, contentBoundApproval.id),
      /fresh, approved, unused authorization/i,
    );

    await setDurableWorkDependencies(ownerUid, ownerEmail, approval.id, [first.id]);
    const items = await listDurableEngineeringWorkItems(ownerUid, ownerEmail, project.id);
    assert.deepEqual(items.find(item => item.id === approval.id)?.dependencies, [first.id]);
    await assert.rejects(
      setDurableWorkDependencies(ownerUid, ownerEmail, first.id, [approval.id]),
      /cycle/i,
    );
    await assert.rejects(
      setDurableWorkStatus(ownerUid, ownerEmail, approval.id, 'queued'),
      /separate owner approval/i,
    );
    // Simulate a worker interruption after a previously approval-gated task.
    // The owner dashboard must not turn that interrupted task back into work.
    await db.update(engineeringWorkItems).set({ status: 'interrupted' })
      .where(eq(engineeringWorkItems.id, approval.id));
    await assert.rejects(
      setDurableWorkStatus(ownerUid, ownerEmail, approval.id, 'queued'),
      /fresh owner approval/i,
    );

    const retryApproval = await requestEngineeringTaskApproval(ownerUid, ownerEmail, approval.id);
    assert.ok(await decideSharedApproval(retryApproval.id, 'approved', ownerUid));
    const reauthorized = await releaseEngineeringTaskWithApproval(ownerUid, ownerEmail, approval.id, retryApproval.id);
    assert.equal(reauthorized.status, 'queued');

    const paused = await setDurableWorkStatus(ownerUid, ownerEmail, first.id, 'paused');
    assert.equal(paused.status, 'paused');
    const queued = await setDurableWorkStatus(ownerUid, ownerEmail, first.id, 'queued');
    assert.equal(queued.status, 'queued');

    const otherProjects = await listDurableEngineeringProjects(otherUid, otherEmail);
    assert.equal(otherProjects.some(item => item.id === project.id), false);
    const audit = await listDurableEngineeringAudit(ownerUid, ownerEmail, project.id);
    assert.ok(audit.some(item => item.event === 'project.created'));
    assert.ok(audit.some(item => item.event === 'work_item.dependencies_changed'));
    assert.ok(audit.some(item => item.event === 'work_item.state_changed'));
    assert.ok(audit.some(item => item.event === 'workspace.object_uploaded'));
    assert.ok(audit.some(item => item.event === 'checkpoint.created'));
  } finally {
    // Remove only the two randomly named test owners. The engineering schema
    // cascades their project, work-item, dependency and audit test records.
    await db.delete(users).where(inArray(users.uid, [ownerUid, otherUid]));
    await pool.end();
  }
});
