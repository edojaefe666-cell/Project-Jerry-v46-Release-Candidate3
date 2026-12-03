import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { seoContentDraftRecords, seoContentDraftRevisions, seoContentEditorialEvents } from './schema.ts';
import { getOrCreateUser } from './users.ts';
import type { SeoContentDraft } from '../lib/seoContentProduction.ts';

export type StoredSeoContentDraft = { id: string; createdAt: string; draft: SeoContentDraft };

export function normalizeSeoDraftHistoryLimit(value: unknown): number | null {
  if (value === undefined) return 10;
  if (typeof value !== 'string' || !/^\d{1,3}$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 50 ? parsed : null;
}

export async function saveSeoContentDraftForUser(uid: string, email: string, id: string, draft: SeoContentDraft): Promise<StoredSeoContentDraft> {
  const user = await getOrCreateUser(uid, email);
  const rows = await db.insert(seoContentDraftRecords).values({
    id, userId: user.id, topicId: draft.topicId, primaryKeyword: draft.primaryKeyword,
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

export type StoredSeoContentRevision = { id: string; draftId: string; revisionNumber: number; createdAt: string; draft: SeoContentDraft };

export async function appendSeoContentDraftRevisionForUser(
  uid: string, email: string, draftId: string, revisionId: string, draft: SeoContentDraft,
): Promise<StoredSeoContentRevision> {
  const user = await getOrCreateUser(uid, email);
  return db.transaction(async tx => {
    const [parent] = await tx.select({ id: seoContentDraftRecords.id })
      .from(seoContentDraftRecords)
      .where(and(eq(seoContentDraftRecords.id, draftId), eq(seoContentDraftRecords.userId, user.id)))
      .for('update').limit(1);
    if (!parent) throw new Error('SEO draft not found for this owner.');
    const [latest] = await tx.select({ revisionNumber: seoContentDraftRevisions.revisionNumber })
      .from(seoContentDraftRevisions)
      .where(and(eq(seoContentDraftRevisions.draftId, draftId), eq(seoContentDraftRevisions.userId, user.id)))
      .orderBy(desc(seoContentDraftRevisions.revisionNumber))
      .limit(1);
    const revisionNumber = (latest?.revisionNumber ?? 0) + 1;
    const [revision] = await tx.insert(seoContentDraftRevisions).values({
      id: revisionId, draftId, userId: user.id, revisionNumber, draftJson: draft,
    }).returning();
    await tx.insert(seoContentEditorialEvents).values({
      id: `${revisionId}-edit`, draftId, userId: user.id, actorUid: uid,
      eventType: 'revision_created', revisionNumber,
      details: { statusResetToDraft: true, reason: 'Any content edit invalidates prior review and publication authorization.' },
    });
    await tx.update(seoContentDraftRecords).set({
      topicId: draft.topicId, primaryKeyword: draft.primaryKeyword, title: draft.article.title, draftJson: draft,
    }).where(and(eq(seoContentDraftRecords.id, draftId), eq(seoContentDraftRecords.userId, user.id)));
    if (!revision) throw new Error('SEO draft revision insert returned no record.');
    return { id: revision.id, draftId, revisionNumber, createdAt: revision.createdAt.toISOString(), draft };
  });
}

export async function listSeoContentDraftRevisionsForUser(
  uid: string, email: string, draftId: string, limit = 20,
): Promise<StoredSeoContentRevision[]> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new Error('SEO revision history limit must be between 1 and 50.');
  const user = await getOrCreateUser(uid, email);
  const rows = await db.select().from(seoContentDraftRevisions)
    .where(and(eq(seoContentDraftRevisions.draftId, draftId), eq(seoContentDraftRevisions.userId, user.id)))
    .orderBy(desc(seoContentDraftRevisions.revisionNumber))
    .limit(limit);
  return rows.map(row => ({
    id: row.id, draftId: row.draftId, revisionNumber: row.revisionNumber,
    createdAt: row.createdAt.toISOString(), draft: row.draftJson as SeoContentDraft,
  }));
}

export async function getSeoContentDraftForUser(uid: string, email: string, draftId: string): Promise<StoredSeoContentDraft | null> {
  const user = await getOrCreateUser(uid, email);
  const [row] = await db.select().from(seoContentDraftRecords)
    .where(and(eq(seoContentDraftRecords.id, draftId), eq(seoContentDraftRecords.userId, user.id)))
    .limit(1);
  return row ? { id: row.id, createdAt: row.createdAt.toISOString(), draft: row.draftJson as SeoContentDraft } : null;
}

export type SeoEditorialAction = 'review_requested' | 'approved_for_publishing' | 'publication_authorized';
export async function recordSeoEditorialActionForUser(
 uid:string,email:string,actorUid:string,draftId:string,eventId:string,action:SeoEditorialAction,confirmation:string,
):Promise<{draft:SeoContentDraft;event:{id:string;action:SeoEditorialAction;createdAt:string}}> {
 const user=await getOrCreateUser(uid,email);
 return db.transaction(async tx=>{
  const [row]=await tx.select().from(seoContentDraftRecords)
   .where(and(eq(seoContentDraftRecords.id,draftId),eq(seoContentDraftRecords.userId,user.id)))
   .for('update').limit(1);
  if(!row)throw new Error('SEO draft not found for this owner.');
  const current=row.draftJson as SeoContentDraft;
  let nextStatus:SeoContentDraft['status'];
  if(action==='review_requested'){
   if(current.status!=='draft'||current.qualityAssessment.readiness!=='reviewable')throw new Error('Only a draft that passes editorial checks can be submitted for owner review.');
   if(confirmation!=='REQUEST_SEO_OWNER_REVIEW')throw new Error('Explicit review request confirmation is required.');
   nextStatus='awaiting_owner_review';
  } else if(action==='approved_for_publishing'){
   if(current.status!=='awaiting_owner_review')throw new Error('Only a draft awaiting owner review can be approved.');
   if(confirmation!=='APPROVE_SEO_CONTENT')throw new Error('Explicit owner approval confirmation is required.');
   nextStatus='approved_for_publishing';
  } else {
   if(current.status!=='approved_for_publishing')throw new Error('Only an approved draft can receive publication authorization.');
   if(confirmation!=='AUTHORIZE_SEO_PUBLICATION')throw new Error('Explicit publication authorization confirmation is required.');
   nextStatus='publication_authorized';
  }
  const next={...current,status:nextStatus};
  const [event]=await tx.insert(seoContentEditorialEvents).values({
   id:eventId,draftId,userId:user.id,actorUid,eventType:action,
   details:{from:current.status,to:nextStatus,confirmation},
  }).returning();
  await tx.update(seoContentDraftRecords).set({draftJson:next,title:next.article.title})
   .where(and(eq(seoContentDraftRecords.id,draftId),eq(seoContentDraftRecords.userId,user.id)));
  if(!event)throw new Error('Editorial audit event was not persisted.');
  return {draft:next,event:{id:event.id,action,createdAt:event.createdAt.toISOString()}};
 });
}
export async function listSeoEditorialEventsForUser(uid:string,email:string,draftId:string,limit=50){
 if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw new Error('Editorial event history limit must be 1–100.');
 const user=await getOrCreateUser(uid,email);
 const rows=await db.select().from(seoContentEditorialEvents)
  .where(and(eq(seoContentEditorialEvents.draftId,draftId),eq(seoContentEditorialEvents.userId,user.id)))
  .orderBy(desc(seoContentEditorialEvents.createdAt)).limit(limit);
 return rows.map(row=>({id:row.id,action:row.eventType,actorUid:row.actorUid,revisionNumber:row.revisionNumber,details:row.details,createdAt:row.createdAt.toISOString()}));
}
