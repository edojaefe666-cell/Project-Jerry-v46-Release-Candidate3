import { createHash } from 'node:crypto';
import {
  assessIncomeOpportunity,
  type IncomeOpportunityCandidate,
  type IncomeOpportunityAssessment,
} from './incomeOpportunityChannels.ts';

export interface IncomeOpportunityReviewAdapterContract<TContext, TSnapshot, TResult, TVerification> {
  readonly kind: string;
  readSnapshot(context: TContext): Promise<TSnapshot>;
  execute(context: TContext, snapshot: TSnapshot): Promise<TResult>;
  verify(context: TContext, snapshot: TSnapshot, result: TResult): Promise<TVerification | null>;
  verifyAtCommit(context: TContext, result: TResult, verification: TVerification): Promise<boolean>;
}

export interface IncomeOpportunityReviewContext {
  ownerUid: string;
  taskId: string;
  executionId: string;
  opportunityId: string;
}

export interface IncomeOpportunityReviewSnapshot {
  ownerUid: string;
  applicantCountry: string;
  capturedAt: string;
  candidates: IncomeOpportunityCandidate[];
}

export interface IncomeOpportunityReviewResult {
  taskId: string;
  executionId: string;
  ownerUid: string;
  opportunityId: string;
  capturedAt: string;
  assessments: IncomeOpportunityAssessment[];
  summary: {
    total: number;
    readyForOwnerReview: number;
    needsVerification: number;
    rejected: number;
    requiresOwnerAuthorization: number;
  };
  evidenceDigest: string;
}

export interface IncomeOpportunityReviewVerification {
  status: 'passed';
  verifierId: 'income-opportunity-review-verifier-v1';
  evidenceDigest: string;
  assessmentCount: number;
}

/** Stable digest over the exact owner-scoped input and deterministic assessment output. */
function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function validateSnapshot(
  context: IncomeOpportunityReviewContext,
  snapshot: IncomeOpportunityReviewSnapshot,
): void {
  if (!context.ownerUid?.trim() || !context.taskId?.trim() || !context.executionId?.trim() || !context.opportunityId?.trim()) {
    throw new Error('INCOME_REVIEW_CONTEXT_INVALID: owner, task and execution identities are required.');
  }
  if (snapshot.ownerUid !== context.ownerUid) {
    throw new Error('INCOME_REVIEW_OWNER_MISMATCH: snapshot does not belong to the claimed owner.');
  }
  if (!Number.isFinite(Date.parse(snapshot.capturedAt)) || !Array.isArray(snapshot.candidates)) {
    throw new Error('INCOME_REVIEW_SNAPSHOT_INVALID: timestamp and candidate list are required.');
  }
  if (snapshot.candidates.length > 500) {
    throw new Error('INCOME_REVIEW_SNAPSHOT_LIMIT: at most 500 candidates may be assessed per task.');
  }
}

/**
 * Pure, zero-side-effect execution: scores retained opportunity evidence for owner
 * review only. It does not browse, persist, apply, contact, purchase, or transfer.
 */
export function executeIncomeOpportunityReview(
  context: IncomeOpportunityReviewContext,
  snapshot: IncomeOpportunityReviewSnapshot,
): IncomeOpportunityReviewResult {
  validateSnapshot(context, snapshot);
  const now = new Date(snapshot.capturedAt);
  const assessments = snapshot.candidates.map(candidate =>
    assessIncomeOpportunity(candidate, { applicantCountry: snapshot.applicantCountry, now }),
  );
  const summary = {
    total: assessments.length,
    readyForOwnerReview: assessments.filter(x => x.readiness === 'ready_for_owner_review').length,
    needsVerification: assessments.filter(x => x.readiness === 'needs_verification').length,
    rejected: assessments.filter(x => x.readiness === 'reject').length,
    requiresOwnerAuthorization: assessments.filter(x => x.executionBoundary === 'owner_authorization_required').length,
  };
  const evidenceDigest = digest({
    ownerUid: snapshot.ownerUid,
    opportunityId: context.opportunityId,
    applicantCountry: snapshot.applicantCountry,
    capturedAt: snapshot.capturedAt,
    candidates: snapshot.candidates,
    assessments,
    summary,
  });
  return {
    taskId: context.taskId,
    executionId: context.executionId,
    ownerUid: context.ownerUid,
    opportunityId: context.opportunityId,
    capturedAt: snapshot.capturedAt,
    assessments,
    summary,
    evidenceDigest,
  };
}

/** Recomputes from the original snapshot; caller must re-read it under commit locks. */
export function verifyIncomeOpportunityReview(
  context: IncomeOpportunityReviewContext,
  snapshot: IncomeOpportunityReviewSnapshot,
  result: IncomeOpportunityReviewResult,
): IncomeOpportunityReviewVerification | null {
  try {
    const expected = executeIncomeOpportunityReview(context, snapshot);
    if (result.taskId !== context.taskId ||
        result.executionId !== context.executionId ||
        result.ownerUid !== context.ownerUid ||
        result.opportunityId !== context.opportunityId ||
        result.evidenceDigest !== expected.evidenceDigest ||
        JSON.stringify(result) !== JSON.stringify(expected)) return null;
    return {
      status: 'passed',
      verifierId: 'income-opportunity-review-verifier-v1',
      evidenceDigest: expected.evidenceDigest,
      assessmentCount: expected.assessments.length,
    };
  } catch {
    return null;
  }
}

/** Adapter factory; the supplied reader must return canonical owner-scoped records. */
export function createIncomeOpportunityReviewAdapter(
  readCanonicalSnapshot: (context: IncomeOpportunityReviewContext) => Promise<IncomeOpportunityReviewSnapshot>,
): IncomeOpportunityReviewAdapterContract<
  IncomeOpportunityReviewContext,
  IncomeOpportunityReviewSnapshot,
  IncomeOpportunityReviewResult,
  IncomeOpportunityReviewVerification
> {
  return {
    kind: 'income_opportunity_review',
    readSnapshot: readCanonicalSnapshot,
    async execute(context, snapshot) {
      return executeIncomeOpportunityReview(context, snapshot);
    },
    async verify(context, snapshot, result) {
      return verifyIncomeOpportunityReview(context, snapshot, result);
    },
    async verifyAtCommit(context, result, verification) {
      try {
        const current = await readCanonicalSnapshot(context);
        const independentlyVerified = verifyIncomeOpportunityReview(context, current, result);
        return Boolean(
          independentlyVerified &&
          verification.status === 'passed' &&
          verification.verifierId === independentlyVerified.verifierId &&
          verification.evidenceDigest === independentlyVerified.evidenceDigest &&
          verification.assessmentCount === independentlyVerified.assessmentCount,
        );
      } catch {
        return false;
      }
    },
  };
}
