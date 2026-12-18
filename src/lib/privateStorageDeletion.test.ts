import assert from 'node:assert/strict';
import testRunner from 'node:test';
import { deletePrivateStorageObject, type PrivateStorageDeletionDependencies } from './privateStorageDeletion.ts';

const ownerUid = 'owner-a';
const ownerEmail = 'owner-a@example.test';
const objectId = '123e4567-e89b-42d3-a456-426614174000';

function dependencies(overrides: Partial<PrivateStorageDeletionDependencies> = {}) {
  const calls: string[] = [];
  const deps: PrivateStorageDeletionDependencies = {
    getMetadataForOwner: async (uid, email, id) => {
      calls.push(`lookup:${uid}:${email}:${id}`);
      return { objectKey: 'owners/owner-a/uploads/file-1' };
    },
    withExecutionLease: async <T>(work: () => Promise<T>): Promise<T> => {
      calls.push('lease:acquired');
      try { return await work(); } finally { calls.push('lease:released'); }
    },
    deleteStoredObject: async (key) => { calls.push(`object-delete:${key}`); },
    deleteOwnerMetadata: async (uid, email, id) => {
      calls.push(`metadata-delete:${uid}:${email}:${id}`);
      return true;
    },
    ...overrides,
  };
  return { deps, calls };
}

testRunner('looks up owner metadata and deletes object plus row inside one execution lease', async () => {
  const { deps, calls } = dependencies();
  const deleted = await deletePrivateStorageObject(ownerUid, ownerEmail, objectId, deps);
  assert.equal(deleted, true);
  assert.deepEqual(calls, [
    'lease:acquired',
    `lookup:${ownerUid}:${ownerEmail}:${objectId}`,
    'object-delete:owners/owner-a/uploads/file-1',
    `metadata-delete:${ownerUid}:${ownerEmail}:${objectId}`,
    'lease:released',
  ]);
});

testRunner('checks for missing owner metadata inside the lease without deleting anything', async () => {
  const { deps, calls } = dependencies({
    getMetadataForOwner: async (uid) => {
      calls.push(`lookup:${uid}`);
      return null;
    },
  });
  const deleted = await deletePrivateStorageObject('different-owner', ownerEmail, objectId, deps);
  assert.equal(deleted, false);
  assert.deepEqual(calls, ['lease:acquired', 'lookup:different-owner', 'lease:released']);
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
  assert.equal(calls.some((call) => call.startsWith('metadata-delete:')), false);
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

testRunner('a rejected execution lease prevents metadata lookup and all deletion work', async () => {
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
  assert.deepEqual(calls, ['lease:blocked']);
});

testRunner('a retry can remove stale metadata after object deletion already succeeded', async () => {
  let metadataExists = true;
  let objectExists = true;
  let failMetadataDeleteOnce = true;
  const calls: string[] = [];
  const deps: PrivateStorageDeletionDependencies = {
    withExecutionLease: async <T>(work: () => Promise<T>): Promise<T> => work(),
    getMetadataForOwner: async () => metadataExists ? { objectKey: 'owners/owner-a/uploads/file-1' } : null,
    deleteStoredObject: async () => {
      calls.push(objectExists ? 'object:deleted' : 'object:already-absent');
      objectExists = false; // The real adapter treats storage HTTP 404 as success.
    },
    deleteOwnerMetadata: async () => {
      if (failMetadataDeleteOnce) {
        failMetadataDeleteOnce = false;
        calls.push('metadata:temporary-failure');
        return false;
      }
      metadataExists = false;
      calls.push('metadata:deleted');
      return true;
    },
  };

  await assert.rejects(
    deletePrivateStorageObject(ownerUid, ownerEmail, objectId, deps),
    /metadata could not be removed/,
  );
  assert.equal(metadataExists, true);
  assert.equal(objectExists, false);

  assert.equal(await deletePrivateStorageObject(ownerUid, ownerEmail, objectId, deps), true);
  assert.deepEqual(calls, ['object:deleted', 'metadata:temporary-failure', 'object:already-absent', 'metadata:deleted']);
  assert.equal(metadataExists, false);
});
