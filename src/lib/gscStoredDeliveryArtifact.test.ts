import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { deliverVerifiedStoredArtifact } from './gscStoredDeliveryArtifact.ts';

const pdf = new TextEncoder().encode('%PDF-1.4\\ntrusted test document\\n');

function dependencies(overrides: Record<string, unknown> = {}) {
  return {
    getOwnerObject: vi.fn(async (ownerUid: string, objectId: string) => ({
      id: objectId, objectKey: `owners/${ownerUid}/uploads/${objectId}`,
      contentType: 'application/pdf', byteSize: pdf.byteLength,
    })),
    downloadPrivateObject: vi.fn(async () => pdf),
    persistDelivery: vi.fn(async (input: { orderId: string; ownerUid: string; artifactId: string; artifactVersion: number; artifactSha256: string }) => ({
      id: input.orderId, status: 'delivered' as const, deliveryId: 'delivery-1', deliveredAt: '2026-12-28T00:00:00.000Z',
    })),
    ...overrides,
  };
}

describe('deliverVerifiedStoredArtifact', () => {
  it('hashes bytes fetched by the trusted server before persisting delivery', async () => {
    const deps = dependencies();
    const result = await deliverVerifiedStoredArtifact(
      { ownerUid: 'owner-1', orderId: 'order-1', artifactId: 'file-1', artifactVersion: 1 },
      deps,
    );
    expect(deps.getOwnerObject).toHaveBeenCalledWith('owner-1', 'file-1');
    expect(deps.downloadPrivateObject).toHaveBeenCalledWith('owners/owner-1/uploads/file-1');
    expect(deps.persistDelivery).toHaveBeenCalledWith({
      orderId: 'order-1', ownerUid: 'owner-1', artifactId: 'file-1', artifactVersion: 1,
      artifactSha256: createHash('sha256').update(pdf).digest('hex'),
    });
    expect(result.artifactSha256).toBe(createHash('sha256').update(pdf).digest('hex'));
    expect(result.byteSize).toBe(pdf.byteLength);
  });

  it('does not download or persist when the artifact is not owned by the authenticated owner', async () => {
    const deps = dependencies({ getOwnerObject: vi.fn(async () => null) });
    await expect(deliverVerifiedStoredArtifact(
      { ownerUid: 'owner-1', orderId: 'order-1', artifactId: 'foreign-file', artifactVersion: 1 }, deps,
    )).rejects.toThrow(/not found for the authenticated owner/);
    expect(deps.downloadPrivateObject).not.toHaveBeenCalled();
    expect(deps.persistDelivery).not.toHaveBeenCalled();
  });

  it('does not persist delivery when stored bytes fail verification', async () => {
    const deps = dependencies({ downloadPrivateObject: vi.fn(async () => new TextEncoder().encode('not a PDF')) });
    await expect(deliverVerifiedStoredArtifact(
      { ownerUid: 'owner-1', orderId: 'order-1', artifactId: 'file-1', artifactVersion: 1 }, deps,
    )).rejects.toThrow();
    expect(deps.persistDelivery).not.toHaveBeenCalled();
  });
});
