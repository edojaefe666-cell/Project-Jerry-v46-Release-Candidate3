import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { extractBookDocument, extractPdfText } from './bookDocumentExtraction.ts';

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZipWithDataDescriptor(validDescriptor = true): Buffer {
  const original = makeZip([['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>A descriptor-backed Word document.</w:t></w:r></w:p></w:body></w:document>']]);
  const centralOffset = original.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  assert.ok(centralOffset > 0);
  const fileNameLength = original.readUInt16LE(26);
  const dataStart = 30 + fileNameLength;
  const compressedSize = centralOffset - dataStart;
  const uncompressedSize = original.readUInt32LE(22);
  const crc = original.readUInt32LE(14);
  const descriptor = Buffer.alloc(16);
  descriptor.writeUInt32LE(0x08074b50, 0);
  descriptor.writeUInt32LE(validDescriptor ? crc : (crc ^ 1), 4);
  descriptor.writeUInt32LE(compressedSize, 8);
  descriptor.writeUInt32LE(uncompressedSize, 12);
  const result = Buffer.concat([original.subarray(0, centralOffset), descriptor, original.subarray(centralOffset)]);
  result.writeUInt16LE(0x0008, 6);
  result.writeUInt32LE(0, 14);
  result.writeUInt32LE(0, 18);
  result.writeUInt32LE(0, 22);
  const shiftedCentralOffset = centralOffset + descriptor.length;
  result.writeUInt16LE(0x0008, shiftedCentralOffset + 8);
  const eocd = result.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd > shiftedCentralOffset);
  result.writeUInt32LE(shiftedCentralOffset, eocd + 16);
  return result;
}

function makeZip(files: Array<[string, string]>): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, source] of files) {
    const filename = Buffer.from(name, 'utf8');
    const data = Buffer.from(source, 'utf8');
    const compressed = deflateRawSync(data);
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(8, 8);
    header.writeUInt32LE(crc, 14); header.writeUInt32LE(compressed.length, 18); header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(filename.length, 26);
    local.push(header, filename, compressed);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0); record.writeUInt16LE(20, 4); record.writeUInt16LE(20, 6);
    record.writeUInt16LE(8, 10); record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(compressed.length, 20); record.writeUInt32LE(data.length, 24);
    record.writeUInt16LE(filename.length, 28); record.writeUInt32LE(offset, 42);
    central.push(record, filename);
    offset += header.length + filename.length + compressed.length;
  }
  const centralBytes = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBytes.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, centralBytes, end]);
}

test('extracts UTF-8 text and markdown with a normalized BOM', () => {
  const result = extractBookDocument({ bytes: new TextEncoder().encode('\uFEFFA useful lesson'), fileName: 'notes.md', contentType: 'text/markdown' });
  assert.equal(result.text, 'A useful lesson');
  assert.equal(result.format, 'text');
});

test('rejects unsupported and empty documents', () => {
  assert.throws(() => extractBookDocument({ bytes: new Uint8Array([1]), fileName: 'book.rtf', contentType: 'application/rtf' }), /Supported book formats/);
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

test('extracts DOCX body text from compressed Office XML', () => {
  const bytes = makeZip([['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>A durable lesson from a Word document.</w:t></w:r></w:p></w:body></w:document>']]);
  const result = extractBookDocument({ bytes, fileName: 'book.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  assert.match(result.text, /durable lesson/);
});

test('extracts EPUB chapters in spine order from compressed XHTML', () => {
  const bytes = makeZip([
    ['EPUB/package.opf', '<package><manifest><item id="c1" href="chapter1.xhtml"/><item id="c2" href="chapter2.xhtml"/></manifest><spine><itemref idref="c2"/><itemref idref="c1"/></spine></package>'],
    ['EPUB/chapter1.xhtml', '<html><body><p>First chapter lesson.</p></body></html>'],
    ['EPUB/chapter2.xhtml', '<html><body><p>Second chapter lesson with a useful principle.</p></body></html>'],
  ]);
  const result = extractBookDocument({ bytes, fileName: 'book.epub', contentType: 'application/epub+zip' });
  assert.ok(result.text.indexOf('Second chapter') < result.text.indexOf('First chapter'));
});

test('rejects unsupported ZIP compression instead of silently claiming complete book coverage', () => {
  const bytes = makeZip([['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>A durable lesson from a Word document.</w:t></w:r></w:p></w:body></w:document>']]);
  const centralOffset = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  assert.ok(centralOffset >= 0);
  bytes.writeUInt16LE(99, 8);
  bytes.writeUInt16LE(99, centralOffset + 10);
  assert.throws(() => extractBookDocument({
    bytes, fileName: 'book.docx',
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), /Unsupported book archive compression method 99/);
});


test('rejects mismatched local and central ZIP headers', () => {
  const bytes = makeZip([['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>A durable lesson from a Word document.</w:t></w:r></w:p></w:body></w:document>']]);
  bytes.writeUInt16LE(0, 8); // local header says Store; central directory still says Deflate
  assert.throws(() => extractBookDocument({
    bytes, fileName: 'book.docx',
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), /local and central entry headers do not agree/);
});

test('rejects corrupt entry CRC even when both ZIP headers agree', () => {
  const bytes = makeZip([['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>A durable lesson from a Word document.</w:t></w:r></w:p></w:body></w:document>']]);
  const centralOffset = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  assert.ok(centralOffset >= 0);
  bytes.writeUInt32LE(0, 14);
  bytes.writeUInt32LE(0, centralOffset + 16);
  assert.throws(() => extractBookDocument({
    bytes, fileName: 'book.docx',
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), /failed its integrity check/);
});

test('rejects duplicate archive names instead of silently replacing source content', () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>A durable lesson from a Word document.</w:t></w:r></w:p></w:body></w:document>';
  const bytes = makeZip([['word/document.xml', xml], ['word/document.xml', xml]]);
  assert.throws(() => extractBookDocument({
    bytes, fileName: 'book.docx',
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), /duplicate entry names/);
});

test('rejects multi-disk ZIP metadata and invalid central-directory boundaries', () => {
  const bytes = makeZip([['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>A durable lesson from a Word document.</w:t></w:r></w:p></w:body></w:document>']]);
  const eocd = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0);
  const multiDisk = Buffer.from(bytes);
  multiDisk.writeUInt16LE(1, eocd + 4);
  assert.throws(() => extractBookDocument({
    bytes: multiDisk, fileName: 'book.docx',
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), /Multi-disk and ZIP64/);
  const invalidDirectory = Buffer.from(bytes);
  invalidDirectory.writeUInt32LE(invalidDirectory.readUInt32LE(eocd + 12) + 1, eocd + 12);
  assert.throws(() => extractBookDocument({
    bytes: invalidDirectory, fileName: 'book.docx',
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), /invalid directory boundary/);
});

test('rejects Windows-style traversal paths in ZIP entries', () => {
  const bytes = makeZip([['word\\..\\evil.xml', '<w:document><w:body><w:p><w:r><w:t>A durable lesson from a Word document.</w:t></w:r></w:p></w:body></w:document>']]);
  assert.throws(() => extractBookDocument({
    bytes, fileName: 'book.docx',
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), /unsafe entry path/);
});


test('bounds aggregate PDF stream decompression and reports skipped coverage', () => {
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\\n', 'latin1')];
  for (let index = 0; index < 3; index += 1) {
    const payload = Buffer.from(
      'BT (A selectable lesson from a bounded PDF stream.) Tj ET\\n' + 'x'.repeat(11 * 1024 * 1024),
      'latin1',
    );
    chunks.push(
      Buffer.from('<< /Filter /FlateDecode >>\\nstream\\n', 'latin1'),
      deflateSync(payload),
      Buffer.from('\\nendstream\\n', 'latin1'),
    );
  }
  chunks.push(Buffer.from('%%EOF', 'latin1'));
  const result = extractPdfText(Buffer.concat(chunks));
  assert.match(result.text, /selectable lesson/);
  assert.ok(result.warnings.some((warning) => /compressed PDF stream could not be decoded/i.test(warning)));
  assert.ok(result.warnings.some((warning) => /Some PDF streams were skipped/i.test(warning)));
});


test('accepts a valid ZIP data descriptor and verifies its central-directory values', () => {
  const bytes = makeZipWithDataDescriptor();
  const result = extractBookDocument({
    bytes, fileName: 'book.docx',
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  assert.match(result.text, /descriptor-backed Word document/);
});

test('rejects a ZIP data descriptor whose CRC disagrees with the central directory', () => {
  const bytes = makeZipWithDataDescriptor(false);
  assert.throws(() => extractBookDocument({
    bytes, fileName: 'book.docx',
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), /data descriptor does not match/);
});
