import { createHash } from 'node:crypto';
import { createNeonStoragePresignedUrl } from './neonStorageSigning.ts';

export interface SponsorshipEvidenceMetadata {
  id: string;
  objectKey: string;
  byteSize: number;
  contentSha256: string | null;
}

export interface VerifiedSponsorshipEvidence {
  objectId: string;
  objectKey: string;
  byteSize: number;
  contentSha256: string;
}

type Dependencies = {
  fetchImpl?: typeof fetch;
  signGet?: (request: {
    method: 'GET';
    bucket: string;
    objectKey: string;
    expiresInSeconds: number;
  }) => { url: string };
};

const MAX_EVIDENCE_BYTES = 8 * 1024 * 1024;

function ownerPrefix(ownerUid: string): string {
  return `owners/${createHash('sha256').update(ownerUid, 'utf8').digest('hex')}/uploads/`;
}

/**
 * Downloads a private object using a short-lived server-signed GET and hashes
 * the returned bytes. The caller must obtain metadata through an owner-scoped
 * DB lookup; this helper independently checks the owner-derived key shape.
 */
export async function downloadAndVerifySponsorshipEvidence(
  ownerUid: string,
  bucket: string,
  metadata: SponsorshipEvidenceMetadata,
  dependencies: Dependencies = {},
): Promise<VerifiedSponsorshipEvidence> {
  if (typeof ownerUid !== 'string' || !ownerUid.trim()) {
    throw new Error('Authenticated evidence owner is required.');
  }
  if (!metadata || typeof metadata.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(metadata.id)) {
    throw new Error('Evidence object identity is invalid.');
  }
  const expectedKey = `${ownerPrefix(ownerUid)}${metadata.id}`;
  if (metadata.objectKey !== expectedKey) {
    throw new Error('Evidence object key is not bound to the authenticated owner.');
  }
  if (typeof metadata.contentSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(metadata.contentSha256)) {
    throw new Error('Evidence has no verified upload digest; re-upload is required.');
  }
  if (!Number.isSafeInteger(metadata.byteSize) || metadata.byteSize < 1 || metadata.byteSize > MAX_EVIDENCE_BYTES) {
    throw new Error('Evidence object size is invalid.');
  }

  const signed = (dependencies.signGet ?? createNeonStoragePresignedUrl)({
    method: 'GET',
    bucket,
    objectKey: metadata.objectKey,
    expiresInSeconds: 120,
  });
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const response = await fetchImpl(signed.url, {
    method: 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('Private evidence could not be retrieved for verification.');
  }
  if (!response.body) throw new Error('Private evidence response had no readable body.');

  const declaredLength = response.headers.get('content-length');
  if (declaredLength !== null && (!/^\\d+$/.test(declaredLength) || Number(declaredLength) !== metadata.byteSize)) {
    await response.body.cancel().catch(() => undefined);
    throw new Error('Retrieved evidence size does not match its owner-bound metadata.');
  }

  const reader = response.body.getReader();
  const digest = createHash('sha256');
  let byteSize = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteSize += value.byteLength;
      if (byteSize > MAX_EVIDENCE_BYTES || byteSize > metadata.byteSize) {
        throw new Error('Retrieved evidence exceeds its recorded size limit.');
      }
      digest.update(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }

  const contentSha256 = digest.digest('hex');
  if (byteSize !== metadata.byteSize || contentSha256 !== metadata.contentSha256) {
    throw new Error('Retrieved evidence does not match its immutable upload digest.');
  }
  return {
    objectId: metadata.id,
    objectKey: metadata.objectKey,
    byteSize,
    contentSha256,
  };
}
