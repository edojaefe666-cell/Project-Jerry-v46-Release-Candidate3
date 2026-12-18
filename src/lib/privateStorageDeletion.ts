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
 * The metadata lookup is owner-scoped; the external deletion and metadata
 * removal are serialized against the durable emergency-stop transition.
 */
export async function deletePrivateStorageObject(
  ownerUid: string,
  ownerEmail: string,
  objectId: string,
  dependencies: PrivateStorageDeletionDependencies,
): Promise<boolean> {
  const metadata = await dependencies.getMetadataForOwner(ownerUid, ownerEmail, objectId);
  if (!metadata) return false;

  await dependencies.withExecutionLease(async () => {
    await dependencies.deleteStoredObject(metadata.objectKey);
    const removed = await dependencies.deleteOwnerMetadata(ownerUid, ownerEmail, objectId);
    if (!removed) {
      throw new Error('Private file metadata could not be removed.');
    }
  });

  return true;
}
