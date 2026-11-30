import type { MemoryEntry } from './types.ts';
import {
  buildOpportunitySignalTrend,
  type OpportunitySignalSnapshot,
} from './opportunitySignalHistory.ts';

export type OwnerOpportunitySignalSnapshot = Omit<OpportunitySignalSnapshot, 'ownerScope'>;

export interface OwnerOpportunitySignalHistoryInput {
  ownerUid: string;
  ownerEmail: string;
  previous: OwnerOpportunitySignalSnapshot;
  current: OwnerOpportunitySignalSnapshot;
  comparedAt: string;
  signal?: AbortSignal;
}

export interface OwnerOpportunitySignalHistoryDependencies {
  isEmergencyStopped: () => boolean | Promise<boolean>;
  persistForOwner: (ownerUid: string, ownerEmail: string, entry: MemoryEntry) => Promise<MemoryEntry>;
}

/**
 * Builds and persists longitudinal opportunity history using authenticated
 * owner identity supplied by the server. Snapshot owner scopes are never
 * accepted from the caller.
 */
export async function saveOwnerOpportunitySignalTrend(
  input: OwnerOpportunitySignalHistoryInput,
  dependencies: OwnerOpportunitySignalHistoryDependencies,
): Promise<MemoryEntry> {
  if (typeof input.ownerUid !== 'string' || !input.ownerUid.trim() || input.ownerUid.length > 256) {
    throw new Error('An authenticated owner is required for opportunity history.');
  }
  if (typeof input.ownerEmail !== 'string' || !input.ownerEmail.trim() || input.ownerEmail.length > 320) {
    throw new Error('An owner email is required for opportunity history.');
  }
  const assertActive = async () => {
    if (input.signal?.aborted || await dependencies.isEmergencyStopped()) {
      throw new Error('Jerry emergency stop interrupted opportunity history.');
    }
  };
  await assertActive();
  const entry = buildOpportunitySignalTrend({
    previous: { ...input.previous, ownerScope: input.ownerUid },
    current: { ...input.current, ownerScope: input.ownerUid },
    comparedAt: input.comparedAt,
  });
  await assertActive();
  const saved = await dependencies.persistForOwner(input.ownerUid, input.ownerEmail, entry);
  await assertActive();
  return saved;
}
