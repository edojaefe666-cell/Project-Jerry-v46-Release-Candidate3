import type { MemoryEntry } from './types.ts';
import { buildResearchRefreshComparison } from './researchRefresh.ts';
import { runOwnerResearchReview, type ResearchReviewServiceDependencies } from './researchReviewService.ts';

export interface ResearchRefreshServiceInput {
  ownerUid: string;
  ownerEmail: string;
  previousReview: MemoryEntry;
  topic: string;
  refreshedReviewId: string;
  refreshedAt: string;
  signal?: AbortSignal;
}
export interface ResearchRefreshServiceDependencies extends ResearchReviewServiceDependencies {}
export interface ResearchRefreshServiceResult {
  refreshedReview: MemoryEntry;
  comparison: MemoryEntry;
  modelUsed: string;
}

/**
 * Refreshes a previously saved owner review using the normal live-review safety
 * gates, then appends a separate comparison record. It never edits the prior
 * snapshot. A failure saving the comparison leaves the new snapshot intact.
 */
export async function runOwnerResearchRefresh(
  input: ResearchRefreshServiceInput,
  dependencies: ResearchRefreshServiceDependencies,
): Promise<ResearchRefreshServiceResult> {
  if (!input.previousReview || input.previousReview.category !== 'lesson' ||
      input.previousReview.area !== 'knowledge_experience' ||
      !input.previousReview.tags.includes('research') ||
      !input.previousReview.tags.includes('evidence-review')) {
    throw new Error('A previously stored research review is required.');
  }
  if (!input.previousReview.id || !input.refreshedReviewId.trim()) {
    throw new Error('Previous and refreshed review identities are required.');
  }
  let priorTopic: unknown;
  try {
    priorTopic = (JSON.parse(input.previousReview.content) as { topic?: unknown }).topic;
  } catch {
    throw new Error('The previous research review is malformed.');
  }
  const normalizeTopic = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  if (typeof priorTopic !== 'string' || normalizeTopic(priorTopic) !== normalizeTopic(input.topic)) {
    throw new Error('Research refresh topic must match the previous review.');
  }
  const refreshed = await runOwnerResearchReview({
    ownerUid: input.ownerUid,
    ownerEmail: input.ownerEmail,
    topic: input.topic,
    id: input.refreshedReviewId,
    createdAt: input.refreshedAt,
    signal: input.signal,
  }, dependencies);
  if (input.signal?.aborted || await dependencies.isEmergencyStopped()) {
    throw new Error('Jerry emergency stop interrupted research comparison.');
  }
  const comparison = buildResearchRefreshComparison({
    previous: input.previousReview,
    refreshed: refreshed.memoryEntry,
    refreshedAt: input.refreshedAt,
  });
  if (input.signal?.aborted || await dependencies.isEmergencyStopped()) {
    throw new Error('Jerry emergency stop blocked research comparison persistence.');
  }
  const savedComparison = await dependencies.persistForOwner(
    input.ownerUid, input.ownerEmail, comparison,
  );
  return {
    refreshedReview: refreshed.memoryEntry,
    comparison: savedComparison,
    modelUsed: refreshed.modelUsed,
  };
}
