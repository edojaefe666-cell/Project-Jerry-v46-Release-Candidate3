import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { computeEvidenceContentDigest } from './taskExecutionEvidenceIntegrity.ts';

test('evidence digest is computed over exact UTF-8 bytes',()=>{
  const content='Jerry evidence receipt — amount: 25 USD';
  const result=computeEvidenceContentDigest(content);
  assert.equal(result.computedSha256,createHash('sha256').update(Buffer.from(content,'utf8')).digest('hex'));
  assert.equal(result.contentBytes,Buffer.byteLength(content,'utf8'));
});

test('different evidence bytes produce a different digest',()=>{
  const a=computeEvidenceContentDigest('provider receipt: success');
  const b=computeEvidenceContentDigest('provider receipt: pending');
  assert.notEqual(a.computedSha256,b.computedSha256);
});

test('empty evidence content is rejected',()=>{
  assert.throws(()=>computeEvidenceContentDigest(''),/between 1 byte and 65536 bytes/);
});

test('evidence larger than 64 KiB is rejected using UTF-8 byte length',()=>{
  assert.throws(()=>computeEvidenceContentDigest('x'.repeat(65_537)),/between 1 byte and 65536 bytes/);
});

test('multibyte content is bounded by encoded byte size, not character count',()=>{
  assert.throws(()=>computeEvidenceContentDigest('é'.repeat(32_769)),/between 1 byte and 65536 bytes/);
  const accepted=computeEvidenceContentDigest('é'.repeat(32_768));
  assert.equal(accepted.contentBytes,65_536);
});
