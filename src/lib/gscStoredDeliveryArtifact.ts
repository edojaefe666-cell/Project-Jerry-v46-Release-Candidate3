import { verifyGscDeliveryArtifactBytes } from './gscDeliveryArtifactVerifier.ts';

export interface GscStoredDeliveryObject {
  id: string;
  objectKey: string;
  contentType: string;
  byteSize: number;
}

export interface GscStoredDeliveryDependencies {
  getOwnerObject: (ownerUid: string, objectId: string) => Promise<GscStoredDeliveryObject | null>;
  downloadPrivateObject: (objectKey: string) => Promise<Uint8Array>;
  persistDelivery: (input: {
    orderId: string;
    ownerUid: string;
    artifactId: string;
    artifactVersion: number;
    artifactSha256: string;
  }) => Promise<{ id: string; status: 'delivered'; deliveryId: string; deliveredAt: string }>;
}

/**
 * Trusted owner delivery path: resolve metadata under the authenticated owner,
 * fetch the actual private object server-side, verify its bytes, then persist
 * the immutable digest against the order. Callers must supply authenticated
 * owner identity; request bodies cannot select an owner.
 */
export async function deliverVerifiedStoredArtifact(
  input: { ownerUid: string; orderId: string; artifactId: string; artifactVersion: number },
  dependencies: GscStoredDeliveryDependencies,
): Promise<{ id: string; status: 'delivered'; deliveryId: string; deliveredAt: string; artifactSha256: string; byteSize: number }> {
  const ownerUid = typeof input?.ownerUid === 'string' ? input.ownerUid.trim() : '';
  const orderId = typeof input?.orderId === 'string' ? input.orderId.trim() : '';
  const artifactId = typeof input?.artifactId === 'string' ? input.artifactId.trim() : '';
  if (!ownerUid || ownerUid.length > 256 || !orderId || orderId.length > 80 ||
      !artifactId || artifactId.length > 200 ||
      !Number.isSafeInteger(input.artifactVersion) || input.artifactVersion < 1) {
    throw new Error('Authenticated delivery request is invalid.');
  }

  const metadata = await dependencies.getOwnerObject(ownerUid, artifactId);
  if (!metadata || metadata.id !== artifactId || !metadata.objectKey ||
      metadata.objectKey.length > 1024) {
    throw new Error('Private artifact was not found for the authenticated owner.');
  }
  const bytes = await dependencies.downloadPrivateObject(metadata.objectKey);
  const verified = verifyGscDeliveryArtifactBytes(
    { byteSize: metadata.byteSize, contentType: metadata.contentType },
    bytes,
  );
  const persisted = await dependencies.persistDelivery({
    orderId, ownerUid, artifactId, artifactVersion: input.artifactVersion,
    artifactSha256: verified.sha256,
  });
  return { ...persisted, artifactSha256: verified.sha256, byteSize: verified.byteSize };
}
