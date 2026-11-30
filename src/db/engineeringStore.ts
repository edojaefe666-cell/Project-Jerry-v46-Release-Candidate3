import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import { db } from './index.ts';
import {
  engineeringAudit,
  engineeringProjects,
  engineeringWorkDependencies,
  engineeringWorkItems,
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

export async function listDurableEngineeringAudit(uid: string, email: string, projectId: string) {
  const user = await owner(uid, email);
  const project = await db.select({ id: engineeringProjects.id }).from(engineeringProjects)
    .where(and(eq(engineeringProjects.id, projectId), eq(engineeringProjects.userId, user.id))).limit(1);
  if (!project[0]) throw new Error('Engineering project not found.');
  return db.select().from(engineeringAudit)
    .where(and(eq(engineeringAudit.userId, user.id), eq(engineeringAudit.projectId, projectId)))
    .orderBy(desc(engineeringAudit.createdAt)).limit(200);
}
