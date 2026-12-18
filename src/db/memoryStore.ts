import { and, desc, eq, lt, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { memoryEntries } from './schema.ts';
import { getOrCreateUser } from './users.ts';
import type { JerryMemoryArea, MemoryEntry } from '../lib/types.ts';
import { memoryAreaForCategory } from '../lib/learningMemory.ts';

const MEMORY_CATEGORIES = new Set(['goal', 'decision', 'lesson', 'preference', 'workflow']);
const MEMORY_OUTCOMES = new Set(['success', 'correction', 'insight']);

export function validateMemoryEntry(entry: MemoryEntry): string | null {
  if (!entry || typeof entry !== 'object') return 'A memory entry is required.';
  if (typeof entry.id !== 'string' || !entry.id.trim() || entry.id.length > 160) return 'Memory id is invalid.';
  if (!MEMORY_CATEGORIES.has(entry.category)) return 'Memory category is invalid.';
  if (entry.area && entry.area !== memoryAreaForCategory(entry.category)) return 'Memory area does not match its category.';
  if (typeof entry.title !== 'string' || !entry.title.trim() || entry.title.length > 240) return 'Memory title must be 1–240 characters.';
  if (typeof entry.content !== 'string' || !entry.content.trim() || entry.content.length > 20000) return 'Memory content must be 1–20,000 characters.';
  if (!Array.isArray(entry.tags) || entry.tags.length > 30 || entry.tags.some((tag) => typeof tag !== 'string' || tag.length > 80)) return 'Memory tags are invalid.';
  if (entry.outcome && !MEMORY_OUTCOMES.has(entry.outcome)) return 'Memory outcome is invalid.';
  if (typeof entry.createdAt !== 'string' || Number.isNaN(Date.parse(entry.createdAt))) return 'Memory timestamp is invalid.';
  return null;
}

export async function saveMemoryEntryForUser(uid: string, email: string, entry: MemoryEntry): Promise<MemoryEntry> {
  const validationError = validateMemoryEntry(entry);
  if (validationError) throw new Error(validationError);
  const user = await getOrCreateUser(uid, email);
  const rows = await db.insert(memoryEntries).values({
    id: entry.id,
    userId: user.id,
    category: entry.category,
    memoryArea: entry.area ?? memoryAreaForCategory(entry.category),
    title: entry.title.trim(),
    content: entry.content.trim(),
    outcome: entry.outcome ?? null,
    tags: entry.tags,
    createdAt: new Date(entry.createdAt),
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: memoryEntries.id,
    set: {
      category: entry.category,
      memoryArea: entry.area ?? memoryAreaForCategory(entry.category),
      title: entry.title.trim(),
      content: entry.content.trim(),
      outcome: entry.outcome ?? null,
      tags: entry.tags,
      updatedAt: new Date(),
    },
    setWhere: eq(memoryEntries.userId, user.id),
  }).returning({
    id: memoryEntries.id,
    category: memoryEntries.category,
    memoryArea: memoryEntries.memoryArea,
    title: memoryEntries.title,
    content: memoryEntries.content,
    outcome: memoryEntries.outcome,
    tags: memoryEntries.tags,
    createdAt: memoryEntries.createdAt,
  });
  if (!rows[0]) throw new Error('Memory id is already owned by another workspace.');
  return {
    ...rows[0],
    category: rows[0].category as MemoryEntry['category'],
    area: rows[0].memoryArea as JerryMemoryArea,
    outcome: rows[0].outcome as MemoryEntry['outcome'],
    tags: rows[0].tags as string[],
    createdAt: rows[0].createdAt.toISOString(),
  };
}

export async function searchMemoryForUser(
  uid: string,
  email: string,
  options: { query?: string; category?: string; area?: JerryMemoryArea; limit?: number; before?: { createdAt: string; id: string } } = {},
): Promise<MemoryEntry[]> {
  const user = await getOrCreateUser(uid, email);
  const conditions = [eq(memoryEntries.userId, user.id)];
  const query = options.query?.trim().slice(0, 200);
  if (query) {
    const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
    conditions.push(or(
      sql`to_tsvector('simple', coalesce(${memoryEntries.title}, '') || ' ' || coalesce(${memoryEntries.content}, '')) @@ plainto_tsquery('simple', ${query})`,
      sql`${memoryEntries.tags}::text ILIKE ${pattern}`,
    )!);
  }
  if (options.area) {
    conditions.push(eq(memoryEntries.memoryArea, options.area));
  }
  if (options.category && options.category !== 'all') {
    if (!MEMORY_CATEGORIES.has(options.category)) throw new Error('Memory category is invalid.');
    conditions.push(eq(memoryEntries.category, options.category));
  }
  if (options.before) {
    const beforeDate = new Date(options.before.createdAt);
    if (Number.isNaN(beforeDate.getTime()) || !options.before.id) throw new Error('Memory pagination cursor is invalid.');
    conditions.push(or(
      lt(memoryEntries.createdAt, beforeDate),
      and(eq(memoryEntries.createdAt, beforeDate), lt(memoryEntries.id, options.before.id)),
    )!);
  }
  const limit = Number.isSafeInteger(options.limit) ? Math.max(1, Math.min(1000, options.limit!)) : 50;
  const rows = await db.select({
    id: memoryEntries.id,
    category: memoryEntries.category,
    memoryArea: memoryEntries.memoryArea,
    title: memoryEntries.title,
    content: memoryEntries.content,
    outcome: memoryEntries.outcome,
    tags: memoryEntries.tags,
    createdAt: memoryEntries.createdAt,
  }).from(memoryEntries)
    .where(and(...conditions))
    .orderBy(desc(memoryEntries.createdAt), desc(memoryEntries.id))
    .limit(limit);
  return rows.map((row) => ({
    ...row,
    category: row.category as MemoryEntry['category'],
    area: row.memoryArea as JerryMemoryArea,
    outcome: row.outcome as MemoryEntry['outcome'],
    tags: row.tags as string[],
    createdAt: row.createdAt.toISOString(),
  }));
}


/** Fetch one memory record by ID while enforcing the authenticated owner's user scope. */
export async function getMemoryEntryForUserById(
  uid: string,
  email: string,
  id: string,
): Promise<MemoryEntry | null> {
  const normalizedId = id.trim();
  if (!normalizedId || normalizedId.length > 160) throw new Error('Memory id is invalid.');
  const user = await getOrCreateUser(uid, email);
  const rows = await db.select({
    id: memoryEntries.id,
    category: memoryEntries.category,
    memoryArea: memoryEntries.memoryArea,
    title: memoryEntries.title,
    content: memoryEntries.content,
    outcome: memoryEntries.outcome,
    tags: memoryEntries.tags,
    createdAt: memoryEntries.createdAt,
  }).from(memoryEntries)
    .where(and(eq(memoryEntries.userId, user.id), eq(memoryEntries.id, normalizedId)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    ...row,
    category: row.category as MemoryEntry['category'],
    area: row.memoryArea as JerryMemoryArea,
    outcome: row.outcome as MemoryEntry['outcome'],
    tags: row.tags as string[],
    createdAt: row.createdAt.toISOString(),
  };
}

export interface ResearchMemoryReplayRecord {
  title: string;
  content: string;
  outcome: string | null;
  tags: readonly string[];
  createdAt: Date | string;
}

/**
 * Research evidence memories are immutable snapshots. A retry is idempotent
 * only when every persisted identity field is byte-for-byte equivalent.
 */
export function researchMemoryReplayMatches(
  existing: ResearchMemoryReplayRecord,
  incoming: ResearchMemoryReplayRecord,
): boolean {
  const existingTime = existing.createdAt instanceof Date
    ? existing.createdAt.getTime()
    : new Date(existing.createdAt).getTime();
  const incomingTime = incoming.createdAt instanceof Date
    ? incoming.createdAt.getTime()
    : new Date(incoming.createdAt).getTime();
  return existing.title === incoming.title &&
    existing.content === incoming.content &&
    existing.outcome === incoming.outcome &&
    JSON.stringify(existing.tags) === JSON.stringify(incoming.tags) &&
    Number.isFinite(existingTime) &&
    existingTime === incomingTime;
}

/**
 * Persist an immutable, owner-scoped research review. Concurrent identical
 * retries converge on one row; a changed replay or cross-owner ID collision
 * fails closed rather than overwriting evidence.
 */
export async function saveResearchMemoryEntryForUser(
  uid: string,
  email: string,
  entry: MemoryEntry,
): Promise<MemoryEntry> {
  const validationError = validateMemoryEntry(entry);
  if (validationError) throw new Error(validationError);
  if (entry.category !== 'lesson' || entry.area !== 'knowledge_experience' ||
      entry.outcome !== 'insight' && entry.outcome !== 'correction' ||
      !entry.tags.includes('research') || !entry.tags.includes('evidence-review')) {
    throw new Error('Research memory entry does not satisfy the immutable evidence-review contract.');
  }
  const user = await getOrCreateUser(uid, email);
  const createdAt = new Date(entry.createdAt);
  const values = {
    id: entry.id,
    userId: user.id,
    category: entry.category,
    memoryArea: entry.area,
    title: entry.title.trim(),
    content: entry.content,
    outcome: entry.outcome,
    tags: entry.tags,
    createdAt,
    updatedAt: createdAt,
  };
  const inserted = await db.insert(memoryEntries).values(values)
    .onConflictDoNothing({ target: memoryEntries.id })
    .returning({
      id: memoryEntries.id,
      userId: memoryEntries.userId,
      category: memoryEntries.category,
      memoryArea: memoryEntries.memoryArea,
      title: memoryEntries.title,
      content: memoryEntries.content,
      outcome: memoryEntries.outcome,
      tags: memoryEntries.tags,
      createdAt: memoryEntries.createdAt,
    });
  let row = inserted[0];
  if (!row) {
    const existing = await db.select({
      id: memoryEntries.id,
      userId: memoryEntries.userId,
      category: memoryEntries.category,
      memoryArea: memoryEntries.memoryArea,
      title: memoryEntries.title,
      content: memoryEntries.content,
      outcome: memoryEntries.outcome,
      tags: memoryEntries.tags,
      createdAt: memoryEntries.createdAt,
    }).from(memoryEntries).where(eq(memoryEntries.id, entry.id)).limit(1);
    row = existing[0];
  }
  if (!row) throw new Error('Research memory insert could not be verified.');
  if (row.userId !== user.id) {
    throw new Error('Memory id is already owned by another workspace.');
  }
  const replayMatches = researchMemoryReplayMatches({
    title: row.title,
    content: row.content,
    outcome: row.outcome,
    tags: row.tags as string[],
    createdAt: row.createdAt,
  }, {
    title: values.title,
    content: values.content,
    outcome: values.outcome,
    tags: values.tags,
    createdAt: values.createdAt,
  });
  if (!replayMatches) throw new Error('Research memory replay does not match the original immutable record.');
  return {
    id: row.id,
    category: row.category as MemoryEntry['category'],
    area: row.memoryArea as JerryMemoryArea,
    title: row.title,
    content: row.content,
    outcome: row.outcome as MemoryEntry['outcome'],
    tags: row.tags as string[],
    createdAt: row.createdAt.toISOString(),
  };
}
