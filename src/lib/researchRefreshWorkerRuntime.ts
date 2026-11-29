import { listDueResearchRefreshOwnerUids } from '../db/researchRefreshQueueStore.ts';
import { runOneOwnerResearchRefreshJob, type ResearchRefreshWorkerDependencies, type ResearchRefreshWorkerResult } from './researchRefreshWorker.ts';

export interface ResearchRefreshWorkerBatchDependencies {
  workerEnabled: boolean;
  isEmergencyStopped: () => boolean | Promise<boolean>;
  resolveOwnerEmail: (ownerUid: string) => Promise<string>;
  createOwnerDependencies: (ownerUid: string, ownerEmail: string) => ResearchRefreshWorkerDependencies;
  listOwners?: typeof listDueResearchRefreshOwnerUids;
  runOwner?: typeof runOneOwnerResearchRefreshJob;
  maxOwners?: number;
}
export interface ResearchRefreshWorkerBatchResult {
  status: 'disabled' | 'stopped' | 'completed';
  ownersChecked: number;
  results: Array<{ ownerUid: string; result: ResearchRefreshWorkerResult }>;
}

/** Runs one bounded, sequential owner batch. No global cross-tenant job claim exists. */
export async function runDueResearchRefreshWorkerBatch(
  dependencies: ResearchRefreshWorkerBatchDependencies,
): Promise<ResearchRefreshWorkerBatchResult> {
  if (dependencies.workerEnabled !== true) return { status: 'disabled', ownersChecked: 0, results: [] };
  if (await dependencies.isEmergencyStopped()) return { status: 'stopped', ownersChecked: 0, results: [] };
  const maxOwners = dependencies.maxOwners ?? 10;
  if (!Number.isSafeInteger(maxOwners) || maxOwners < 1 || maxOwners > 100) {
    throw new Error('Research refresh worker batch size must be from 1 to 100.');
  }
  const listOwners = dependencies.listOwners ?? listDueResearchRefreshOwnerUids;
  const runOwner = dependencies.runOwner ?? runOneOwnerResearchRefreshJob;
  const ownerUids = await listOwners(maxOwners);
  const results: ResearchRefreshWorkerBatchResult['results'] = [];
  for (const ownerUid of [...new Set(ownerUids)].slice(0, maxOwners)) {
    if (await dependencies.isEmergencyStopped()) {
      return { status: 'stopped', ownersChecked: results.length, results };
    }
    try {
      const email = await dependencies.resolveOwnerEmail(ownerUid);
      if (typeof email !== 'string' || !email.trim() || email.length > 320) {
        results.push({ ownerUid, result: { status: 'failed', jobId: '', detail: 'Owner email could not be resolved; no provider work was started.' } });
        continue;
      }
      const workerDependencies = dependencies.createOwnerDependencies(ownerUid, email);
      results.push({ ownerUid, result: await runOwner(ownerUid, workerDependencies) });
    } catch {
      // Do not expose Firebase, database, or provider errors in worker summaries.
      results.push({ ownerUid, result: { status: 'failed', jobId: '', detail: 'Owner worker initialization failed; no further owner details are exposed.' } });
    }
  }
  return { status: 'completed', ownersChecked: results.length, results };
}
