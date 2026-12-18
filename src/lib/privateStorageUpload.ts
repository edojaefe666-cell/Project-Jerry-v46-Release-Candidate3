export interface PrivateStorageUploadInput<TMetadata> {
  ownerUid: string;
  ownerEmail: string;
  objectId: string;
  objectKey: string;
  contentType: string;
  fileName: string;
  body: Uint8Array;
  byteSize: number;
}

export interface PrivateStorageUploadDependencies<TMetadata> {
  withExecutionLease: <T>(work: () => Promise<T>) => Promise<T>;
  uploadStoredObject: (input: Pick<PrivateStorageUploadInput<TMetadata>, 'objectKey' | 'contentType' | 'body'>) => Promise<boolean>;
  recordOwnerMetadata: (input: PrivateStorageUploadInput<TMetadata>) => Promise<TMetadata>;
  deleteStoredObject: (objectKey: string) => Promise<void>;
  recordCleanupFailure: (input: { ownerUid: string; objectId: string; objectKey: string; failureCategory: 'metadata_persistence_and_object_cleanup_failed' }) => Promise<void>;
}

/**
 * Keep upload, metadata persistence, and compensating deletion inside the
 * same durable execution lease so the owner Emergency STOP cannot race them.
 */
export async function uploadPrivateStorageObject<TMetadata>(
  input: PrivateStorageUploadInput<TMetadata>,
  dependencies: PrivateStorageUploadDependencies<TMetadata>,
): Promise<{ stored: false } | { stored: true; metadata: TMetadata }> {
  return dependencies.withExecutionLease(async () => {
    const uploaded = await dependencies.uploadStoredObject({
      objectKey: input.objectKey,
      contentType: input.contentType,
      body: input.body,
    });
    if (!uploaded) return { stored: false };

    try {
      const metadata = await dependencies.recordOwnerMetadata(input);
      return { stored: true, metadata };
    } catch (error) {
      try {
        await dependencies.deleteStoredObject(input.objectKey);
      } catch {
        // Preserve the metadata error and record a sanitized recovery signal.
        try {
          await dependencies.recordCleanupFailure({
            ownerUid: input.ownerUid,
            objectId: input.objectId,
            objectKey: input.objectKey,
            failureCategory: 'metadata_persistence_and_object_cleanup_failed',
          });
        } catch {
          // Keep the original metadata error if the audit store is also unavailable.
        }
      }
      throw error;
    }
  });
}
