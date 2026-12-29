import { createHash } from 'node:crypto';
import type { SalesFollowUpPermission } from './salesFollowUpDraft.ts';

export interface SalesFollowUpDraftTaskContext {
  ownerUid: string;
  taskId: string;
  executionId: string;
  prospectId: string;
  businessName: string;
  recipientName?: string;
  /** Present only while canonical owner/task/prospect rows are locked at commit. */
  commitClient?: unknown;
}

export interface SalesFollowUpDraftSnapshot {
  prospectId: string;
  buyerProblem: string;
  evidenceSummary: string;
  contactPermissionStatus: SalesFollowUpPermission;
  suppressed: boolean;
}

export interface SalesFollowUpDraftTaskResult {
  ownerUid: string;
  taskId: string;
  executionId: string;
  prospectId: string;
  draftId: string;
  subject: string;
  body: string;
  permissionStatus: SalesFollowUpPermission;
  evidenceFingerprint: string;
  status: 'pending_owner_review';
  sendAllowed: false;
  contactAttempted: false;
}

export interface SalesFollowUpDraftTaskVerification {
  status: 'passed';
  verifierId: 'sales-follow-up-draft-verifier-v1';
  evidenceDigest: string;
}

export interface PersistedSalesFollowUpDraftLike {
  id: string;
  prospectId: string;
  subject: string;
  body: string;
  permissionStatus: SalesFollowUpPermission;
  reviewStatus: 'pending' | 'approved' | 'rejected';
  evidenceFingerprint: string;
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function validText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string') throw new Error(`SALES_DRAFT_CONTEXT_INVALID: ${label} is required.`);
  const text = value.trim();
  if (!text || text.length > max || /[\\u0000-\\u001f\\u007f]/.test(text)) {
    throw new Error(`SALES_DRAFT_CONTEXT_INVALID: ${label} is invalid.`);
  }
  return text;
}

export function validateSalesFollowUpDraftTaskContext(context: SalesFollowUpDraftTaskContext): void {
  validText(context.ownerUid, 'owner UID', 256);
  validText(context.taskId, 'task ID', 160);
  validText(context.executionId, 'execution ID', 160);
  validText(context.prospectId, 'prospect ID', 80);
  validText(context.businessName, 'business name', 160);
  if (context.recipientName !== undefined) validText(context.recipientName, 'recipient name', 100);
}

export function verifySalesFollowUpDraftTask(
  context: SalesFollowUpDraftTaskContext,
  snapshot: SalesFollowUpDraftSnapshot,
  result: SalesFollowUpDraftTaskResult,
): SalesFollowUpDraftTaskVerification | null {
  try {
    validateSalesFollowUpDraftTaskContext(context);
    if (snapshot.prospectId !== context.prospectId || snapshot.suppressed ||
        snapshot.contactPermissionStatus === 'opted_out') return null;
    const expectedFingerprint = digest({
      prospectId: context.prospectId,
      buyerProblem: snapshot.buyerProblem,
      evidenceSummary: snapshot.evidenceSummary,
      permissionStatus: snapshot.contactPermissionStatus,
      suppressed: snapshot.suppressed,
      businessName: context.businessName,
      recipientName: context.recipientName ?? null,
    });
    const greeting = context.recipientName ? `Hi ${context.recipientName},` : 'Hello,';
    const expectedSubject = `A thought about ${context.businessName}'s workflow`;
    const expectedBody = [
      greeting, '',
      `I came across information indicating that ${snapshot.buyerProblem}`, '',
      `The source note we have is: ${snapshot.evidenceSummary}`, '',
      'Would it be useful to compare notes on whether a simpler workflow could reduce that administrative effort? If this is not relevant, please feel free to disregard this message.',
      '', 'Best,', '[Your name]',
    ].join('\\n');
    if (result.ownerUid !== context.ownerUid || result.taskId !== context.taskId ||
        result.executionId !== context.executionId || result.prospectId !== context.prospectId ||
        !result.draftId.trim() || result.subject !== expectedSubject || result.body !== expectedBody ||
        result.permissionStatus !== snapshot.contactPermissionStatus ||
        result.evidenceFingerprint !== expectedFingerprint || result.status !== 'pending_owner_review' ||
        result.sendAllowed !== false || result.contactAttempted !== false) return null;
    return {
      status: 'passed',
      verifierId: 'sales-follow-up-draft-verifier-v1',
      evidenceDigest: digest({ context: { ownerUid: context.ownerUid, taskId: context.taskId,
        executionId: context.executionId, prospectId: context.prospectId },
        snapshot, draftId: result.draftId, subject: result.subject, body: result.body,
        evidenceFingerprint: result.evidenceFingerprint }),
    };
  } catch {
    return null;
  }
}

export function createSalesFollowUpDraftTaskAdapter<TContext extends SalesFollowUpDraftTaskContext>(
  readCanonicalSnapshot: (context: TContext) => Promise<SalesFollowUpDraftSnapshot>,
  persistDraft: (context: TContext, snapshot: SalesFollowUpDraftSnapshot) => Promise<PersistedSalesFollowUpDraftLike>,
  readPersistedDraft: (context: TContext) => Promise<PersistedSalesFollowUpDraftLike | null>,
) {
  return {
    kind: 'sales_follow_up_draft',
    async readSnapshot(context: TContext) {
      validateSalesFollowUpDraftTaskContext(context);
      return readCanonicalSnapshot(context);
    },
    async execute(context: TContext, snapshot: SalesFollowUpDraftSnapshot): Promise<SalesFollowUpDraftTaskResult> {
      validateSalesFollowUpDraftTaskContext(context);
      if (snapshot.prospectId !== context.prospectId || snapshot.suppressed || snapshot.contactPermissionStatus === 'opted_out') {
        throw new Error('SALES_DRAFT_CONTACT_BLOCKED: suppressed or opted-out prospects cannot enter the owner-review draft queue.');
      }
      const draft = await persistDraft(context, snapshot);
      return {
        ownerUid: context.ownerUid, taskId: context.taskId, executionId: context.executionId,
        prospectId: context.prospectId, draftId: draft.id, subject: draft.subject, body: draft.body,
        permissionStatus: draft.permissionStatus, evidenceFingerprint: draft.evidenceFingerprint,
        status: 'pending_owner_review', sendAllowed: false, contactAttempted: false,
      };
    },
    async verify(context: TContext, snapshot: SalesFollowUpDraftSnapshot, result: SalesFollowUpDraftTaskResult) {
      return verifySalesFollowUpDraftTask(context, snapshot, result);
    },
    async verifyAtCommit(context: TContext, result: SalesFollowUpDraftTaskResult, verification: SalesFollowUpDraftTaskVerification) {
      try {
        const [snapshot, persisted] = await Promise.all([
          readCanonicalSnapshot(context),
          readPersistedDraft(context),
        ]);
        if (!persisted || persisted.id !== result.draftId || persisted.prospectId !== result.prospectId ||
            persisted.subject !== result.subject || persisted.body !== result.body ||
            persisted.permissionStatus !== result.permissionStatus || persisted.reviewStatus !== 'pending' ||
            persisted.evidenceFingerprint !== result.evidenceFingerprint) return false;
        const independent = verifySalesFollowUpDraftTask(context, snapshot, result);
        return Boolean(independent && verification.status === 'passed' &&
          verification.verifierId === independent.verifierId &&
          verification.evidenceDigest === independent.evidenceDigest);
      } catch {
        return false;
      }
    },
  };
}
