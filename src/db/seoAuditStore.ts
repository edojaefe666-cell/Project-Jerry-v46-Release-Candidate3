import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { seoAuditRecords } from './schema.ts';
import { getOrCreateUser } from './users.ts';
import type { SeoPageAudit } from '../lib/seoGrowthEngine.ts';

export type StoredSeoAudit = {
  id: string;
  auditedAt: string;
  audit: SeoPageAudit;
};

export function normalizeSeoHistoryLimit(value: unknown): number | null {
  if (value === undefined) return 20;
  if (typeof value !== 'string' || !/^\d{1,3}$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 50 ? parsed : null;
}

export async function saveSeoAuditForUser(
  uid: string,
  email: string,
  id: string,
  audit: SeoPageAudit,
): Promise<StoredSeoAudit> {
  const user = await getOrCreateUser(uid, email);
  const rows = await db.insert(seoAuditRecords).values({
    id,
    userId: user.id,
    pageUrl: audit.url,
    score: audit.score,
    grade: audit.grade,
    evidenceCoverage: audit.evidenceCoverage,
    auditJson: audit,
  }).returning();
  if (!rows[0]) throw new Error('SEO audit history insert returned no record.');
  return { id: rows[0].id, auditedAt: rows[0].createdAt.toISOString(), audit };
}

export async function listSeoAuditsForUser(
  uid: string,
  email: string,
  limit = 20,
): Promise<StoredSeoAudit[]> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw new Error('SEO history limit must be between 1 and 50.');
  }
  const user = await getOrCreateUser(uid, email);
  const rows = await db.select().from(seoAuditRecords)
    .where(eq(seoAuditRecords.userId, user.id))
    .orderBy(desc(seoAuditRecords.createdAt), desc(seoAuditRecords.id))
    .limit(limit);
  return rows.map(row => ({
    id: row.id,
    auditedAt: row.createdAt.toISOString(),
    audit: row.auditJson as SeoPageAudit,
  }));
}
