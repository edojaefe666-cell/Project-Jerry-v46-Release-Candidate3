import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import { db } from './index.ts';
import {
  engineeringAudit,
  engineeringProjects,
  engineeringWorkDependencies,
  engineeringWorkItems,
  engineeringCheckpoints,
  engineeringWorkspaceObjects,
} from './schema.ts';
import { getOrCreateUser } from './users.ts';

export type DurableProjectKind = 'new' | 'existing';
export type DurableProjectStatus = 'active' | 'paused' | 'archived';
export type DurableWorkStatus = 'queued' | 'running' | 'awaiting_approval' | 'paused' | 'interrupted' | 'verifying' | 'completed' | 'failed' | 'blocked';
export type DurableAgentRole = 'research'|'architect'|'product'|'ux'|'frontend'|'web_developer'|'seo_specialist'|'digital_marketer'|'backend'|'database'|'mobile'|'ai'|'qa'|'security'|'devops'|'documentation'|'maintenance';

const id = () => randomBytes(16).toString('hex');
const now = () => new Date();
const roles = new Set<DurableAgentRole>([
  'research','architect','product','ux','frontend','web_developer','seo_specialist',
  'digital_marketer','backend','database','mobile','ai','qa','security','devops',
  'documentation','maintenance',
]);
const hashOwner = (uid: string) => createHash('sha256').update(uid, 'utf8').digest('hex');

const OWNER_APPROVAL_PATTERN = /(?:deploy|production|purchase|subscription|subscribe|payment|external|delete|remove|erase|purge|migration|credential|account|publish|public release|release|invest|trade|borrow|lend|transfer|send funds|send|email|message|contact|outreach|buy|sell|withdraw|deposit|spend|financial commitment|budget|contract|sign|legal commitment)/i;

/** Conservative classification: external, financial, production and irreversible work must wait for owner approval. */
export function requiresDurableEngineeringApproval(title: string, description: string, explicitApproval = false): boolean {
  return explicitApproval || OWNER_APPROVAL_PATTERN.test(`${title} ${description}`);
}

async function owner(uid: string, email: string) {
  if (typeof uid !== 'string' || uid.trim().length < 1 || uid.length > 256) {
    throw new Error('An authenticated owner is required.');
  }
  const result = await getOrCreateUser(uid, email);
  if (!result) throw new Error('Authenticated owner record could not be resolved.');
  return result;
}

async function audit(tx: Pick<typeof db, 'insert'>, userId: number, projectId: string | null, event: string, details: unknown) {
  await tx.insert(engineeringAudit).values({
    id: id(), userId, projectId, actor: 'owner_or_control_plane', event,
    detailsJson: details as Record<string, unknown>, createdAt: now(),
  });
}

export async function createDurableEngineeringProject(
  uid: string, email: string,
  input: { name: string; kind: DurableProjectKind; description: string },
) {
  const user = await owner(uid, email);
  const name = input.name.trim().replace(/\s+/g, ' ').slice(0, 100);
  const description = input.description.trim().slice(0, 2000);
  if (name.length < 2 || description.length < 8 || !['new', 'existing'].includes(input.kind)) {
    throw new Error('A valid project name, type and meaningful description are required.');
  }
  const projectId = id();
  const workspacePrefix = `owners/${hashOwner(uid)}/engineering/${projectId}/`;
  return db.transaction(async (tx) => {
    const rows = await tx.insert(engineeringProjects).values({
      id: projectId, userId: user.id, name, kind: input.kind,
      description, status: 'active', workspacePrefix,
      createdAt: now(), updatedAt: now(),
    }).returning();
    await audit(tx, user.id, projectId, 'project.created', { name, kind: input.kind });
    return rows[0];
  });
}

export async function listDurableEngineeringProjects(uid: string, email: string) {
  const user = await owner(uid, email);
  return db.select({
    id: engineeringProjects.id, name: engineeringProjects.name,
    kind: engineeringProjects.kind, description: engineeringProjects.description,
    status: engineeringProjects.status, createdAt: engineeringProjects.createdAt,
    updatedAt: engineeringProjects.updatedAt,
  }).from(engineeringProjects)
    .where(eq(engineeringProjects.userId, user.id))
    .orderBy(desc(engineeringProjects.updatedAt))
    .limit(100);
}

export async function createDurableEngineeringWorkItem(
  uid: string, email: string, projectId: string,
  input: { title: string; description: string; agentRole: DurableAgentRole; approvalRequired?: boolean },
) {
  const user = await owner(uid, email);
  const title = input.title.trim().slice(0, 140);
  const description = input.description.trim().slice(0, 1500);
  if (title.length < 3 || description.length < 5 || !roles.has(input.agentRole)) {
    throw new Error('A valid task title, description and specialist role are required.');
  }
  const needsApproval = requiresDurableEngineeringApproval(title, description, input.approvalRequired === true);
  return db.transaction(async (tx) => {
    const project = await tx.select({ id: engineeringProjects.id })
      .from(engineeringProjects)
      .where(and(eq(engineeringProjects.id, projectId), eq(engineeringProjects.userId, user.id)))
      .limit(1);
    if (!project[0]) throw new Error('Engineering project not found.');
    const workItemId = id();
    const rows = await tx.insert(engineeringWorkItems).values({
      id: workItemId, userId: user.id, projectId, title, description,
      agentRole: input.agentRole, status: needsApproval ? 'awaiting_approval' : 'queued',
      approvalRequired: needsApproval, createdAt: now(), updatedAt: now(),
    }).returning();
    await tx.update(engineeringProjects).set({ updatedAt: now() })
      .where(and(eq(engineeringProjects.id, projectId), eq(engineeringProjects.userId, user.id)));
    await audit(tx, user.id, projectId, 'work_item.created', {
      workItemId, agentRole: input.agentRole, approvalRequired: needsApproval,
    });
    return rows[0];
  });
}

export async function listDurableEngineeringWorkItems(uid: string, email: string, projectId: string) {
  const user = await owner(uid, email);
  const project = await db.select({ id: engineeringProjects.id }).from(engineeringProjects)
    .where(and(eq(engineeringProjects.id, projectId), eq(engineeringProjects.userId, user.id))).limit(1);
  if (!project[0]) throw new Error('Engineering project not found.');
  const items = await db.select().from(engineeringWorkItems)
    .where(and(eq(engineeringWorkItems.userId, user.id), eq(engineeringWorkItems.projectId, projectId)))
    .orderBy(desc(engineeringWorkItems.createdAt))
    .limit(500);
  const deps = await db.select().from(engineeringWorkDependencies)
    .where(and(eq(engineeringWorkDependencies.userId, user.id), eq(engineeringWorkDependencies.projectId, projectId)))
    .limit(2501);
  if (deps.length > 2500) throw new Error('Project dependency listing exceeds its safety limit.');
  return items.map(item => ({
    ...item,
    dependencies: deps.filter(dep => dep.workItemId === item.id).map(dep => dep.dependsOnId),
  }));
}

export async function setDurableWorkDependencies(
  uid: string, email: string, workItemId: string, dependencyIds: string[],
) {
  const user = await owner(uid, email);
  if (!Array.isArray(dependencyIds) || dependencyIds.length > 100 ||
      new Set(dependencyIds).size !== dependencyIds.length ||
      dependencyIds.some(id => typeof id !== 'string' || id.length < 1 || id.length > 128)) {
    throw new Error('Dependencies must be an array of at most 100 valid, unique work-item IDs.');
  }
  return db.transaction(async (tx) => {
    const itemRows = await tx.select().from(engineeringWorkItems)
      .where(and(eq(engineeringWorkItems.id, workItemId), eq(engineeringWorkItems.userId, user.id))).limit(1);
    const item = itemRows[0];
    if (!item) throw new Error('Work item not found.');
    // Serialize dependency graph edits per project so concurrent requests cannot
    // each validate against a stale graph and jointly introduce a cycle.
    await tx.execute(sql`SELECT id FROM engineering_projects WHERE id = ${item.projectId} AND user_id = ${user.id} FOR UPDATE`);
    const all = await tx.select().from(engineeringWorkDependencies)
      .where(and(eq(engineeringWorkDependencies.userId, user.id), eq(engineeringWorkDependencies.projectId, item.projectId)))
      .limit(2501);
    if (all.length > 2500) throw new Error('Project dependency graph exceeds its safety limit.');
    const proposed = new Set(dependencyIds);
    const targetRows = dependencyIds.length ? await tx.select({ id: engineeringWorkItems.id, projectId: engineeringWorkItems.projectId })
      .from(engineeringWorkItems)
      .where(and(eq(engineeringWorkItems.userId, user.id), eq(engineeringWorkItems.projectId, item.projectId), inArray(engineeringWorkItems.id, dependencyIds))) : [];
    const existingIds = new Set(targetRows.map(row => row.id));
    for (const dependencyId of dependencyIds) {
      if (dependencyId === workItemId || !existingIds.has(dependencyId)) {
        throw new Error('Dependencies must be different work items in the same owner project.');
      }
    }
    const graph = new Map<string, string[]>();
    for (const edge of all) graph.set(edge.workItemId, [...(graph.get(edge.workItemId) ?? []), edge.dependsOnId]);
    graph.set(workItemId, [...proposed]);
    const reaches = (from: string, target: string, seen = new Set<string>()): boolean => {
      if (from === target) return true;
      if (seen.has(from)) return false;
      seen.add(from);
      return (graph.get(from) ?? []).some(next => reaches(next, target, seen));
    };
    for (const dependencyId of dependencyIds) {
      if (reaches(dependencyId, workItemId)) throw new Error('Work dependencies cannot contain a cycle.');
    }
    await tx.delete(engineeringWorkDependencies).where(eq(engineeringWorkDependencies.workItemId, workItemId));
    if (dependencyIds.length) {
      await tx.insert(engineeringWorkDependencies).values(dependencyIds.map(dependsOnId => ({
        userId: user.id, projectId: item.projectId, workItemId, dependsOnId, createdAt: now(),
      })));
    }
    await audit(tx, user.id, item.projectId, 'work_item.dependencies_changed', { workItemId, dependsOn: dependencyIds });
    return dependencyIds;
  });
}

export async function setDurableWorkStatus(
  uid: string, email: string, workItemId: string,
  status: DurableWorkStatus, verification?: string,
) {
  const user = await owner(uid, email);
  // The dashboard can only queue or pause work. Execution and completion are
  // reserved for trusted workers and independent verification services.
  if (status !== 'queued' && status !== 'paused') {
    throw new Error('Only trusted execution and verification services may set this work status.');
  }
  return db.transaction(async (tx) => {
    const rows = await tx.select().from(engineeringWorkItems)
      .where(and(eq(engineeringWorkItems.id, workItemId), eq(engineeringWorkItems.userId, user.id))).limit(1);
    const item = rows[0];
    if (!item) throw new Error('Work item not found.');
    if (item.status === 'completed' || item.status === 'failed' || item.status === 'blocked') {
      throw new Error('Terminal work items cannot be changed from the owner dashboard.');
    }
    if (item.status === 'awaiting_approval' && status === 'queued') {
      throw new Error('Pending work requires a separate owner approval decision.');
    }
    // An approval-required task must never be re-queued by the dashboard after
    // interruption or pause. Only a separate trusted approval workflow may
    // release it, with a fresh owner decision bound to this exact work item.
    if (item.approvalRequired && status === 'queued' && item.status !== 'queued') {
      throw new Error('Approval-required work cannot be re-queued without a fresh owner approval.');
    }
    const ownerTransitionAllowed =
      item.status === status ||
      (item.status === 'queued' && status === 'paused') ||
      ((item.status === 'paused' || item.status === 'interrupted') && status === 'queued');
    if (!ownerTransitionAllowed) {
      throw new Error('The owner dashboard cannot change worker-managed execution transitions.');
    }
    const updated = await tx.update(engineeringWorkItems).set({ status, updatedAt: now() })
      .where(and(eq(engineeringWorkItems.id, workItemId), eq(engineeringWorkItems.userId, user.id))).returning();
    await audit(tx, user.id, item.projectId, 'work_item.state_changed', {
      workItemId, from: item.status, to: status,
    });
    return updated[0];
  });
}


export interface DurableWorkspaceObjectInput {
  relativePath: string;
  objectKey: string;
  contentType: string;
  byteSize: number;
  sha256: string;
}

export async function recordDurableEngineeringWorkspaceObject(
  uid: string, email: string, projectId: string, input: DurableWorkspaceObjectInput,
) {
  const user = await owner(uid, email);
  const relativePath = input.relativePath.trim();
  const segments = relativePath.split('/');
  const workspacePrefix = `owners/${hashOwner(uid)}/engineering/${projectId}/workspace/`;
  const objectKeySuffix = input.objectKey.startsWith(workspacePrefix) ? input.objectKey.slice(workspacePrefix.length) : '';
  if (!relativePath || relativePath.length > 1024 || relativePath.startsWith('/') ||
      relativePath.includes('\\') || /[\x00-\x1f\x7f]/.test(relativePath) ||
      segments.some(segment => !segment || segment === '.' || segment === '..') ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(objectKeySuffix) ||
      !Number.isSafeInteger(input.byteSize) || input.byteSize < 1 || input.byteSize > 512 * 1024 ||
      !/^[a-f0-9]{64}$/.test(input.sha256)) {
    throw new Error('Engineering workspace file metadata is invalid.');
  }
  return db.transaction(async tx => {
    const project = await tx.select({ id: engineeringProjects.id }).from(engineeringProjects)
      .where(and(eq(engineeringProjects.id, projectId), eq(engineeringProjects.userId, user.id)))
      .limit(1).for('update');
    if (!project[0]) throw new Error('Engineering project not found.');
    const existing = await tx.select({
      count: sql<number>`count(*)::int`,
      totalBytes: sql<number>`coalesce(sum(${engineeringWorkspaceObjects.byteSize}),0)::bigint`,
      currentBytes: sql<number>`coalesce(max(${engineeringWorkspaceObjects.byteSize}) FILTER (WHERE ${engineeringWorkspaceObjects.relativePath} = ${relativePath}),0)::bigint`,
    }).from(engineeringWorkspaceObjects)
      .where(and(eq(engineeringWorkspaceObjects.userId, user.id), eq(engineeringWorkspaceObjects.projectId, projectId)));
    const count = Number(existing[0]?.count ?? 0);
    const totalBytes = Number(existing[0]?.totalBytes ?? 0);
    const currentBytes = Number(existing[0]?.currentBytes ?? 0);
    if (count >= 500 && currentBytes === 0) throw new Error('Workspace is limited to 500 files per project.');
    if (!Number.isSafeInteger(totalBytes) || totalBytes - currentBytes + input.byteSize > 50 * 1024 * 1024) {
      throw new Error('Workspace exceeds the 50 MiB project storage limit.');
    }
    const rows = await tx.insert(engineeringWorkspaceObjects).values({
      id: id(), userId: user.id, projectId, relativePath, objectKey: input.objectKey,
      contentType: input.contentType, byteSize: input.byteSize, sha256: input.sha256,
      createdAt: now(), updatedAt: now(),
    }).onConflictDoUpdate({
      target: [engineeringWorkspaceObjects.projectId, engineeringWorkspaceObjects.relativePath],
      set: { objectKey: input.objectKey, contentType: input.contentType,
        byteSize: input.byteSize, sha256: input.sha256, updatedAt: now() },
    }).returning();
    await audit(tx, user.id, projectId, 'workspace.object_uploaded', {
      relativePath, objectKey: input.objectKey, byteSize: input.byteSize, sha256: input.sha256,
    });
    return rows[0];
  });
}

export async function getDurableEngineeringWorkspaceObject(
  uid: string, email: string, projectId: string, objectId: string,
) {
  const user = await owner(uid, email);
  const project = await db.select({ id: engineeringProjects.id }).from(engineeringProjects)
    .where(and(eq(engineeringProjects.id, projectId), eq(engineeringProjects.userId, user.id))).limit(1);
  if (!project[0]) throw new Error('Engineering project not found.');
  const rows = await db.select().from(engineeringWorkspaceObjects)
    .where(and(
      eq(engineeringWorkspaceObjects.userId, user.id),
      eq(engineeringWorkspaceObjects.projectId, projectId),
      eq(engineeringWorkspaceObjects.id, objectId),
    )).limit(1);
  return rows[0] ?? null;
}

export async function listDurableEngineeringWorkspaceObjects(uid: string, email: string, projectId: string) {
  const user = await owner(uid, email);
  const project = await db.select({ id: engineeringProjects.id }).from(engineeringProjects)
    .where(and(eq(engineeringProjects.id, projectId), eq(engineeringProjects.userId, user.id))).limit(1);
  if (!project[0]) throw new Error('Engineering project not found.');
  return db.select({
    id: engineeringWorkspaceObjects.id,
    relativePath: engineeringWorkspaceObjects.relativePath,
    contentType: engineeringWorkspaceObjects.contentType,
    byteSize: engineeringWorkspaceObjects.byteSize,
    sha256: engineeringWorkspaceObjects.sha256,
    updatedAt: engineeringWorkspaceObjects.updatedAt,
  }).from(engineeringWorkspaceObjects)
    .where(and(eq(engineeringWorkspaceObjects.userId, user.id), eq(engineeringWorkspaceObjects.projectId, projectId)))
    .orderBy(desc(engineeringWorkspaceObjects.relativePath)).limit(500);
}

export interface DurableEngineeringCheckpointDraft {
  id: string;
  label: string;
  manifest: {
    version: 1;
    projectId: string;
    createdAt: string;
    objects: Array<{ relativePath: string; objectKey: string; contentType: string; byteSize: number; sha256: string }>;
  };
  manifestSha256: string;
  totalBytes: number;
  objectPrefix: string;
}

export async function buildDurableEngineeringCheckpoint(
  uid: string, email: string, projectId: string, label: string,
): Promise<DurableEngineeringCheckpointDraft> {
  const user = await owner(uid, email);
  const safeLabel = label.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (safeLabel.length < 3) throw new Error('Checkpoint label must contain at least three characters.');
  const project = await db.select({ id: engineeringProjects.id }).from(engineeringProjects)
    .where(and(eq(engineeringProjects.id, projectId), eq(engineeringProjects.userId, user.id))).limit(1);
  if (!project[0]) throw new Error('Engineering project not found.');
  const rows = await db.select({
    relativePath: engineeringWorkspaceObjects.relativePath,
    objectKey: engineeringWorkspaceObjects.objectKey,
    contentType: engineeringWorkspaceObjects.contentType,
    byteSize: engineeringWorkspaceObjects.byteSize,
    sha256: engineeringWorkspaceObjects.sha256,
  }).from(engineeringWorkspaceObjects)
    .where(and(eq(engineeringWorkspaceObjects.userId, user.id), eq(engineeringWorkspaceObjects.projectId, projectId)))
    .orderBy(desc(engineeringWorkspaceObjects.relativePath)).limit(501);
  if (rows.length > 500) throw new Error('Workspace contains too many files for one checkpoint.');
  const totalBytes = rows.reduce((sum, item) => sum + item.byteSize, 0);
  if (!Number.isSafeInteger(totalBytes) || totalBytes > 50 * 1024 * 1024) {
    throw new Error('Workspace exceeds the 50 MiB checkpoint limit.');
  }
  const createdAt = now().toISOString();
  const manifest = {
    version: 1 as const,
    projectId,
    createdAt,
    objects: rows.map(item => ({ ...item, byteSize: Number(item.byteSize) })),
  };
  const manifestText = JSON.stringify(manifest);
  const manifestSha256 = createHash('sha256').update(manifestText, 'utf8').digest('hex');
  const checkpointId = id();
  return {
    id: checkpointId, label: safeLabel, manifest, manifestSha256, totalBytes,
    objectPrefix: `owners/${hashOwner(uid)}/engineering/${projectId}/checkpoints/${checkpointId}/`,
  };
}

export async function recordDurableEngineeringCheckpoint(
  uid: string, email: string, projectId: string, draft: DurableEngineeringCheckpointDraft,
) {
  const user = await owner(uid, email);
  const manifestText = JSON.stringify(draft.manifest);
  const digest = createHash('sha256').update(manifestText, 'utf8').digest('hex');
  const expectedObjectPrefix = `owners/${hashOwner(uid)}/engineering/${projectId}/checkpoints/${draft.id}/`;
  const expectedWorkspacePrefix = `owners/${hashOwner(uid)}/engineering/${projectId}/workspace/`;
  const manifestBytes = draft.manifest.objects.reduce((sum, item) => sum + item.byteSize, 0);
  const invalidObject = draft.manifest.objects.some(item => {
    const segments = item.relativePath.split('/');
    const objectKeySuffix = item.objectKey.startsWith(expectedWorkspacePrefix)
      ? item.objectKey.slice(expectedWorkspacePrefix.length) : '';
    return !item.relativePath || item.relativePath.length > 1024 || item.relativePath.startsWith('/') ||
      item.relativePath.includes('\\') || /[\x00-\x1f\x7f]/.test(item.relativePath) ||
      segments.some(segment => !segment || segment === '.' || segment === '..') ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(objectKeySuffix) ||
      !/^[a-f0-9]{64}$/.test(item.sha256) ||
      !Number.isSafeInteger(item.byteSize) || item.byteSize < 1 || item.byteSize > 512 * 1024;
  });
  if (draft.manifest.projectId !== projectId || digest !== draft.manifestSha256 ||
      !/^[a-f0-9]{32}$/.test(draft.id) || draft.label.length < 3 || draft.label.length > 120 ||
      draft.manifest.objects.length > 500 || invalidObject || manifestBytes !== draft.totalBytes ||
      !Number.isSafeInteger(draft.totalBytes) || draft.totalBytes < 0 || draft.totalBytes > 50 * 1024 * 1024 ||
      draft.objectPrefix !== expectedObjectPrefix) {
    throw new Error('Checkpoint manifest integrity validation failed.');
  }
  return db.transaction(async tx => {
    const project = await tx.select({ id: engineeringProjects.id }).from(engineeringProjects)
      .where(and(eq(engineeringProjects.id, projectId), eq(engineeringProjects.userId, user.id))).limit(1);
    if (!project[0]) throw new Error('Engineering project not found.');
    const rows = await tx.insert(engineeringCheckpoints).values({
      id: draft.id, userId: user.id, projectId, label: draft.label, gitHead: null,
      manifestJson: draft.manifest, manifestSha256: draft.manifestSha256,
      totalBytes: draft.totalBytes, objectPrefix: draft.objectPrefix, createdAt: now(),
    }).returning();
    await audit(tx, user.id, projectId, 'checkpoint.created', {
      checkpointId: draft.id, manifestSha256: draft.manifestSha256,
      totalBytes: draft.totalBytes, objectCount: draft.manifest.objects.length,
    });
    return rows[0];
  });
}

export async function listDurableEngineeringCheckpoints(uid: string, email: string, projectId: string) {
  const user = await owner(uid, email);
  const project = await db.select({ id: engineeringProjects.id }).from(engineeringProjects)
    .where(and(eq(engineeringProjects.id, projectId), eq(engineeringProjects.userId, user.id))).limit(1);
  if (!project[0]) throw new Error('Engineering project not found.');
  return db.select({
    id: engineeringCheckpoints.id, label: engineeringCheckpoints.label,
    gitHead: engineeringCheckpoints.gitHead, manifestSha256: engineeringCheckpoints.manifestSha256,
    totalBytes: engineeringCheckpoints.totalBytes, createdAt: engineeringCheckpoints.createdAt,
  }).from(engineeringCheckpoints)
    .where(and(eq(engineeringCheckpoints.userId, user.id), eq(engineeringCheckpoints.projectId, projectId)))
    .orderBy(desc(engineeringCheckpoints.createdAt)).limit(100);
}

export async function listDurableEngineeringAudit(uid: string, email: string, projectId: string) {
  const user = await owner(uid, email);
  const project = await db.select({ id: engineeringProjects.id }).from(engineeringProjects)
    .where(and(eq(engineeringProjects.id, projectId), eq(engineeringProjects.userId, user.id))).limit(1);
  if (!project[0]) throw new Error('Engineering project not found.');
  return db.select().from(engineeringAudit)
    .where(and(eq(engineeringAudit.userId, user.id), eq(engineeringAudit.projectId, projectId)))
    .orderBy(desc(engineeringAudit.createdAt)).limit(200);
}
