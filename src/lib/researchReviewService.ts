import type { MemoryEntry } from './types.ts';
import type { ResearchSource, MultiProviderResearchResult } from './liveResearch.ts';
import { buildLiveResearchReview, type ResearchReviewResult } from './researchReviewPipeline.ts';
import type { ResearchRetrievalSummary } from './researchMemory.ts';

export interface ResearchReviewServiceInput {
  ownerUid: string;
  ownerEmail: string;
  topic: string;
  id: string;
  createdAt: string;
  signal?: AbortSignal;
}
export interface ResearchReviewServiceDependencies {
  assertProviderSpend: () => void;
  reserveProviderOperation: (ownerUid: string) => Promise<void>;
  retrieveSources: (topic: string, signal?: AbortSignal, beforeProviderRequest?: (providerId: string) => Promise<void>) => Promise<readonly ResearchSource[] | MultiProviderResearchResult>;
  generateClaimAnnotations: (input: { ownerUid: string; topic: string; sources: readonly ResearchSource[]; signal?: AbortSignal; reserveAuthorizedOperation?: (provider: string, model: string, estimatedCostMicroUsd: number) => Promise<void> }) => Promise<{ text: string; provider: string; model: string }>;
  isEmergencyStopped: () => boolean | Promise<boolean>;
  beforeResearchProviderRequest?: (providerId: string) => Promise<void>;
  reserveAuthorizedModelOperation?: (input: { ownerUid: string; provider: string; model: string; estimatedCostMicroUsd: number }) => Promise<void>;
  persistForOwner: (ownerUid: string, ownerEmail: string, entry: MemoryEntry) => Promise<MemoryEntry>;
}
export interface ResearchReviewServiceResult {
  review: ResearchReviewResult;
  memoryEntry: MemoryEntry;
  modelUsed: string;
  retrievalSummary: ResearchRetrievalSummary | null;
}

/** Server-side orchestration: authenticated identity, safety gates and persistence are explicit dependencies. */
export async function runOwnerResearchReview(
  input: ResearchReviewServiceInput,
  dependencies: ResearchReviewServiceDependencies,
): Promise<ResearchReviewServiceResult> {
  if (typeof input.ownerUid !== 'string' || !input.ownerUid.trim()) throw new Error('An authenticated owner is required for research review.');
  if (typeof input.ownerEmail !== 'string' || !input.ownerEmail.trim()) throw new Error('An owner email is required for owner-scoped research memory.');
  if (typeof input.topic !== 'string' || !input.topic.trim() || input.topic.length > 500) throw new Error('Research topic must contain 1–500 characters.');
  const assertActive = async () => {
    if (input.signal?.aborted || await dependencies.isEmergencyStopped()) throw new Error('Jerry emergency stop interrupted research review.');
  };
  await assertActive();
  dependencies.assertProviderSpend();
  await dependencies.reserveProviderOperation(input.ownerUid);
  await assertActive();
  const retrieval = await dependencies.retrieveSources(input.topic.trim(), input.signal, dependencies.beforeResearchProviderRequest);
  const isMultiProviderResult = !Array.isArray(retrieval);
  const sources = isMultiProviderResult
    ? (retrieval as MultiProviderResearchResult).sources
    : retrieval as readonly ResearchSource[];
  const retrievalSummary = isMultiProviderResult ? {
    providersAttempted: [...(retrieval as MultiProviderResearchResult).providersAttempted],
    providersSucceeded: [...(retrieval as MultiProviderResearchResult).providersSucceeded],
    providerFailures: (retrieval as MultiProviderResearchResult).providerFailures,
  } : undefined;
  if (!sources.length) throw new Error('No usable source extracts were retrieved. Nothing was saved.');
  await assertActive();
  const generated = await dependencies.generateClaimAnnotations({
    ownerUid: input.ownerUid, topic: input.topic.trim(), sources, signal: input.signal,
    ...(dependencies.reserveAuthorizedModelOperation ? { reserveAuthorizedOperation: (provider: string, model: string, estimatedCostMicroUsd: number) => dependencies.reserveAuthorizedModelOperation!({ ownerUid: input.ownerUid, provider, model, estimatedCostMicroUsd }) } : {}),
  });
  await assertActive();
  const raw = generated.text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/, '');
  const parsed = JSON.parse(raw) as { claims?: unknown };
  const review = buildLiveResearchReview({
    id: input.id, topic: input.topic.trim(), createdAt: input.createdAt,
    candidates: parsed?.claims, sources, retrievalSummary,
  });
  await assertActive();
  const memoryEntry = await dependencies.persistForOwner(input.ownerUid, input.ownerEmail, review.memoryEntry);
  return { review, memoryEntry, modelUsed: generated.provider + ':' + generated.model, retrievalSummary: review.retrievalSummary };
}
