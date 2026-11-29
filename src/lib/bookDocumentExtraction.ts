import { inflateSync } from 'node:zlib';

export interface ExtractedBookDocument {
  text: string;
  format: 'text' | 'pdf';
  warnings: string[];
}

function decodePdfLiteral(value: string): string {
  let output = '';
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (char !== '\\\\') { output += char; continue; }
    const next = value[++i];
    if (next === undefined) break;
    if (next === 'n') output += '\\n';
    else if (next === 'r') output += '\\n';
    else if (next === 't') output += '\\t';
    else if (next === 'b') output += '\\b';
    else if (next === 'f') output += '\\f';
    else if (next === '\\n') { /* PDF line continuation */ }
    else if (next === '\\r') { if (value[i + 1] === '\\n') i += 1; }
    else if (/[0-7]/.test(next)) {
      let octal = next;
      for (let count = 0; count < 2 && /[0-7]/.test(value[i + 1] ?? ''); count += 1) octal += value[++i];
      output += String.fromCharCode(parseInt(octal, 8));
    } else output += next;
  }
  return output;
}

function decodePdfHex(value: string): string {
  const hex = value.replace(/\\s+/g, '');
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
  const textBlocks = stream.matchAll(/BT([\\s\\S]*?)ET/g);
  for (const block of textBlocks) {
    const body = block[1];
    const tokens = /\\(((?:\\\\.|[^\\\\)])*)\\)\\s*Tj|<([0-9a-f\\s]+)>\\s*Tj|\\[((?:[\\s\\S]*?))\\]\\s*TJ/gim;
    for (const match of body.matchAll(tokens)) {
      if (match[1] !== undefined) output.push(decodePdfLiteral(match[1]));
      else if (match[2] !== undefined) output.push(decodePdfHex(match[2]));
      else if (match[3] !== undefined) {
        const pieces = match[3].matchAll(/\\(((?:\\\\.|[^\\\\)])*)\\)|<([0-9a-f\\s]+)>/gim);
        for (const piece of pieces) output.push(piece[1] !== undefined ? decodePdfLiteral(piece[1]) : decodePdfHex(piece[2] ?? ''));
      }
    }
    output.push('\\n');
  }
  return output.join(' ').replace(/[\\t ]+/g, ' ').replace(/ *\\n */g, '\\n').trim();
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
  if (/\\/Encrypt\\b/.test(source)) throw new Error('Encrypted PDFs are not supported. Export an unlocked copy first.');
  const warnings: string[] = [];
  const texts: string[] = [];
  const streamPattern = /stream\\r?\\n([\\s\\S]*?)\\r?\\nendstream/g;
  for (const match of source.matchAll(streamPattern)) {
    const streamStart = (match.index ?? 0) + match[0].indexOf(match[1]);
    const dictionary = source.slice(Math.max(0, (match.index ?? 0) - 1200), match.index ?? 0);
    let decoded = match[1];
    if (/\\/FlateDecode\\b/.test(dictionary)) {
      try {
        const raw = Buffer.from(bytes).subarray(streamStart, streamStart + Buffer.byteLength(match[1], 'latin1'));
        decoded = inflateSync(raw, { maxOutputLength: 16 * 1024 * 1024 }).toString('latin1');
      } catch {
        warnings.push('A compressed PDF stream could not be decoded.');
        continue;
      }
    } else if (/\\/(?:DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode)\\b/.test(dictionary)) {
      continue;
    }
    const extracted = extractTextOperators(decoded);
    if (extracted) texts.push(extracted);
  }
  const text = texts.join('\\n\\n').replace(/\\u0000/g, '').trim();
  if (text.length < 40) throw new Error('No selectable text was found. This may be a scanned/image-only PDF; OCR is not yet available.');
  if (text.length > 5_000_000) throw new Error('Extracted PDF text exceeds the 5 MB learning limit.');
  if (warnings.length) warnings.push('Some PDF streams were skipped; Jerry will only claim coverage of the text that was successfully extracted.');
  return { text, format: 'pdf', warnings };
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
  if (type === 'text/plain' || type === 'text/markdown' || name.endsWith('.txt') || name.endsWith('.md')) {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(input.bytes).replace(/^\\uFEFF/, '').trim();
    if (!text) throw new Error('The selected text document is empty.');
    if (text.length > 5_000_000) throw new Error('Book text exceeds the 5 MB learning limit.');
    return { text, format: 'text', warnings: [] };
  }
  throw new Error('Supported book formats are selectable-text PDF, TXT and Markdown. EPUB, DOCX and scanned-PDF OCR are not yet supported.');
}
