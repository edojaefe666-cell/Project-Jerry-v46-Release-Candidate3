import assert from 'node:assert/strict';
import testRunner from 'node:test';
import { uploadPrivateStorageObject, type PrivateStorageUploadDependencies } from './privateStorageUpload.ts';

const input = {
  ownerUid: 'owner-a',
  ownerEmail: 'owner-a@example.test',
  objectId: '123e4567-e89b-42d3-a456-426614174000',
  objectKey: 'owners/owner-a/uploads/file-1',
  contentType: 'text/plain',
  fileName: 'notes.txt',
  body: new Uint8Array([1, 2, 3]),
  byteSize: 3,
};

function dependencies(overrides: Partial<PrivateStorageUploadDependencies<{ id: string }>> = {}) {
  const calls: string[] = [];
  const deps: PrivateStorageUploadDependencies<{ id: string }> = {
    withExecutionLease: async <T>(work: () => Promise<T>): Promise<T> => {
      calls.push('lease:acquired');
      try { return await work(); } finally { calls.push('lease:released'); }
    },
    uploadStoredObject: async ({ objectKey }) => {
      calls.push(`upload:${objectKey}`);
      return true;
    },
    recordOwnerMetadata: async (value) => {
      calls.push(`metadata:${value.objectId}`);
      return { id: value.objectId };
    },
    deleteStoredObject: async (objectKey) => { calls.push(`cleanup:${objectKey}`); },
    recordCleanupFailure: async (value) => { calls.push(`audit:${value.failureCategory}:${value.objectId}`); },
    ...overrides,
  };
  return { deps, calls };
}

testRunner('keeps upload and metadata persistence inside the same execution lease', async () => {
  const { deps, calls } = dependencies();
  const result = await uploadPrivateStorageObject(input, deps);
  assert.deepEqual(result, { stored: true, metadata: { id: input.objectId } });
  assert.deepEqual(calls, [
    'lease:acquired',
    `upload:${input.objectKey}`,
    `metadata:${input.objectId}`,
    'lease:released',
  ]);
});

testRunner('a rejected Emergency STOP lease prevents upload and metadata persistence', async () => {
  const { deps, calls } = dependencies({
    withExecutionLease: async () => {
      calls.push('lease:blocked');
      throw new Error('Jerry shared emergency stop is engaged.');
    },
  });
  await assert.rejects(uploadPrivateStorageObject(input, deps), /emergency stop is engaged/);
  assert.deepEqual(calls, ['lease:blocked']);
});

testRunner('does not persist metadata when object storage rejects an upload', async () => {
  const { deps, calls } = dependencies({
    uploadStoredObject: async () => {
      calls.push('upload:rejected');
      return false;
    },
  });
  const result = await uploadPrivateStorageObject(input, deps);
  assert.deepEqual(result, { stored: false });
  assert.deepEqual(calls, ['lease:acquired', 'upload:rejected', 'lease:released']);
});

testRunner('compensating object deletion remains inside the lease when metadata persistence fails', async () => {
  const { deps, calls } = dependencies({
    recordOwnerMetadata: async () => {
      calls.push('metadata:failed');
      throw new Error('database unavailable');
    },
  });
  await assert.rejects(uploadPrivateStorageObject(input, deps), /database unavailable/);
  assert.deepEqual(calls, [
    'lease:acquired',
    `upload:${input.objectKey}`,
    'metadata:failed',
    `cleanup:${input.objectKey}`,
    'lease:released',
  ]);
});

testRunner('records an owner-scoped recovery signal inside the lease when compensation fails', async () => {
  const { deps, calls } = dependencies({
    recordOwnerMetadata: async () => { calls.push('metadata:failed'); throw new Error('metadata failed'); },
    deleteStoredObject: async () => { calls.push('cleanup:failed'); throw new Error('storage cleanup failed'); },
    recordCleanupFailure: async (value) => {
      calls.push(`audit:${value.ownerUid}:${value.objectId}:${value.objectKey}:${value.failureCategory}`);
    },
  });
  await assert.rejects(uploadPrivateStorageObject(input, deps), /metadata failed/);
  assert.deepEqual(calls, [
    'lease:acquired', `upload:${input.objectKey}`, 'metadata:failed', 'cleanup:failed',
    `audit:${input.ownerUid}:${input.objectId}:${input.objectKey}:metadata_persistence_and_object_cleanup_failed`,
    'lease:released',
  ]);
});

testRunner('preserves the original metadata error when both compensation and audit recording fail', async () => {
  const { deps, calls } = dependencies({
    recordOwnerMetadata: async () => { throw new Error('metadata failed'); },
    deleteStoredObject: async () => { throw new Error('storage cleanup failed'); },
    recordCleanupFailure: async () => { calls.push('audit:failed'); throw new Error('audit store unavailable'); },
  });
  await assert.rejects(uploadPrivateStorageObject(input, deps), /metadata failed/);
  assert.equal(calls.at(-1), 'lease:released');
});
