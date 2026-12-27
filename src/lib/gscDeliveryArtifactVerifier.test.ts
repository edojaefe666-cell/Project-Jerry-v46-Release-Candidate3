import assert from 'node:assert/strict';
import testRunner from 'node:test';
import { createHash } from 'node:crypto';
import { verifyGscDeliveryArtifactBytes } from './gscDeliveryArtifactVerifier.ts';

testRunner('verifies stored delivery bytes and returns their server-computed SHA-256', () => {
  const bytes = Buffer.from('%PDF-1.7\nJerry deliverable');
  const result = verifyGscDeliveryArtifactBytes(
    { byteSize: bytes.byteLength, contentType: 'application/pdf' },
    bytes,
  );
  assert.deepEqual(result, {
    sha256: createHash('sha256').update(bytes).digest('hex'),
    byteSize: bytes.byteLength,
    contentType: 'application/pdf',
  });
});

testRunner('rejects storage bytes whose length differs from persisted metadata', () => {
  assert.throws(
    () => verifyGscDeliveryArtifactBytes(
      { byteSize: 100, contentType: 'application/pdf' },
      Buffer.from('%PDF-1.7'),
    ),
    /do not match their metadata/,
  );
});

testRunner('rejects invalid sizes, oversized objects and MIME mismatches', () => {
  assert.throws(
    () => verifyGscDeliveryArtifactBytes({ byteSize: 0, contentType: 'text/plain' }, Buffer.from('x')),
    /size is invalid/,
  );
  assert.throws(
    () => verifyGscDeliveryArtifactBytes(
      { byteSize: 8 * 1024 * 1024 + 1, contentType: 'text/plain' },
      Buffer.alloc(8 * 1024 * 1024 + 1, 0x61),
    ),
    /size is invalid/,
  );
  const bytes = Buffer.from('%PDF-1.7');
  assert.throws(
    () => verifyGscDeliveryArtifactBytes(
      { byteSize: bytes.byteLength, contentType: 'image/png' },
      bytes,
    ),
    /does not match its declared type/,
  );
});
