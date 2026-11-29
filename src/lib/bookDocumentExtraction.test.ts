import test from 'node:test';
import assert from 'node:assert/strict';
import { extractBookDocument, extractPdfText } from './bookDocumentExtraction.ts';

test('extracts UTF-8 text and markdown with a normalized BOM', () => {
  const result = extractBookDocument({ bytes: new TextEncoder().encode('\uFEFFA useful lesson'), fileName: 'notes.md', contentType: 'text/markdown' });
  assert.equal(result.text, 'A useful lesson');
  assert.equal(result.format, 'text');
});

test('rejects unsupported and empty documents', () => {
  assert.throws(() => extractBookDocument({ bytes: new Uint8Array([1]), fileName: 'book.epub', contentType: 'application/epub+zip' }), /Supported book formats/);
  assert.throws(() => extractBookDocument({ bytes: new Uint8Array(), fileName: 'empty.txt', contentType: 'text/plain' }), /smaller than 8 MB/);
});

test('extracts uncompressed selectable PDF text operators', () => {
  const pdf = '%PDF-1.4\n1 0 obj << /Length 62 >> stream\nBT (A practical lesson that teaches a durable principle) Tj ET\nendstream\n%%EOF';
  const result = extractPdfText(new TextEncoder().encode(pdf));
  assert.match(result.text, /A practical lesson/);
});

test('rejects image-only and encrypted PDFs rather than claiming full coverage', () => {
  assert.throws(() => extractPdfText(new TextEncoder().encode('%PDF-1.4\n/Encrypt 2 0 R\n')), /Encrypted PDFs/);
  assert.throws(() => extractPdfText(new TextEncoder().encode('%PDF-1.4\nstream\n<image>\nendstream\n%%EOF')), /No selectable text/);
});
