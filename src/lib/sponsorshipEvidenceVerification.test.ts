import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import testRunner from 'node:test';
import { downloadAndVerifySponsorshipEvidence } from './sponsorshipEvidenceVerification.ts';

const ownerUid = 'firebase-owner-123';
const objectId = '123e4567-e89b-42d3-a456-426614174000';
const bytes = Buffer.from('verified sponsorship evidence bytes');
const digest = createHash('sha256').update(bytes).digest('hex');
const ownerHash = createHash('sha256').update(ownerUid, 'utf8').digest('hex');
const metadata = {
  id: objectId,
  objectKey: `owners/${ownerHash}/uploads/${objectId}`,
  byteSize: bytes.length,
  contentSha256: digest,
};
const signGet = (request: { method: 'GET'; bucket: string; objectKey: string; expiresInSeconds: number }) => {
  assert.equal(request.method, 'GET');
  assert.equal(request.bucket, 'jerry-private-storage');
  assert.equal(request.objectKey, metadata.objectKey);
  assert.equal(request.expiresInSeconds, 120);
  return { url: 'https://private-storage.invalid/signed-get' };
};
const response = (body: Uint8Array, status = 200, headers?: HeadersInit) =>
  new Response(Uint8Array.from(body).buffer as ArrayBuffer, { status, headers });

testRunner('downloads private owner-bound evidence and confirms exact byte digest', async () => {
  let requestedUrl = '';
  const result = await downloadAndVerifySponsorshipEvidence(ownerUid, 'jerry-private-storage', metadata, {
    signGet,
    fetchImpl: async (url, init) => {
      requestedUrl = String(url);
      assert.equal(init?.method, 'GET');
      assert.equal(init?.redirect, 'error');
      return response(bytes, 200, { 'content-length': String(bytes.length) });
    },
  });
  assert.equal(requestedUrl, 'https://private-storage.invalid/signed-get');
  assert.deepEqual(result, {
    objectId,
    objectKey: metadata.objectKey,
    byteSize: bytes.length,
    contentSha256: digest,
  });
});

testRunner('rejects legacy evidence without a recorded upload digest before download', async () => {
  let fetched = false;
  await assert.rejects(downloadAndVerifySponsorshipEvidence(ownerUid, 'jerry-private-storage', {
    ...metadata, contentSha256: null,
  }, {
    signGet,
    fetchImpl: async () => { fetched = true; return response(bytes); },
  }), /re-upload is required/);
  assert.equal(fetched, false);
});

testRunner('rejects evidence whose key is not derived from the authenticated owner', async () => {
  await assert.rejects(downloadAndVerifySponsorshipEvidence('another-owner', 'jerry-private-storage', metadata, {
    signGet, fetchImpl: async () => response(bytes),
  }), /not bound to the authenticated owner/);
});

testRunner('rejects changed stored bytes even when the object remains readable', async () => {
  await assert.rejects(downloadAndVerifySponsorshipEvidence(ownerUid, 'jerry-private-storage', metadata, {
    signGet, fetchImpl: async () => response(Buffer.from('tampered evidence')),
  }), /immutable upload digest/);
});

testRunner('rejects failed downloads and declared size mismatches', async () => {
  await assert.rejects(downloadAndVerifySponsorshipEvidence(ownerUid, 'jerry-private-storage', metadata, {
    signGet, fetchImpl: async () => response(new Uint8Array(), 404),
  }), /could not be retrieved/);
  await assert.rejects(downloadAndVerifySponsorshipEvidence(ownerUid, 'jerry-private-storage', metadata, {
    signGet, fetchImpl: async () => response(bytes, 200, { 'content-length': '1' }),
  }), /size does not match/);
});

testRunner('rejects a response larger than the metadata permits', async () => {
  await assert.rejects(downloadAndVerifySponsorshipEvidence(ownerUid, 'jerry-private-storage', metadata, {
    signGet, fetchImpl: async () => response(Buffer.concat([bytes, Buffer.from('extra')])),
  }), /exceeds its recorded size limit/);
});
