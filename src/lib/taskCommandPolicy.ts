import type { AutonomousTask } from './types.ts';

export interface CreateTaskInput {
  goalId: string;
  title: string;
  description: string;
  category: AutonomousTask['category'];
  expectedRevenueUsd: number;
  financialImpactUsd: number;
  requiresApproval: boolean;
  idempotencyKey: string;
  executionKind?: 'workspace_audit' | 'sales_follow_up_draft';
  salesFollowUpProspectId?: string;
  salesFollowUpBusinessName?: string;
  salesFollowUpRecipientName?: string;
}

export type CreateTaskParseResult =
  | { ok: true; value: CreateTaskInput }
  | { ok: false; error: string };

const categories = new Set<AutonomousTask['category']>([
  'research', 'operations', 'financial', 'outreach', 'engineering',
]);

function boundedText(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized.length >= min && normalized.length <= max ? normalized : null;
}

function nonNegativeMoney(value: unknown): number | null {
  if (value === undefined || value === null) return 0;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1_000_000_000) return null;
  return Math.round(value * 100) / 100;
}

/**
 * Accepts only a bounded task brief. Execution status, attempts, evidence,
 * deliverables, realized revenue and background eligibility are server-owned.
 */
export function parseCreateTaskInput(body: unknown): CreateTaskParseResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'A task object is required.' };
  }
  const input = body as Record<string, unknown>;
  const goalId = boundedText(input.goalId, 1, 160);
  const title = boundedText(input.title, 1, 160);
  const description = boundedText(input.description, 1, 4000);
  const idempotencyKey = boundedText(input.idempotencyKey, 8, 200);
  if (!goalId || !title || !description || !idempotencyKey) {
    return { ok: false, error: 'goalId, title, description and an 8-200 character idempotencyKey are required.' };
  }
  if (typeof input.category !== 'string' || !categories.has(input.category as AutonomousTask['category'])) {
    return { ok: false, error: 'category must be research, operations, financial, outreach or engineering.' };
  }
  const expectedRevenueUsd = nonNegativeMoney(input.expectedRevenueUsd);
  const financialImpactUsd = nonNegativeMoney(input.financialImpactUsd);
  if (expectedRevenueUsd === null || financialImpactUsd === null) {
    return { ok: false, error: 'Revenue and financial impact must be finite non-negative amounts.' };
  }
  if (input.requiresApproval !== undefined && typeof input.requiresApproval !== 'boolean') {
    return { ok: false, error: 'requiresApproval must be a boolean when supplied.' };
  }
  const requiresApproval =
    input.requiresApproval === true ||
    input.category === 'financial' ||
    expectedRevenueUsd > 0 ||
    financialImpactUsd > 0;
  const executionKind = input.executionKind === undefined ? undefined
    : input.executionKind === 'workspace_audit' || input.executionKind === 'sales_follow_up_draft'
      ? input.executionKind : null;
  if (executionKind === null) {
    return { ok: false, error: 'executionKind must be a supported built-in worker kind.' };
  }
  const salesFollowUpProspectId = input.salesFollowUpProspectId === undefined ? undefined
    : boundedText(input.salesFollowUpProspectId, 1, 80);
  const salesFollowUpBusinessName = input.salesFollowUpBusinessName === undefined ? undefined
    : boundedText(input.salesFollowUpBusinessName, 1, 160);
  const salesFollowUpRecipientName = input.salesFollowUpRecipientName === undefined ? undefined
    : boundedText(input.salesFollowUpRecipientName, 1, 100);
  if (executionKind === 'sales_follow_up_draft') {
    if (input.category !== 'operations' || requiresApproval || expectedRevenueUsd > 0 || financialImpactUsd > 0 ||
        !salesFollowUpProspectId || !salesFollowUpBusinessName ||
        (input.salesFollowUpRecipientName !== undefined && !salesFollowUpRecipientName)) {
      return { ok: false, error: 'sales_follow_up_draft requires operations category, zero spend/revenue, no approval, a valid prospect ID and business name, and an optional valid recipient name.' };
    }
  } else if (salesFollowUpProspectId !== undefined || salesFollowUpBusinessName !== undefined ||
      salesFollowUpRecipientName !== undefined) {
    return { ok: false, error: 'Sales follow-up fields require the sales_follow_up_draft executor.' };
  }
  if (executionKind === 'workspace_audit' &&
      (input.category !== 'operations' || requiresApproval || expectedRevenueUsd > 0 || financialImpactUsd > 0)) {
    return { ok: false, error: 'workspace_audit is read-only and requires operations category, zero financial impact and no approval requirement.' };
  }
  return {
    ok: true,
    value: {
      goalId, title, description,
      category: input.category as AutonomousTask['category'],
      expectedRevenueUsd,
      financialImpactUsd,
      requiresApproval,
      idempotencyKey,
      ...(executionKind ? { executionKind } : {}),
      ...(salesFollowUpProspectId ? { salesFollowUpProspectId } : {}),
      ...(salesFollowUpBusinessName ? { salesFollowUpBusinessName } : {}),
      ...(salesFollowUpRecipientName ? { salesFollowUpRecipientName } : {}),
    },
  };
}

export function buildQueuedTask(input: CreateTaskInput, id: string, now = new Date()): AutonomousTask {
  return {
    id,
    goalId: input.goalId,
    title: input.executionKind === 'workspace_audit' ? 'Workspace integrity audit' : input.title,
    description: input.executionKind === 'workspace_audit'
      ? 'Read-only audit of this authenticated owner workspace. No external actions, spending or revenue claims are permitted.'
      : input.description,
    category: input.category,
    status: input.requiresApproval ? 'awaiting_approval' : 'queued',
    idempotencyKey: input.idempotencyKey,
    attempts: 0,
    lastCheckpoint: 'Created through the authenticated task command API; no execution has occurred.',
    requiresApproval: input.requiresApproval,
    ...(input.requiresApproval ? { approvalReason: 'Owner approval is required before execution.' } : {}),
    financialImpactUsd: input.financialImpactUsd,
    ...(input.expectedRevenueUsd > 0 ? { expectedRevenueUsd: input.expectedRevenueUsd } : {}),
    ...(input.executionKind ? { executionKind: input.executionKind } : {}),
    backgroundEligible: input.executionKind === 'workspace_audit' || input.executionKind === 'sales_follow_up_draft',
    ...(input.salesFollowUpProspectId ? { salesFollowUpProspectId: input.salesFollowUpProspectId } : {}),
    ...(input.salesFollowUpBusinessName ? { salesFollowUpBusinessName: input.salesFollowUpBusinessName } : {}),
    ...(input.salesFollowUpRecipientName ? { salesFollowUpRecipientName: input.salesFollowUpRecipientName } : {}),
    updatedAt: now.toISOString(),
  };
}
