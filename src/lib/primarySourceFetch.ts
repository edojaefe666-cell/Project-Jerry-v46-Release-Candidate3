import { lookup as nodeLookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';

export interface ResolvedAddress { address: string; family: number }
export interface PinnedSourceResponse {
  status: number;
  headers: { get(name: string): string | null };
  body: string;
}
export type PinnedSourceTransport = (request: {
  url: string; hostname: string; addresses: readonly ResolvedAddress[];
  timeoutMs: number; maxBytes: number; signal?: AbortSignal;
}) => Promise<PinnedSourceResponse>;
export interface PrimarySourceFetchOptions {
  url: string; transport?: PinnedSourceTransport;
  validateRedirect?: (url: URL) => void;
  resolve?: (hostname: string) => Promise<ResolvedAddress[]>;
  signal?: AbortSignal; timeoutMs?: number; maxBytes?: number; maxRedirects?: number;
}
export interface PrimarySourceDocument {
  finalUrl: string; status: number; contentType: string; body: string;
  fetchedAt: string; redirects: number;
}
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

function ipv4Public(address: string): boolean {
  const p = address.split('.').map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a,b,c] = p;
  if (a === 0 || a === 10 || a === 127 || a >= 224 || a === 255) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) return false;
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}
function ipv6Public(address: string): boolean {
  const v = address.toLowerCase().split('%')[0];
  if (v.startsWith('::ffff:') || v === '::' || v === '::1') return false;
  if (!/^2[0-9a-f]{3}:/.test(v)) return false;
  if (v.startsWith('2001:0:') || v.startsWith('2001:2:') || v.startsWith('2001:10:') || v.startsWith('2001:20:') || v.startsWith('2001:db8:') || v.startsWith('2002:') || v.startsWith('3fff:')) return false;
  return true;
}
export function isPublicResolvedAddress(address: string): boolean {
  const family = isIP(address);
  return family === 4 ? ipv4Public(address) : family === 6 ? ipv6Public(address) : false;
}
function validateUrl(value: string): URL {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('Primary source URL is invalid.');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Primary source URL is invalid.'); }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) throw new Error('Primary source URL must use HTTPS on port 443 without credentials.');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || isIP(host)) throw new Error('Primary source host is not permitted.');
  url.hash = '';
  return url;
}
async function resolvePublic(host: string, resolver: (hostname: string) => Promise<ResolvedAddress[]>): Promise<ResolvedAddress[]> {
  const addresses = await resolver(host);
  if (!addresses.length || addresses.some(x => !isPublicResolvedAddress(x.address) || (isIP(x.address) !== x.family))) throw new Error('Primary source DNS resolved to an unsafe or non-public address.');
  return addresses;
}
async function defaultResolve(host: string): Promise<ResolvedAddress[]> {
  return nodeLookup(host, { all: true, verbatim: true });
}
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason ?? new Error('Primary source fetch cancelled.'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new Error('Primary source fetch cancelled.'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      value => { signal.removeEventListener('abort', onAbort); resolve(value); },
      error => { signal.removeEventListener('abort', onAbort); reject(error); },
    );
  });
}

/** SSRF-resistant retrieval; no unpinned/default fetch transport is permitted. */
export async function fetchPrimarySource(options: PrimarySourceFetchOptions): Promise<PrimarySourceDocument> {
  if (!options.transport) throw new Error('Pinned primary-source transport is not configured; refusing an ordinary fetch.');
  const resolver = options.resolve ?? defaultResolve;
  const timeoutMs = Math.min(10_000, Math.max(1_000, options.timeoutMs ?? 8_000));
  const maxBytes = Math.min(512_000, Math.max(1_024, options.maxBytes ?? 256_000));
  const maxRedirects = Math.min(3, Math.max(0, Math.floor(options.maxRedirects ?? 2)));
  const controller = new AbortController();
  const abort = () => controller.abort(options.signal?.reason ?? new Error('Primary source fetch cancelled.'));
  if (options.signal?.aborted) abort(); else options.signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error('Primary source fetch timed out.')), timeoutMs);
  try {
    let current = validateUrl(options.url);
    for (let count = 0; ; count++) {
      if (controller.signal.aborted) throw controller.signal.reason ?? new Error('Primary source fetch cancelled.');
      const hostname = current.hostname.toLowerCase();
      const addresses = await abortable(resolvePublic(hostname, resolver), controller.signal);
      const response = await options.transport({ url: current.toString(), hostname, addresses, timeoutMs, maxBytes, signal: controller.signal });
      if (REDIRECTS.has(response.status)) {
        if (count >= maxRedirects) throw new Error('Primary source redirect limit exceeded.');
        const location = response.headers.get('location');
        if (!location) throw new Error('Primary source redirect omitted its location.');
        current = validateUrl(new URL(location, current).toString());
        options.validateRedirect?.(current);
        continue;
      }
      if (response.status < 200 || response.status >= 300) throw new Error(`Primary source returned HTTP ${response.status}.`);
      const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!['text/html','text/plain','application/xhtml+xml'].includes(contentType)) throw new Error('Primary source content type is not an allowed text document.');
      if (Buffer.byteLength(response.body, 'utf8') > maxBytes) throw new Error('Primary source exceeded the response size limit.');
      if (controller.signal.aborted) throw controller.signal.reason ?? new Error('Primary source fetch cancelled.');
      return { finalUrl: current.toString(), status: response.status, contentType, body: response.body, fetchedAt: new Date().toISOString(), redirects: count };
    }
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
}

/** Pins TCP lookup to a vetted address while preserving TLS SNI and certificate validation. */
export const pinnedHttpsSourceTransport: PinnedSourceTransport = request => new Promise((resolve, reject) => {
  if (!request.addresses.length || request.addresses.some(x => !isPublicResolvedAddress(x.address) || isIP(x.address) !== x.family)) {
    reject(new Error('Pinned transport received an unsafe DNS address.')); return;
  }
  const selected = request.addresses[0];
  const url = new URL(request.url);
  if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== request.hostname.toLowerCase() || url.port) {
    reject(new Error('Pinned transport URL and TLS hostname do not match the validated request.')); return;
  }
  let settled = false;
  const fail = (error: Error) => { if (!settled) { settled = true; reject(error); } };
  const req = httpsRequest(url, {
    method: 'GET', agent: false, servername: request.hostname, rejectUnauthorized: true,
    headers: { host: request.hostname, accept: 'text/html, application/xhtml+xml, text/plain;q=0.9' },
    signal: request.signal, timeout: request.timeoutMs,
    lookup: (_host, options, callback) => {
      if (options && typeof options === 'object' && 'all' in options && options.all) callback(null, [{ address: selected.address, family: selected.family }]);
      else callback(null, selected.address, selected.family);
    },
  }, response => {
    const chunks: Buffer[] = []; let size = 0;
    response.on('data', (chunk: Buffer | string) => {
      const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk); size += b.length;
      if (size > request.maxBytes) { response.destroy(new Error('Primary source exceeded the streaming response size limit.')); return; }
      chunks.push(b);
    });
    response.on('error', fail);
    response.on('end', () => {
      if (settled) return; settled = true;
      const h = response.headers;
      resolve({ status: response.statusCode ?? 0, headers: { get: name => { const v = h[name.toLowerCase()]; return Array.isArray(v) ? v.join(', ') : v ?? null; } }, body: Buffer.concat(chunks, size).toString('utf8') });
    });
  });
  req.on('error', fail);
  req.on('timeout', () => req.destroy(new Error('Primary source transport timed out.')));
  req.end();
});
