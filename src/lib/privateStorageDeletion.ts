export interface PrivateStorageDeletionMetadata {
  objectKey: string;
}

export interface PrivateStorageDeletionDependencies {
  getMetadataForOwner: (ownerUid: string, ownerEmail: string, objectId: string) => Promise<PrivateStorageDeletionMetadata | null>;
  withExecutionLease: <T>(work: () => Promise<T>) => Promise<T>;
  deleteStoredObject: (objectKey: string) => Promise<void>;
  deleteOwnerMetadata: (ownerUid: string, ownerEmail: string, objectId: string) => Promise<boolean>;
}

/**
 * Delete one owner's private object while holding the shared execution lease.
 * Resolve owner metadata only after acquiring the lease: concurrent deletes
 * are serialized, and a retry after an already-completed delete sees no row.
 *
 * The storage delete dependency must treat an already-absent object as success.
 * This makes the operation recoverable when object deletion succeeds but the
 * subsequent metadata deletion fails: a retry can remove the stale row.
 */
export async function deletePrivateStorageObject(
  ownerUid: string,
  ownerEmail: string,
  objectId: string,
  dependencies: PrivateStorageDeletionDependencies,
): Promise<boolean> {
  return dependencies.withExecutionLease(async () => {
    const metadata = await dependencies.getMetadataForOwner(ownerUid, ownerEmail, objectId);
    if (!metadata) return false;

    await dependencies.deleteStoredObject(metadata.objectKey);
    const removed = await dependencies.deleteOwnerMetadata(ownerUid, ownerEmail, objectId);
    if (!removed) {
      throw new Error('Private file metadata could not be removed.');
    }
    return true;
  });
}
