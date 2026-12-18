import assert from 'node:assert/strict';
import testRunner from 'node:test';
import { matchesPrivateStorageContentType } from './privateFileValidation.ts';

testRunner('accepts matching JPEG, PNG, WebP and PDF signatures', () => {
  assert.equal(matchesPrivateStorageContentType(Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'image/jpeg'), true);
  assert.equal(matchesPrivateStorageContentType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png'), true);
  assert.equal(matchesPrivateStorageContentType(Buffer.from('RIFF0000WEBP'), 'image/webp'), true);
  assert.equal(matchesPrivateStorageContentType(Buffer.from('%PDF-1.7'), 'application/pdf'), true);
});

testRunner('rejects content whose bytes do not match the declared MIME type', () => {
  const plainText = Buffer.from('not really a PDF');
  assert.equal(matchesPrivateStorageContentType(plainText, 'application/pdf'), false);
  assert.equal(matchesPrivateStorageContentType(plainText, 'image/png'), false);
  assert.equal(matchesPrivateStorageContentType(Buffer.from('%PDF-1.7'), 'image/jpeg'), false);
});

testRunner('accepts valid UTF-8 text and rejects binary or malformed text', () => {
  assert.equal(matchesPrivateStorageContentType(Buffer.from('Jerry notes\nSecond line\tOK'), 'text/plain'), true);
  assert.equal(matchesPrivateStorageContentType(Buffer.from([0x61, 0x00, 0x62]), 'text/plain'), false);
  assert.equal(matchesPrivateStorageContentType(Buffer.from([0xc3, 0x28]), 'text/plain'), false);
});

testRunner('rejects empty buffers and unsupported content types', () => {
  assert.equal(matchesPrivateStorageContentType(Buffer.alloc(0), 'text/plain'), false);
  assert.equal(matchesPrivateStorageContentType(Buffer.from('x'), 'application/octet-stream'), false);
});
