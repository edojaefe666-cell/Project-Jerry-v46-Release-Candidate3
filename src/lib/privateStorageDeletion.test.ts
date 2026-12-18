import assert from 'node:assert/strict';
import testRunner from 'node:test';
import { deletePrivateStorageObject, type PrivateStorageDeletionDependencies } from './privateStorageDeletion.ts';

const ownerUid = 'owner-a';
const ownerEmail = 'owner-a@example.test';
const objectId = '123e4567-e89b-42d3-a456-426614174000';

function dependencies(overrides: Partial<PrivateStorageDeletionDependencies> = {}) {
  const calls: string[] = [];
  const deps = {
    getMetadataForOwner: async (uid: string, email: string, id: string) => {
      calls.push(`lookup:${uid}:${email}:${id}`);
      return { objectKey: 'owners/owner-a/uploads/file-1' };
    },
    withExecutionLease: async <T>(work: () => Promise<T>): Promise<T> => {
      calls.push('lease:acquired');
      try { return await work(); } finally { calls.push('lease:released'); }
    },
    deleteStoredObject: async (key: string) => { calls.push(`object-delete:${key}`); },
    deleteOwnerMetadata: async (uid: string, email: string, id: string) => {
      calls.push(`metadata-delete:${uid}:${email}:${id}`);
      return true;
    },
    ...overrides,
  };
  return { deps, calls };
}

testRunner('deletes the object and owner metadata inside the same execution lease', async () => {
  const { deps, calls } = dependencies();
  const deleted = await deletePrivateStorageObject(ownerUid, ownerEmail, objectId, deps);
  assert.equal(deleted, true);
  assert.deepEqual(calls, [
    `lookup:${ownerUid}:${ownerEmail}:${objectId}`,
    'lease:acquired',
    'object-delete:owners/owner-a/uploads/file-1',
    `metadata-delete:${ownerUid}:${ownerEmail}:${objectId}`,
    'lease:released',
  ]);
});

testRunner('does not acquire a lease or delete anything when owner-scoped lookup misses', async () => {
  const { deps, calls } = dependencies({
    getMetadataForOwner: async (uid: string) => {
      calls.push(`lookup:${uid}`);
      return null;
    },
  });
  const deleted = await deletePrivateStorageObject('different-owner', ownerEmail, objectId, deps);
  assert.equal(deleted, false);
  assert.deepEqual(calls, ['lookup:different-owner']);
});

testRunner('does not remove metadata when external object deletion fails', async () => {
  const { deps, calls } = dependencies({
    deleteStoredObject: async () => {
      calls.push('object-delete:failed');
      throw new Error('storage unavailable');
    },
  });
  await assert.rejects(
    deletePrivateStorageObject(ownerUid, ownerEmail, objectId, deps),
    /storage unavailable/,
  );
  assert.equal(calls.includes('metadata-delete:owner-a:owner-a@example.test:123e4567-e89b-42d3-a456-426614174000'), false);
  assert.equal(calls.at(-1), 'lease:released');
});

testRunner('retains metadata and reports failure when metadata removal is not confirmed', async () => {
  const { deps, calls } = dependencies({
    deleteOwnerMetadata: async () => {
      calls.push('metadata-delete:unconfirmed');
      return false;
    },
  });
  await assert.rejects(
    deletePrivateStorageObject(ownerUid, ownerEmail, objectId, deps),
    /metadata could not be removed/,
  );
  assert.equal(calls.at(-1), 'lease:released');
});

testRunner('a rejected execution lease prevents external and metadata deletion', async () => {
  const { deps, calls } = dependencies({
    withExecutionLease: async () => {
      calls.push('lease:blocked');
      throw new Error('Jerry shared emergency stop is engaged.');
    },
  });
  await assert.rejects(
    deletePrivateStorageObject(ownerUid, ownerEmail, objectId, deps),
    /emergency stop is engaged/,
  );
  assert.equal(calls.includes('object-delete:owners/owner-a/uploads/file-1'), false);
  assert.equal(calls.some((call) => call.startsWith('metadata-delete:')), false);
});
