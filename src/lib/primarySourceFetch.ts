import { lookup as nodeLookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';

export interface ResolvedAddress { address: string; family: number }
export interface PinnedSourceResponse {
  status: number;
  headers: { get(name: string): string | null };
  /** The transport MUST enforce maxBytes while streaming, not after buffering. */
  body: string;
}
export type PinnedSourceTransport = (request: {
  url: string;
  hostname: string;
  addresses: readonly ResolvedAddress[];
  timeoutMs: number;
  maxBytes: number;
  signal?: AbortSignal;
}) => Promise<PinnedSourceResponse>;
export interface PrimarySourceFetchOptions {
  url: string;
  transport?: PinnedSourceTransport;
  resolve?: (hostname: string) => Promise<ResolvedAddress[]>;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
}
export interface PrimarySourceDocument {
  finalUrl: string;
  status: number;
  contentType: string;
  body: string;
  fetchedAt: string;
  redirects: number;
  redirectChain: string[];
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

function ipv4Public(address: string): boolean {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a,b,c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 168 || (b === 0 && c === 0) || (b === 0 && c === 2) || (b === 88 && c === 99))) return false;
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  if (a === 192 && b === 0 && c === 0) return false;
  if (a === 255) return false;
  return true;
}

function ipv6Public(address: string): boolean {
  const value = address.toLowerCase().split('%')[0];
  if (value.startsWith('::ffff:') || value === '::' || value === '::1') return false;
  // Restrict to global-unicast 2000::/3; reject documentation, 6to4 and special-use allocations.
  if (!/^2[0-9a-f]{3}:/.test(value)) return false;
  const firstTwo = value.split(':').slice(0, 2).map((part) => Number.parseInt(part || '0', 16));
  if ((firstTwo[0] === 0x2001 && firstTwo[1] <= 0x01ff) || value.startsWith('2001:db8:') || value.startsWith('2002:') || value.startsWith('3fff:')) return false;
  return true;
}

export function isPublicResolvedAddress(address: string): boolean {
  const family = isIP(address);
  return family === 4 ? ipv4Public(address) : family === 6 ? ipv6Public(address) : false;
}

function validateSourceUrl(value: string): URL {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('Primary source URL is invalid.');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Primary source URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    throw new Error('Primary source URL must use HTTPS on the standard port without credentials.');
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
      host.endsWith('.internal') || isIP(host)) {
    throw new Error('Primary source host is not permitted.');
  }
  url.hash = '';
  return url;
}


/**
 * Concrete Node HTTPS transport. The socket lookup is pinned to an address already
 * validated by fetchPrimarySource; TLS certificate verification and SNI use the
 * original hostname. https.request does not follow redirects automatically.
 */
export const pinnedHttpsSourceTransport: PinnedSourceTransport = (request) => new Promise((resolve, reject) => {
  if (!request.addresses.length || request.addresses.some((item) => !isPublicResolvedAddress(item.address) || item.family !== isIP(item.address))) {
    reject(new Error('Pinned transport received an unsafe DNS address.'));
    return;
  }
  const selected = request.addresses[0];
  const url = new URL(request.url);
  if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== request.hostname.toLowerCase() || url.port) {
    reject(new Error('Pinned transport URL and TLS hostname do not match the validated request.'));
    return;
  }
  let settled = false;
  const finishError = (error: Error) => {
    if (settled) return;
    settled = true;
    reject(error);
  };
  const req = httpsRequest(url, {
    method: 'GET',
    agent: false,
    servername: request.hostname,
    rejectUnauthorized: true,
    headers: { host: request.hostname, accept: 'text/html, application/xhtml+xml, text/plain;q=0.9' },
    signal: request.signal,
    timeout: request.timeoutMs,
    lookup: (_hostname, options, callback) => {
      if (options && typeof options === 'object' && 'all' in options && options.all) {
        callback(null, [{ address: selected.address, family: selected.family }]);
      } else {
        callback(null, selected.address, selected.family);
      }
    },
  }, (response) => {
    const chunks: Buffer[] = [];
    let received = 0;
    response.on('data', (chunk: Buffer | string) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      received += buffer.length;
      if (received > request.maxBytes) {
        response.destroy(new Error('Primary source exceeded the streaming response size limit.'));
        return;
      }
      chunks.push(buffer);
    });
    response.on('error', (error) => finishError(error));
    response.on('end', () => {
      if (settled) return;
      settled = true;
      const headers = response.headers;
      resolve({
        status: response.statusCode ?? 0,
        headers: { get: (name: string) => {
          const value = headers[name.toLowerCase()];
          return Array.isArray(value) ? value.join(', ') : value ?? null;
        } },
        body: Buffer.concat(chunks, received).toString('utf8'),
      });
    });
  });
  req.on('error', (error) => finishError(error));
  req.on('timeout', () => req.destroy(new Error('Primary source transport timed out.')));
  req.end();
});

async function resolvePublic(hostname: string, resolver: (hostname: string) => Promise<ResolvedAddress[]>): Promise<ResolvedAddress[]> {
  const addresses = await resolver(hostname);
  if (!addresses.length || addresses.some((item) => !isPublicResolvedAddress(item.address) || item.family !== isIP(item.address))) {
    throw new Error('Primary source DNS resolved to an unsafe or non-public address.');
  }
  return addresses;
}

async function defaultResolve(hostname: string): Promise<ResolvedAddress[]> {
  return nodeLookup(hostname, { all: true, verbatim: true });
}

/**
 * SSRF-resistant retrieval boundary. It deliberately has no default HTTP transport:
 * the supplied transport must pin the socket to one of the validated addresses,
 * preserve TLS SNI/Host for the original hostname, disable automatic redirects,
 * and enforce byte limits while streaming.
 */
export async function fetchPrimarySource(options: PrimarySourceFetchOptions): Promise<PrimarySourceDocument> {
  if (!options.transport) throw new Error('Pinned primary-source transport is not configured; refusing an ordinary fetch.');
  const resolver = options.resolve ?? defaultResolve;
  const timeoutMs = Math.min(10_000, Math.max(1_000, options.timeoutMs ?? 8_000));
  const maxBytes = Math.min(512_000, Math.max(1_024, options.maxBytes ?? 256_000));
  const maxRedirects = Math.min(3, Math.max(0, Math.floor(options.maxRedirects ?? 2)));
  const controller = new AbortController();
  const abort = () => controller.abort(options.signal?.reason ?? new Error('Primary source fetch cancelled.'));
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error('Primary source fetch timed out.')), timeoutMs);
  try {
    let current = validateSourceUrl(options.url);
    const redirectChain: string[] = [];
    for (let redirectCount = 0; ; redirectCount++) {
      redirectChain.push(current.toString());
      if (controller.signal.aborted) throw controller.signal.reason ?? new Error('Primary source fetch cancelled.');
      const hostname = current.hostname.toLowerCase().replace(/^\[|\]$/g, '');
      const addresses = await resolvePublic(hostname, resolver);
      const response = await options.transport({
        url: current.toString(), hostname, addresses, timeoutMs, maxBytes, signal: controller.signal,
      });
      if (REDIRECTS.has(response.status)) {
        if (redirectCount >= maxRedirects) throw new Error('Primary source redirect limit exceeded.');
        const location = response.headers.get('location');
        if (!location) throw new Error('Primary source redirect omitted its location.');
        current = validateSourceUrl(new URL(location, current).toString());
        continue; // Re-resolve and revalidate every redirect target.
      }
      if (response.status < 200 || response.status >= 300) throw new Error(`Primary source returned HTTP ${response.status}.`);
      const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!['text/html', 'text/plain', 'application/xhtml+xml'].includes(contentType)) {
        throw new Error('Primary source content type is not an allowed text document.');
      }
      if (Buffer.byteLength(response.body, 'utf8') > maxBytes) throw new Error('Primary source exceeded the response size limit.');
      if (controller.signal.aborted) throw controller.signal.reason ?? new Error('Primary source fetch cancelled.');
      return {
        finalUrl: current.toString(), status: response.status, contentType,
        body: response.body, fetchedAt: new Date().toISOString(), redirects: redirectCount, redirectChain,
      };
    }
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
}
