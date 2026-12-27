import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { deliverVerifiedStoredArtifact } from './gscStoredDeliveryArtifact.ts';

const pdf = new TextEncoder().encode('%PDF-1.4\\ntrusted test document\\n');

function dependencies(overrides: Record<string, unknown> = {}) {
  return {
    getOwnerObject: async (ownerUid: string, objectId: string) => ({
      id: objectId, objectKey: `owners/${ownerUid}/uploads/${objectId}`,
      contentType: 'application/pdf', byteSize: pdf.byteLength,
    }),
    downloadPrivateObject: async (_objectKey: string) => pdf,
    persistDelivery: async (input: { orderId: string; ownerUid: string; artifactId: string; artifactVersion: number; artifactSha256: string }) => ({
      id: input.orderId, status: 'delivered' as const, deliveryId: 'delivery-1', deliveredAt: '2026-12-28T00:00:00.000Z',
    }),
    ...overrides,
  };
}

test('hashes bytes fetched by the trusted server before persisting delivery', async () => {
  const calls: { owner?: unknown[]; download?: unknown[]; persist?: unknown[] } = {};
  const deps = dependencies({
    getOwnerObject: async (...args: [string, string]) => { calls.owner = args; return {
      id: args[1], objectKey: `owners/${args[0]}/uploads/${args[1]}`,
      contentType: 'application/pdf', byteSize: pdf.byteLength,
    }; },
    downloadPrivateObject: async (...args: [string]) => { calls.download = args; return pdf; },
    persistDelivery: async (...args: [{ orderId: string; ownerUid: string; artifactId: string; artifactVersion: number; artifactSha256: string }]) => {
      calls.persist = args; return { id: args[0].orderId, status: 'delivered' as const, deliveryId: 'delivery-1', deliveredAt: '2026-12-28T00:00:00.000Z' };
    },
  });
  const result = await deliverVerifiedStoredArtifact(
    { ownerUid: 'owner-1', orderId: 'order-1', artifactId: 'file-1', artifactVersion: 1 }, deps,
  );
  const digest = createHash('sha256').update(pdf).digest('hex');
  assert.deepEqual(calls.owner, ['owner-1', 'file-1']);
  assert.deepEqual(calls.download, ['owners/owner-1/uploads/file-1']);
  assert.deepEqual(calls.persist, [{ orderId: 'order-1', ownerUid: 'owner-1', artifactId: 'file-1', artifactVersion: 1, artifactSha256: digest }]);
  assert.equal(result.artifactSha256, digest);
  assert.equal(result.byteSize, pdf.byteLength);
});

test('does not download or persist when the artifact is not owned by the authenticated owner', async () => {
  let downloaded = false, persisted = false;
  const deps = dependencies({
    getOwnerObject: async () => null,
    downloadPrivateObject: async () => { downloaded = true; return pdf; },
    persistDelivery: async () => { persisted = true; throw new Error('unexpected'); },
  });
  await assert.rejects(deliverVerifiedStoredArtifact(
    { ownerUid: 'owner-1', orderId: 'order-1', artifactId: 'foreign-file', artifactVersion: 1 }, deps,
  ), /not found for the authenticated owner/);
  assert.equal(downloaded, false);
  assert.equal(persisted, false);
});

test('does not persist delivery when stored bytes fail verification', async () => {
  let persisted = false;
  const deps = dependencies({
    downloadPrivateObject: async () => new TextEncoder().encode('not a PDF'),
    persistDelivery: async () => { persisted = true; throw new Error('unexpected'); },
  });
  await assert.rejects(deliverVerifiedStoredArtifact(
    { ownerUid: 'owner-1', orderId: 'order-1', artifactId: 'file-1', artifactVersion: 1 }, deps,
  ));
  assert.equal(persisted, false);
});

test('rejects unsupported artifact versions before resolving or downloading storage', async () => {
  let resolved = false;
  const deps = dependencies({
    getOwnerObject: async () => { resolved = true; return null; },
  });
  await assert.rejects(deliverVerifiedStoredArtifact(
    { ownerUid: 'owner-1', orderId: 'order-1', artifactId: 'file-1', artifactVersion: 2 }, deps,
  ), /request is invalid/);
  assert.equal(resolved, false);
});
