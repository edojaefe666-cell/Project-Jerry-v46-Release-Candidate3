import type { GscSeoCrawlApprovalStore, GscSeoEmergencyStopController } from '../lib/gscSeoCrawlAuthorization.ts';
import type { GscSeoDnsResolver } from '../lib/gscSeoDnsPolicy.ts';
import type { GscSeoPinnedHttpsTransport } from '../lib/gscSeoCrawler.ts';
import type { PostgresGscProspectRepository } from './gscProspectRepository.ts';
import {
  PostgresGscSeoProspectRefreshQueue,
  type GscSeoRetrievalEvidence
} from './gscSeoProspectRefreshQueueRepository.ts';
import { refreshGscProspectFromApprovedPublicPage } from '../lib/gscSeoProspectEvidenceRefresh.ts';

export interface GscSeoProspectRefreshWorkerDependencies {
  queue: PostgresGscSeoProspectRefreshQueue;
  repository: PostgresGscProspectRepository;
  authenticatedOwnerUid: string;
  configuredOwnerUid: string;
  workerId: string;
  approvalStore: GscSeoCrawlApprovalStore;
  emergencyStop: GscSeoEmergencyStopController;
  resolver: GscSeoDnsResolver;
  transport: GscSeoPinnedHttpsTransport;
  now?: () => number;
}
export type GscSeoProspectRefreshWorkerResult =
  | { status:'idle' }
  | { status:'completed'; jobId:string; prospectId:string; contentSha256:string }
  | { status:'retry_wait'|'failed'|'blocked'|'stale'; jobId:string; reason:string };

function blockedReason(error: unknown): string | null {
  const message=error instanceof Error?error.message:String(error);
  return /owner|approval|emergency stop|suppressed|advanced|missing|no longer matches|only researched|exactly match|restricted|verification|evidence read-back|DURABLE_EVIDENCE_READBACK_FAILED|persisted retrieval evidence does not match/i.test(message)
    ? message.slice(0,500) : null;
}

/**
 * Executes at most one approved public-page refresh. A scheduler may call this
 * repeatedly; it does not start itself, activate a production worker, or bypass
 * the deployment worker-enable gate.
 */
export async function runNextGscSeoProspectRefresh(
  dependencies: GscSeoProspectRefreshWorkerDependencies
): Promise<GscSeoProspectRefreshWorkerResult> {
  if (!dependencies.authenticatedOwnerUid ||
      dependencies.authenticatedOwnerUid !== dependencies.configuredOwnerUid) {
    throw new Error('Prospect refresh worker requires the authenticated configured owner.');
  }
  const item=await dependencies.queue.claimNext(dependencies.workerId,120_000);
  if (!item) return {status:'idle'};
  if (item.ownerUid !== dependencies.configuredOwnerUid) {
    await dependencies.queue.block(item,'Claimed job owner does not match configured owner.');
    return {status:'blocked',jobId:item.jobId,reason:'owner_mismatch'};
  }
  try {
    const before=await dependencies.repository.get(item.prospectId);
    if (!before || before.stage!=='researched' || before.suppressed ||
        before.sourceType!=='public_web' || before.sourceReference!==item.canonicalUrl) {
      throw new Error('Prospect is missing, suppressed, advanced or no longer matches the exact approved source URL.');
    }
    const refreshed=await refreshGscProspectFromApprovedPublicPage({
      authenticatedOwnerUid:dependencies.authenticatedOwnerUid,
      configuredOwnerUid:dependencies.configuredOwnerUid,
      approvalId:item.approvalId,
      approvalStore:dependencies.approvalStore,
      emergencyStop:dependencies.emergencyStop,
      resolver:dependencies.resolver,
      transport:dependencies.transport,
      now:dependencies.now,
      url:item.canonicalUrl,
      prospectId:item.prospectId,
      repository:dependencies.repository
    });
    // Independent read-after-write check, not the update method's returned row.
    const verified=await dependencies.repository.get(item.prospectId);
    if (!verified || verified.id!==before.id || verified.stage!==before.stage ||
        verified.contactPermissionStatus!==before.contactPermissionStatus ||
        verified.suppressed!==before.suppressed || verified.sourceType!=='public_web' ||
        verified.sourceReference!==item.canonicalUrl ||
        new Date(verified.sourceObservedAt).toISOString()!==refreshed.observedAt ||
        !verified.evidenceSummary.includes(refreshed.contentSha256) ||
        !verified.evidenceSummary.includes(refreshed.extractedSummary)) {
      throw new Error('Independent prospect evidence read-back verification failed.');
    }
    const evidence:GscSeoRetrievalEvidence={
      requestedUrl:refreshed.requestedUrl,
      retrievedUrl:refreshed.retrievedUrl,
      httpStatus:refreshed.httpStatus,
      observedAt:refreshed.observedAt,
      bytesReceived:refreshed.bytesReceived,
      contentSha256:refreshed.contentSha256,
      extractedSummary:refreshed.extractedSummary,
      redirectsFollowed:refreshed.redirectsFollowed
    };
    const completionStop=await dependencies.emergencyStop.acquire(dependencies.configuredOwnerUid);
    try {
      if (!completionStop || completionStop.engaged || completionStop.signal.aborted) {
        throw new Error('Jerry emergency stop was activated before retrieval completion.');
      }
      await dependencies.queue.complete(item,evidence,verified);
    } finally {
      await completionStop?.release?.();
    }
    return {status:'completed',jobId:item.jobId,prospectId:item.prospectId,contentSha256:refreshed.contentSha256};
  } catch(error) {
    const blocked=blockedReason(error);
    if (blocked) {
      const accepted=await dependencies.queue.block(item,blocked);
      return {status:accepted?'blocked':'stale',jobId:item.jobId,reason:blocked};
    }
    const result=await dependencies.queue.fail(item,error,true);
    return {status:result,jobId:item.jobId,reason:error instanceof Error?error.message:String(error)};
  }
}
