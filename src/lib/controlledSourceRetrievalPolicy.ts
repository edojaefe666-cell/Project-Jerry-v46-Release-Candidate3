import { createHash } from 'node:crypto';
import { normalizeAdmissibleSourceUrl } from './sourceEvidenceAssessment.ts';

export interface ControlledFetchReceipt {
  requestedUrl: string;
  finalUrl: string;
  statusCode: number;
  contentType: string;
  body: string;
  redirectChain: string[];
  resolvedAddressesByHop: Array<{ url: string; addresses: string[] }>;
  fetchedAt: string;
}

export interface AdmittedSourceDocument {
  requestedUrl: string;
  finalUrl: string;
  fetchedAt: string;
  contentType: 'text/html' | 'text/plain';
  body: string;
  bodySha256: string;
  redirectCount: number;
  resolvedAddresses: string[];
}

const MAX_BODY_BYTES = 256_000;
const MAX_REDIRECTS = 3;

/** Conservative address filter for addresses independently resolved by a trusted egress gateway. */
export function isPublicResolvedAddress(value: string): boolean {
  const address = value.trim().toLowerCase();
  if (!address || address.includes('%')) return false;
  if (address.includes(':')) {
    if (!/^2[0-9a-f]{3}:/.test(address)) return false;
    if (/^(2001:db8:|2001:0000:|2002:|3fff:)/.test(address)) return false;
    return true;
  }
  const parts = address.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return false;
  const [a,b] = parts.map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 0 || b === 2 || b === 168)) return false;
  if (a === 198 && (b === 18 || b === 19 || b === 51)) return false;
  if (a === 203 && b === 0) return false;
  return true;
}

/** Validates a receipt from a separately operated trusted egress gateway; it does not fetch URLs. */
export function admitControlledSourceDocument(
  receipt: ControlledFetchReceipt,
  expectedUrl: string,
  now = new Date().toISOString(),
): AdmittedSourceDocument {
  const requested = normalizeAdmissibleSourceUrl(receipt.requestedUrl);
  const expected = normalizeAdmissibleSourceUrl(expectedUrl);
  const finalUrl = normalizeAdmissibleSourceUrl(receipt.finalUrl);
  if (!expected || !requested || requested !== expected || !finalUrl) {
    throw new Error('Controlled source receipt URL does not match the admitted request.');
  }
  if (!Number.isInteger(receipt.statusCode) || receipt.statusCode !== 200) {
    throw new Error('Controlled source retrieval did not return HTTP 200.');
  }
  const contentType = receipt.contentType.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'text/html' && contentType !== 'text/plain') {
    throw new Error('Controlled source content type is not permitted.');
  }
  if (!Array.isArray(receipt.redirectChain) || receipt.redirectChain.length > MAX_REDIRECTS) {
    throw new Error('Controlled source redirect limit was exceeded.');
  }
  const chain = receipt.redirectChain.map(normalizeAdmissibleSourceUrl);
  if (chain.some((url) => !url)) throw new Error('Controlled source redirect chain contains an inadmissible URL.');
  const hops = [requested, ...chain as string[], finalUrl];
  if (new Set(hops).size !== hops.length) throw new Error('Controlled source redirect loop detected.');
  const addressesByHop = receipt.resolvedAddressesByHop;
  if (!Array.isArray(addressesByHop) || addressesByHop.length !== hops.length ||
      addressesByHop.some((hop, index) => hop.url !== hops[index] || !Array.isArray(hop.addresses) ||
        hop.addresses.length < 1 || hop.addresses.length > 16 ||
        hop.addresses.some((address) => !isPublicResolvedAddress(address)))) {
    throw new Error('Every controlled source redirect hop must have verified public DNS addresses.');
  }
  if (typeof receipt.body !== 'string' || !receipt.body.trim() ||
      Buffer.byteLength(receipt.body, 'utf8') > MAX_BODY_BYTES) {
    throw new Error('Controlled source body is empty or exceeds the size limit.');
  }
  const fetchedAt = new Date(receipt.fetchedAt);
  const current = new Date(now);
  if (!Number.isFinite(fetchedAt.getTime()) || !Number.isFinite(current.getTime()) ||
      fetchedAt.getTime() > current.getTime() + 60_000 ||
      current.getTime() - fetchedAt.getTime() > 24 * 60 * 60 * 1000) {
    throw new Error('Controlled source fetch timestamp is invalid or stale.');
  }
  return {
    requestedUrl: requested, finalUrl, fetchedAt: fetchedAt.toISOString(),
    contentType: contentType as 'text/html' | 'text/plain', body: receipt.body,
    bodySha256: createHash('sha256').update(receipt.body).digest('hex'),
    redirectCount: receipt.redirectChain.length, resolvedAddresses: addressesByHop.flatMap((hop) => hop.addresses),
  };
}
