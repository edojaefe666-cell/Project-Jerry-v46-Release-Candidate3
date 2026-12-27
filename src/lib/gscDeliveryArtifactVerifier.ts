import { createHash } from 'node:crypto';
import { matchesPrivateStorageContentType } from './privateFileValidation.ts';

const MAX_DELIVERY_ARTIFACT_BYTES = 8 * 1024 * 1024;

export type GscDeliveryArtifactMetadata = {
  byteSize: number;
  contentType: string;
};

/**
 * Verify bytes retrieved by the trusted server from private storage before
 * recording delivery. Metadata and client-supplied digests are not evidence
 * that the stored object contains those bytes.
 */
export function verifyGscDeliveryArtifactBytes(
  metadata: GscDeliveryArtifactMetadata,
  bytes: Uint8Array,
): { sha256: string; byteSize: number; contentType: string } {
  if (!Number.isSafeInteger(metadata?.byteSize) || metadata.byteSize < 1 ||
      metadata.byteSize > MAX_DELIVERY_ARTIFACT_BYTES) {
    throw new Error('Stored delivery artifact size is invalid.');
  }
  if (!(bytes instanceof Uint8Array) || bytes.byteLength !== metadata.byteSize ||
      bytes.byteLength < 1 || bytes.byteLength > MAX_DELIVERY_ARTIFACT_BYTES) {
    throw new Error('Stored delivery artifact bytes do not match their metadata.');
  }
  if (typeof metadata.contentType !== 'string' ||
      !matchesPrivateStorageContentType(Buffer.from(bytes), metadata.contentType)) {
    throw new Error('Stored delivery artifact content does not match its declared type.');
  }

  return {
    sha256: createHash('sha256').update(bytes).digest('hex'),
    byteSize: bytes.byteLength,
    contentType: metadata.contentType,
  };
}
