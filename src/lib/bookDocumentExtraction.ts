import { inflateRawSync, inflateSync } from 'node:zlib';

export interface ExtractedBookDocument {
  text: string;
  format: 'text' | 'pdf';
  warnings: string[];
}

function decodePdfLiteral(value: string): string {
  let output = '';
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (char !== '\\') { output += char; continue; }
    const next = value[++i];
    if (next === undefined) break;
    if (next === 'n') output += '\n';
    else if (next === 'r') output += '\n';
    else if (next === 't') output += '\t';
    else if (next === 'b') output += '\b';
    else if (next === 'f') output += '\f';
    else if (next === '\n') { /* PDF line continuation */ }
    else if (next === '\r') { if (value[i + 1] === '\n') i += 1; }
    else if (/[0-7]/.test(next)) {
      let octal = next;
      for (let count = 0; count < 2 && /[0-7]/.test(value[i + 1] ?? ''); count += 1) octal += value[++i];
      output += String.fromCharCode(parseInt(octal, 8));
    } else output += next;
  }
  return output;
}

function decodePdfHex(value: string): string {
  const hex = value.replace(/\s+/g, '');
  if (!/^[0-9a-f]*$/i.test(hex)) return '';
  const padded = hex.length % 2 ? hex + '0' : hex;
  const bytes = Buffer.from(padded, 'hex');
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const chars: string[] = [];
    for (let i = 2; i + 1 < bytes.length; i += 2) chars.push(String.fromCharCode(bytes.readUInt16BE(i)));
    return chars.join('');
  }
  return bytes.toString('latin1');
}

function extractTextOperators(stream: string): string {
  const output: string[] = [];
  const textBlocks = stream.matchAll(/BT([\s\S]*?)ET/g);
  for (const block of textBlocks) {
    const body = block[1];
    const tokens = /\(((?:\\.|[^\\)])*)\)\s*Tj|<([0-9a-f\s]+)>\s*Tj|\[((?:[\s\S]*?))\]\s*TJ/gim;
    for (const match of body.matchAll(tokens)) {
      if (match[1] !== undefined) output.push(decodePdfLiteral(match[1]));
      else if (match[2] !== undefined) output.push(decodePdfHex(match[2]));
      else if (match[3] !== undefined) {
        const pieces = match[3].matchAll(/\(((?:\\.|[^\\)])*)\)|<([0-9a-f\s]+)>/gim);
        for (const piece of pieces) output.push(piece[1] !== undefined ? decodePdfLiteral(piece[1]) : decodePdfHex(piece[2] ?? ''));
      }
    }
    output.push('\n');
  }
  return output.join(' ').replace(/[\t ]+/g, ' ').replace(/ *\n */g, '\n').trim();
}

/**
 * Extract selectable text from ordinary PDFs with unencrypted text content
 * streams, including FlateDecode streams. Image-only/scanned PDFs are rejected
 * rather than silently treated as fully read.
 */
export function extractPdfText(bytes: Uint8Array): ExtractedBookDocument {
  if (bytes.byteLength < 8 || bytes.byteLength > 8 * 1024 * 1024) throw new Error('PDF must be between 8 bytes and 8 MB.');
  const source = Buffer.from(bytes).toString('latin1');
  if (!source.startsWith('%PDF-')) throw new Error('The selected file is not a valid PDF document.');
  if (/\/Encrypt\b/.test(source)) throw new Error('Encrypted PDFs are not supported. Export an unlocked copy first.');
  const warnings: string[] = [];
  const texts: string[] = [];
  let totalDecodedStreamBytes = 0;
  const streamPattern = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (const match of source.matchAll(streamPattern)) {
    const streamStart = (match.index ?? 0) + match[0].indexOf(match[1]);
    const dictionary = source.slice(Math.max(0, (match.index ?? 0) - 1200), match.index ?? 0);
    let decoded = match[1];
    if (/\/FlateDecode\b/.test(dictionary)) {
      try {
        const raw = Buffer.from(bytes).subarray(streamStart, streamStart + Buffer.byteLength(match[1], 'latin1'));
        const remainingBudget = 32 * 1024 * 1024 - totalDecodedStreamBytes;
        if (remainingBudget <= 0) throw new Error('PDF decompression budget exceeded.');
        decoded = inflateSync(raw, { maxOutputLength: Math.min(16 * 1024 * 1024, remainingBudget) }).toString('latin1');
      } catch {
        warnings.push('A compressed PDF stream could not be decoded.');
        continue;
      }
    } else if (/\/(?:DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode)\b/.test(dictionary)) {
      continue;
    }
    totalDecodedStreamBytes += Buffer.byteLength(decoded, 'latin1');
    if (totalDecodedStreamBytes > 32 * 1024 * 1024) throw new Error('Decompressed PDF streams exceed the 32 MB safety budget.');
    const extracted = extractTextOperators(decoded);
    if (extracted) texts.push(extracted);
  }
  const text = texts.join('\n\n').replace(/\u0000/g, '').trim();
  if (text.length < 40) throw new Error('No selectable text was found. This may be a scanned/image-only PDF; OCR is not yet available.');
  if (text.length > 5_000_000) throw new Error('Extracted PDF text exceeds the 5 MB learning limit.');
  if (warnings.length) warnings.push('Some PDF streams were skipped; Jerry will only claim coverage of the text that was successfully extracted.');
  return { text, format: 'pdf', warnings };
}


function zipCrc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function unzipTextEntries(bytes: Uint8Array): Map<string, string> {
  const zip = Buffer.from(bytes);
  const minimumEocdOffset = Math.max(0, zip.length - 65_557);
  let eocd = -1;
  // Search backwards and accept only an EOCD whose declared comment reaches EOF.
  for (let offset = zip.length - 22; offset >= minimumEocdOffset; offset -= 1) {
    if (zip.readUInt32LE(offset) !== 0x06054b50) continue;
    const commentLength = zip.readUInt16LE(offset + 20);
    if (offset + 22 + commentLength === zip.length) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error('The selected EPUB/DOCX file is not a valid ZIP-based document.');
  const diskNumber = zip.readUInt16LE(eocd + 4);
  const directoryDisk = zip.readUInt16LE(eocd + 6);
  const diskEntryCount = zip.readUInt16LE(eocd + 8);
  const entryCount = zip.readUInt16LE(eocd + 10);
  const directorySize = zip.readUInt32LE(eocd + 12);
  const directoryOffset = zip.readUInt32LE(eocd + 16);
  if (diskNumber !== 0 || directoryDisk !== 0 || diskEntryCount !== entryCount ||
      entryCount === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    throw new Error('Multi-disk and ZIP64 book archives are not supported.');
  }
  const directoryEnd = directoryOffset + directorySize;
  if (entryCount > 300 || directoryOffset > eocd || directoryEnd !== eocd) {
    throw new Error('The book archive contains too many entries or an invalid directory boundary.');
  }
  const entries = new Map<string, string>();
  const names = new Set<string>();
  const localRanges: Array<{ start: number; end: number }> = [];
  let cursor = directoryOffset;
  let totalUncompressed = 0;
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > directoryEnd || zip.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('The book archive directory is malformed.');
    }
    const flags = zip.readUInt16LE(cursor + 8);
    const method = zip.readUInt16LE(cursor + 10);
    const expectedCrc = zip.readUInt32LE(cursor + 16);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const uncompressedSize = zip.readUInt32LE(cursor + 24);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const diskStart = zip.readUInt16LE(cursor + 34);
    const localOffset = zip.readUInt32LE(cursor + 42);
    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLength;
    const entryEnd = nameEnd + extraLength + commentLength;
    if (!nameLength || entryEnd > directoryEnd || diskStart !== 0 ||
        compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error('The book archive contains unsupported or malformed entry metadata.');
    }
    const nameBytes = zip.subarray(nameStart, nameEnd);
    let name: string;
    try { name = new TextDecoder('utf-8', { fatal: true }).decode(nameBytes); }
    catch { throw new Error('The book archive contains a filename with unsupported encoding.'); }
    cursor = entryEnd;
    if (!name || name.startsWith('/') || name.startsWith('\\') || /^[a-z]:/i.test(name) ||
        name.includes('\u0000') || name.split(/[\\/]/).includes('..')) {
      throw new Error('The book archive contains an unsafe entry path.');
    }
    if (names.has(name)) throw new Error('The book archive contains duplicate entry names.');
    names.add(name);
    if (flags & 0x0001 || flags & 0x0040) throw new Error('Encrypted book archive entries are not supported.');
    if (uncompressedSize > 16 * 1024 * 1024 ||
        totalUncompressed + uncompressedSize > 32 * 1024 * 1024) {
      throw new Error('The decompressed book archive exceeds the safe extraction limit.');
    }
    if (localOffset + 30 > directoryOffset || zip.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('The book archive entry header is invalid.');
    }
    const localFlags = zip.readUInt16LE(localOffset + 6);
    const localMethod = zip.readUInt16LE(localOffset + 8);
    const localCrc = zip.readUInt32LE(localOffset + 14);
    const localCompressedSize = zip.readUInt32LE(localOffset + 18);
    const localUncompressedSize = zip.readUInt32LE(localOffset + 22);
    const localNameLength = zip.readUInt16LE(localOffset + 26);
    const localExtraLength = zip.readUInt16LE(localOffset + 28);
    const localNameStart = localOffset + 30;
    const localNameEnd = localNameStart + localNameLength;
    const dataStart = localNameEnd + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (localFlags !== flags || localMethod !== method || localNameLength !== nameLength ||
        localNameEnd > directoryOffset || !zip.subarray(localNameStart, localNameEnd).equals(nameBytes) ||
        dataStart > directoryOffset || dataEnd > directoryOffset || dataEnd > zip.length) {
      throw new Error('The book archive local and central entry headers do not agree.');
    }
    // Bit 3 permits a data descriptor after the compressed bytes. Validate
    // that descriptor against the central directory and include it in overlap
    // detection; otherwise require matching local-header integrity metadata.
    let localRangeEnd = dataEnd;
    if (flags & 0x0008) {
      let descriptorOffset = dataEnd;
      if (descriptorOffset + 12 > directoryOffset) {
        throw new Error('The book archive data descriptor is truncated.');
      }
      if (zip.readUInt32LE(descriptorOffset) === 0x08074b50) descriptorOffset += 4;
      if (descriptorOffset + 12 > directoryOffset ||
          zip.readUInt32LE(descriptorOffset) !== expectedCrc ||
          zip.readUInt32LE(descriptorOffset + 4) !== compressedSize ||
          zip.readUInt32LE(descriptorOffset + 8) !== uncompressedSize) {
        throw new Error('The book archive data descriptor does not match its central directory.');
      }
      localRangeEnd = descriptorOffset + 12;
    } else if (localCrc !== expectedCrc || localCompressedSize !== compressedSize ||
        localUncompressedSize !== uncompressedSize) {
      throw new Error('The book archive local entry integrity metadata does not match.');
    }
    localRanges.push({ start: localOffset, end: localRangeEnd });
    const compressed = zip.subarray(dataStart, dataEnd);
    let decoded: Buffer;
    if (method === 0) decoded = Buffer.from(compressed);
    else if (method === 8) decoded = inflateRawSync(compressed, { maxOutputLength: 16 * 1024 * 1024 });
    else throw new Error(`Unsupported book archive compression method ${method}; refusing incomplete source coverage.`);
    if (decoded.length !== uncompressedSize || zipCrc32(decoded) !== expectedCrc) {
      throw new Error('A book archive entry failed its integrity check.');
    }
    totalUncompressed += decoded.length;
    if (!name.endsWith('/') && /\\.(?:xml|xhtml|html|htm|opf)$/i.test(name)) {
      entries.set(name, decoded.toString('utf8'));
    }
  }
  if (cursor !== directoryEnd) throw new Error('The book archive directory contains unexpected trailing data.');
  localRanges.sort((a, b) => a.start - b.start);
  for (let index = 1; index < localRanges.length; index += 1) {
    if (localRanges[index - 1].end > localRanges[index].start) {
      throw new Error('The book archive contains overlapping local entries.');
    }
  }
  return entries;
}

function decodeXmlText(value: string): string {
  return value.replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, decimal: string) => String.fromCodePoint(parseInt(decimal, 10)))
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

function stripDocumentMarkup(xml: string): string {
  return decodeXmlText(xml.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, ' ')
    .replace(/<w:tab\b[^>]*\/?\s*>/gi, '\t')
    .replace(/<(?:w:br|br)\b[^>]*\/?\s*>/gi, '\n')
    .replace(/<\/(?:w:p|p|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n'))
    .replace(/\u0000/g, '').trim();
}

function extractZipBookText(bytes: Uint8Array, format: 'docx' | 'epub'): ExtractedBookDocument {
  const entries = unzipTextEntries(bytes);
  let ordered: string[] = [];
  if (format === 'docx') {
    const main = entries.get('word/document.xml');
    if (!main) throw new Error('The DOCX archive has no readable Word document body.');
    ordered = [main, ...['word/footnotes.xml', 'word/endnotes.xml'].map(name => entries.get(name)).filter((value): value is string => !!value)];
  } else {
    const opfName = [...entries.keys()].find(name => name.toLowerCase().endsWith('.opf'));
    if (opfName) {
      const opf = entries.get(opfName)!;
      const manifest = new Map<string, string>();
      for (const match of opf.matchAll(/<item\b[^>]*\bid=["']([^"']+)["'][^>]*\bhref=["']([^"']+)["'][^>]*>/gi)) manifest.set(match[1], match[2]);
      const base = opfName.includes('/') ? opfName.slice(0, opfName.lastIndexOf('/') + 1) : '';
      for (const match of opf.matchAll(/<itemref\b[^>]*\bidref=["']([^"']+)["'][^>]*\/?\s*>/gi)) {
        const href = manifest.get(match[1]);
        if (!href) continue;
        const path = (base + decodeURIComponent(href.split('#')[0])).replace(/\/+/g, '/');
        const chapter = entries.get(path);
        if (chapter) ordered.push(chapter);
      }
    }
    if (!ordered.length) ordered = [...entries.entries()].filter(([name]) => /\.(?:xhtml|html|htm)$/i.test(name)).sort(([a], [b]) => a.localeCompare(b)).map(([, value]) => value);
  }
  const text = ordered.map(stripDocumentMarkup).filter(Boolean).join('\n\n').trim();
  if (text.length < 40) throw new Error('No readable book text was found in the selected archive.');
  if (text.length > 5_000_000) throw new Error('Extracted book text exceeds the 5 MB learning limit.');
  return { text, format: 'text', warnings: [] };
}

export function extractBookDocument(input: {
  bytes: Uint8Array;
  fileName: string;
  contentType: string;
}): ExtractedBookDocument {
  const name = input.fileName.toLowerCase();
  const type = input.contentType.toLowerCase();
  if (input.bytes.byteLength < 1 || input.bytes.byteLength > 8 * 1024 * 1024) throw new Error('Book file must be smaller than 8 MB.');
  if (type === 'application/pdf' || name.endsWith('.pdf')) return extractPdfText(input.bytes);
  if (type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || name.endsWith('.docx')) return extractZipBookText(input.bytes, 'docx');
  if (type === 'application/epub+zip' || name.endsWith('.epub')) return extractZipBookText(input.bytes, 'epub');
  if (type === 'text/plain' || type === 'text/markdown' || name.endsWith('.txt') || name.endsWith('.md')) {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(input.bytes).replace(/^\uFEFF/, '').trim();
    if (!text) throw new Error('The selected text document is empty.');
    if (text.length > 5_000_000) throw new Error('Book text exceeds the 5 MB learning limit.');
    return { text, format: 'text', warnings: [] };
  }
  throw new Error('Supported book formats are selectable-text PDF, TXT, Markdown, EPUB and DOCX. Scanned-PDF OCR is not yet available.');
}
