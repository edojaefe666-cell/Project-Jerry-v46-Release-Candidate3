import type { MemoryEntry } from './types.ts';
import { consumeResearchRefreshAuthorization, type ConsumedResearchRefreshAuthorization } from '../db/researchRefreshAuthorizationStore.ts';
import { runOwnerResearchRefresh, type ResearchRefreshServiceDependencies } from './researchRefreshService.ts';
import {
  claimResearchRefreshJob, completeResearchRefreshJob, failResearchRefreshJob,
  getResearchRefreshJobLeaseStateForOwner, renewResearchRefreshLease,
  type ResearchRefreshJob,
} from '../db/researchRefreshQueueStore.ts';

export interface ResearchRefreshWorkerDependencies {
  workerEnabled: boolean;
  isEmergencyStopped: () => boolean | Promise<boolean>;
  /** Test seam; production defaults to atomically consuming the durable owner grant. */
  consumeAuthorization?: typeof consumeResearchRefreshAuthorization;
  resolveOwnerEmail: (ownerUid: string) => Promise<string>;
  loadPreviousReviewForOwner: (ownerUid: string, reviewId: string) => Promise<MemoryEntry | null>;
  /** Every retrieval/model provider adapter must call reserveAuthorizedResearchRefreshOperation before each provider request, using a conservative USD-micro cost estimate and the provider's exact ID. */
  createReviewDependencies: (ownerUid: string, ownerEmail: string, authorization: ConsumedResearchRefreshAuthorization) => ResearchRefreshServiceDependencies;
  leaseMs?: number;
  heartbeatMs?: number;
  queue?: {
    claim: typeof claimResearchRefreshJob;
    complete: typeof completeResearchRefreshJob;
    fail: typeof failResearchRefreshJob;
    get: typeof getResearchRefreshJobLeaseStateForOwner;
    renew: typeof renewResearchRefreshLease;
  };
}
export type ResearchRefreshWorkerResult =
  | { status: 'disabled' | 'stopped' | 'empty' }
  | { status: 'succeeded'; jobId: string; refreshedReviewId: string; comparisonId: string }
  | { status: 'cancelled' | 'lease_lost' | 'failed'; jobId: string; detail: string };

/**
 * Executes at most one owner-scoped refresh job. This function is deliberately
 * not wired to server startup: an operator must separately authorize and enable
 * a worker. It never broadens an owner's authority or financial budget.
 */
export async function runOneOwnerResearchRefreshJob(
  ownerUid: string,
  dependencies: ResearchRefreshWorkerDependencies,
): Promise<ResearchRefreshWorkerResult> {
  if (typeof ownerUid !== 'string' || !ownerUid.trim() || ownerUid.length > 256) throw new Error('Research refresh worker owner is invalid.');
  ownerUid = ownerUid.trim();
  if (dependencies.workerEnabled !== true) return { status: 'disabled' };
  if (await dependencies.isEmergencyStopped()) return { status: 'stopped' };
  const queue = dependencies.queue ?? {
    claim: claimResearchRefreshJob, complete: completeResearchRefreshJob,
    fail: failResearchRefreshJob, get: getResearchRefreshJobLeaseStateForOwner,
    renew: renewResearchRefreshLease,
  };
  const leaseMs = dependencies.leaseMs ?? 60000;
  const heartbeatMs = dependencies.heartbeatMs ?? Math.max(2000, Math.floor(leaseMs / 3));
  if (!Number.isSafeInteger(leaseMs) || leaseMs < 5000 || leaseMs > 300000 ||
      !Number.isSafeInteger(heartbeatMs) || heartbeatMs < 1000 || heartbeatMs >= leaseMs) {
    throw new Error('Research refresh worker lease timing is invalid.');
  }
  // The exact job authorization is checked immediately after the owner-scoped claim
  // and before any provider operation or source retrieval.
  const job = await queue.claim({
    ownerUid, workerEnabled: true, emergencyStopActive: false, leaseMs,
  });
  if (!job) return { status: 'empty' };
  if (job.ownerUid !== ownerUid || job.status !== 'leased' || !job.leaseToken) {
    return { status: 'lease_lost', jobId: job.id, detail: 'Claimed job owner or lease identity did not match.' };
  }
  const controller = new AbortController();
  let leaseLost = false;
  let cancelled = false;
  let heartbeatRunning = false;
  const heartbeat = setInterval(async () => {
    if (heartbeatRunning || controller.signal.aborted) return;
    heartbeatRunning = true;
    try {
      if (await dependencies.isEmergencyStopped()) {
        controller.abort(new Error('Emergency stop activated.'));
        return;
      }
      const currentJob = await queue.get({ ownerUid, jobId: job.id });
      if (!currentJob || currentJob.status === 'cancelled') {
        cancelled = true;
        controller.abort(new Error('Job cancelled by owner.'));
        return;
      }
      if (currentJob.status !== 'leased' || currentJob.leaseToken !== job.leaseToken) {
        leaseLost = true;
        controller.abort(new Error('Research refresh lease was lost.'));
        return;
      }
      if (!await queue.renew({ ownerUid, jobId: job.id, leaseToken: job.leaseToken!, leaseMs })) {
        leaseLost = true;
        controller.abort(new Error('Research refresh lease renewal failed.'));
      }
    } catch {
      leaseLost = true;
      controller.abort(new Error('Research refresh lease heartbeat failed closed.'));
    } finally {
      heartbeatRunning = false;
    }
  }, heartbeatMs);
  heartbeat.unref?.();
  try {
    const authorization = await (dependencies.consumeAuthorization ?? consumeResearchRefreshAuthorization)({
      ownerUid, jobId: job.id, reviewId: job.reviewId, topic: job.topic,
    });
    if (!authorization || authorization.ownerUid !== ownerUid || authorization.jobId !== job.id ||
        authorization.reviewId !== job.reviewId || authorization.topic.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() !== job.topic.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() ||
        !Number.isSafeInteger(authorization.maxCostMicros) || authorization.maxCostMicros < 0 || authorization.maxCostMicros > 1_000_000_000_000 ||
        !Number.isSafeInteger(authorization.maxOperations) || authorization.maxOperations < 3 || authorization.maxOperations > 20 ||
        !Array.isArray(authorization.allowedProviderIds) || authorization.allowedProviderIds.length < 1 || authorization.allowedProviderIds.length > 10 ||
        authorization.allowedProviderIds.some(id => typeof id !== 'string' || !/^[a-z0-9][a-z0-9._:-]{0,79}$/i.test(id)) ||
        new Set(authorization.allowedProviderIds).size !== authorization.allowedProviderIds.length ||
        !Number.isFinite(Date.parse(authorization.expiresAt)) || Date.parse(authorization.expiresAt) <= Date.now() ||
        !Number.isFinite(Date.parse(authorization.consumedAt))) {
      throw new Error('Owner authorization does not match the exact queued research refresh scope.');
    }
    if (controller.signal.aborted || await dependencies.isEmergencyStopped()) {
      throw new Error('Emergency stop blocked research refresh before provider work.');
    }
    const ownerEmail = await dependencies.resolveOwnerEmail(ownerUid);
    if (!ownerEmail.trim()) throw new Error('Owner identity could not be resolved.');
    const previousReview = await dependencies.loadPreviousReviewForOwner(ownerUid, job.reviewId);
    if (!previousReview || previousReview.id !== job.reviewId) {
      throw new Error('The queued research review was not found in this owner workspace.');
    }
    if (controller.signal.aborted || await dependencies.isEmergencyStopped()) {
      throw new Error('Emergency stop blocked research refresh before provider work.');
    }
    const refreshedAt = new Date().toISOString();
    const refreshedReviewId = `refresh-${job.id}-${job.attemptCount}`;
    const reviewDependencies = dependencies.createReviewDependencies(ownerUid, ownerEmail, authorization);
    if (typeof reviewDependencies.beforeResearchProviderRequest !== 'function' ||
        typeof reviewDependencies.reserveAuthorizedModelOperation !== 'function') {
      throw new Error('Authorized refresh requires per-provider search and per-model reservation hooks. No provider work was started.');
    }
    const result = await runOwnerResearchRefresh({
      ownerUid, ownerEmail, previousReview, topic: job.topic,
      refreshedReviewId, refreshedAt, signal: controller.signal,
    }, reviewDependencies);
    if (controller.signal.aborted || leaseLost || cancelled || await dependencies.isEmergencyStopped()) {
      throw new Error('Research refresh stopped before job completion.');
    }
    const completed = await queue.complete({ ownerUid, jobId: job.id, leaseToken: job.leaseToken! });
    if (!completed) {
      leaseLost = true;
      throw new Error('Research refresh lease expired before completion.');
    }
    return {
      status: 'succeeded', jobId: job.id,
      refreshedReviewId: result.refreshedReview.id, comparisonId: result.comparison.id,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Research refresh failed.';
    if (cancelled) return { status: 'cancelled', jobId: job.id, detail };
    if (leaseLost) return { status: 'lease_lost', jobId: job.id, detail };
    // Emergency-stop and transient infrastructure failures are retried with a
    // delay; authorization/identity failures are terminal and never retried.
    const terminal = /authorization|owner workspace|owner identity|invalid|malformed|not found/i.test(detail);
    try {
      await queue.fail({
        ownerUid, jobId: job.id, leaseToken: job.leaseToken!,
        error: detail.slice(0, 1000), retryable: !terminal,
        retryDelayMs: /emergency stop/i.test(detail) ? 300000 : 30000,
      });
    } catch {
      return { status: 'lease_lost', jobId: job.id, detail: 'Failure could not be recorded under the current lease.' };
    }
    return { status: 'failed', jobId: job.id, detail };
  } finally {
    clearInterval(heartbeat);
  }
}
