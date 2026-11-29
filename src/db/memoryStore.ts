import { and, desc, eq, lt, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { memoryEntries } from './schema.ts';
import { getOrCreateUser } from './users.ts';
import type { JerryMemoryArea, MemoryEntry } from '../lib/types.ts';
import { memoryAreaForCategory } from '../lib/learningMemory.ts';

const MEMORY_CATEGORIES = new Set(['goal', 'decision', 'lesson', 'preference', 'workflow']);
const MEMORY_OUTCOMES = new Set(['success', 'correction', 'insight']);
const MEMORY_AREAS = new Set<JerryMemoryArea>(['owner_profile', 'mission_projects', 'knowledge_experience']);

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

export function researchMemoryReplayMatches(
  existing: {
    title: string;
    content: string;
    outcome: string | null;
    tags: string[];
    createdAt: Date;
  },
  expected: {
    title: string;
    content: string;
    outcome: string | null;
    tags: string[];
    createdAt: Date;
  },
): boolean {
  return existing.title === expected.title &&
    existing.content === expected.content &&
    existing.outcome === expected.outcome &&
    JSON.stringify(existing.tags) === JSON.stringify(expected.tags) &&
    existing.createdAt.getTime() === expected.createdAt.getTime();
}

export async function saveResearchMemoryEntryForUser(uid: string, email: string, entry: MemoryEntry): Promise<MemoryEntry> {
  const validationError = validateMemoryEntry(entry);
  if (validationError) throw new Error(validationError);
  if (!entry.tags.includes('research') || !entry.tags.includes('evidence-review')) {
    throw new Error('Immutable research persistence accepts only evidence-review memory entries.');
  }
  const user = await getOrCreateUser(uid, email);
  const values = {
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
  };
  const inserted = await db.insert(memoryEntries).values(values)
    .onConflictDoNothing({ target: memoryEntries.id })
    .returning({ id: memoryEntries.id });
  if (inserted.length) return entry;
  const existing = await db.select({
    id: memoryEntries.id,
    category: memoryEntries.category,
    memoryArea: memoryEntries.memoryArea,
    title: memoryEntries.title,
    content: memoryEntries.content,
    outcome: memoryEntries.outcome,
    tags: memoryEntries.tags,
    createdAt: memoryEntries.createdAt,
  }).from(memoryEntries)
    .where(and(eq(memoryEntries.id, entry.id), eq(memoryEntries.userId, user.id)))
    .limit(1);
  if (!existing[0]) throw new Error('Research memory identity is already owned by another workspace.');
  const row = existing[0];
  if (row.category !== 'lesson' || row.memoryArea !== 'knowledge_experience' ||
      !row.tags.includes('research') || !row.tags.includes('evidence-review')) {
    throw new Error('Research memory identity collides with a non-research memory record.');
  }
  if (!researchMemoryReplayMatches(row, values)) {
    throw new Error('Research memory identity replay does not match the original immutable review.');
  }
  return {
    ...row,
    category: row.category as MemoryEntry['category'],
    area: row.memoryArea as JerryMemoryArea,
    outcome: row.outcome as MemoryEntry['outcome'],
    tags: row.tags as string[],
    createdAt: row.createdAt.toISOString(),
  };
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

export async function getMemoryEntryForUserById(
  uid: string,
  email: string,
  id: string,
): Promise<MemoryEntry | null> {
  if (typeof id !== 'string' || !id.trim() || id.length > 160) {
    throw new Error('Memory id is invalid.');
  }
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
    .where(and(eq(memoryEntries.id, id), eq(memoryEntries.userId, user.id)))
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
      sql`to_tsvector('simple', coalesce(${memoryEntries.title}, '') || ' ' || coalesce(${memoryEntries.content}, '')) @@ websearch_to_tsquery('simple', ${query})`,
      sql`${memoryEntries.title} ILIKE ${pattern}`,
      sql`${memoryEntries.content} ILIKE ${pattern}`,
      sql`${memoryEntries.tags}::text ILIKE ${pattern}`,
    )!);
  }
  if (options.area) {
    if (!MEMORY_AREAS.has(options.area)) throw new Error('Memory area is invalid.');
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
