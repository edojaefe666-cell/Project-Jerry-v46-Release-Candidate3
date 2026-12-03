import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { seoContentDraftRecords } from './schema.ts';
import { getOrCreateUser } from './users.ts';
import type { SeoContentDraft } from '../lib/seoContentProduction.ts';

export type StoredSeoContentDraft = { id: string; createdAt: string; draft: SeoContentDraft };

export function normalizeSeoDraftHistoryLimit(value: unknown): number | null {
  if (value === undefined) return 10;
  if (typeof value !== 'string' || !/^\\d{1,3}$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 50 ? parsed : null;
}

export async function saveSeoContentDraftForUser(uid: string, email: string, id: string, draft: SeoContentDraft): Promise<StoredSeoContentDraft> {
  const user = await getOrCreateUser(uid, email);
  const rows = await db.insert(seoContentDraftRecords).values({
    id, userId: user.id, topicId: draft.topicId, primaryKeyword: draft.article.metaTitle,
    title: draft.article.title, draftJson: draft,
  }).returning();
  if (!rows[0]) throw new Error('SEO content draft insert returned no record.');
  return { id: rows[0].id, createdAt: rows[0].createdAt.toISOString(), draft };
}

export async function listSeoContentDraftsForUser(uid: string, email: string, limit = 10): Promise<StoredSeoContentDraft[]> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new Error('SEO draft history limit must be between 1 and 50.');
  const user = await getOrCreateUser(uid, email);
  const rows = await db.select().from(seoContentDraftRecords)
    .where(eq(seoContentDraftRecords.userId, user.id))
    .orderBy(desc(seoContentDraftRecords.createdAt), desc(seoContentDraftRecords.id))
    .limit(limit);
  return rows.map(row => ({ id: row.id, createdAt: row.createdAt.toISOString(), draft: row.draftJson as SeoContentDraft }));
}
