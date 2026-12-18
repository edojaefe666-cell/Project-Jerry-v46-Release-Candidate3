/**
 * Lightweight type-consistency checks only. These magic-byte / UTF-8 checks
 * reject obvious MIME mismatches; they do NOT parse or fully validate image,
 * PDF, or WebP structure, scan for malware, or establish that a file is safe.
 *
 * Private uploads must therefore remain untrusted data. The download route
 * signs response-content-disposition=attachment so browsers download rather
 * than render uploaded content inline. Do not describe this function as a
 * malware scanner or full file validator.
 */
const signatures: Record<string, (bytes: Buffer) => boolean> = {
  'image/jpeg': (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  'image/png': (bytes) => bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (bytes) => bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
  'application/pdf': (bytes) => bytes.length >= 5 && bytes.toString('ascii', 0, 5) === '%PDF-',
};

export function matchesPrivateStorageContentType(bytes: Buffer, contentType: string): boolean {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) return false;
  const signatureCheck = signatures[contentType];
  if (signatureCheck) return signatureCheck(bytes);
  if (contentType !== 'text/plain') return false;

  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    // Permit normal text whitespace, but reject NUL and other binary control bytes.
    return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(decoded);
  } catch {
    return false;
  }
}
