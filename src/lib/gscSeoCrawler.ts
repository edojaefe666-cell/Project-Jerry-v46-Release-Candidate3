import { resolveGscSeoRedirect } from './gscSeoCrawlPolicy.ts';
import { resolveGscSeoPublicTarget, type GscSeoDnsResolver } from './gscSeoDnsPolicy.ts';

export interface GscSeoPinnedHttpsRequest {
  hostname: string;
  address: string;
  port: 443;
  servername: string;
  hostHeader: string;
  path: string;
  method: 'GET';
  headers: Readonly<Record<string, string>>;
  timeoutMs: number;
  maxBytes: number;
  signal?: AbortSignal;
}

export interface GscSeoPinnedHttpsResponse {
  statusCode: number;
  headers: Readonly<Record<string, string | undefined>>;
  body: Uint8Array;
}

/**
 * Security-critical adapter contract. Implementations MUST connect to request.address
 * without performing another DNS lookup, use request.servername for TLS SNI and
 * certificate verification, send request.hostHeader as Host, disable automatic
 * redirects, enforce timeoutMs and stop reading once maxBytes is exceeded.
 */
export interface GscSeoPinnedHttpsTransport {
  request(request: GscSeoPinnedHttpsRequest): Promise<GscSeoPinnedHttpsResponse>;
}

export interface GscSeoCrawlResult {
  url: string;
  statusCode: number;
  contentType: string;
  html: string;
  bytesReceived: number;
  redirectsFollowed: number;
  executionAuthorized: false;
}

export interface GscSeoCrawlerOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  userAgent?: string;
  signal?: AbortSignal;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const DEFAULT_USER_AGENT = 'Jerry-SEO-Audit/1.0 (+read-only; owner-authorized target only)';

function header(headers: Readonly<Record<string, string | undefined>>, name: string): string | undefined {
  const key = Object.keys(headers).find(value => value.toLowerCase() === name);
  return key ? headers[key] : undefined;
}

/**
 * Coordinates a read-only HTML GET through an injected pinned-IP transport.
 * DNS is resolved and checked again for every permitted same-host redirect.
 * The owner-authorization wrapper must be used by any runtime entry point.
 */
export async function crawlGscSeoPage(
  value: string,
  resolver: GscSeoDnsResolver,
  transport: GscSeoPinnedHttpsTransport,
  options: GscSeoCrawlerOptions = {}
): Promise<GscSeoCrawlResult> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxBytes = options.maxBytes ?? 1_048_576;
  const maxRedirects = options.maxRedirects ?? 3;
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 30_000) {
    throw new Error('Crawler timeout must be between 1000 and 30000 milliseconds.');
  }
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 1_048_576) {
    throw new Error('Crawler response limit must be between 1 and 1048576 bytes.');
  }
  if (!Number.isSafeInteger(maxRedirects) || maxRedirects < 0 || maxRedirects > 3) {
    throw new Error('Crawler redirect limit must be between 0 and 3.');
  }
  if (typeof userAgent !== 'string' || !userAgent.trim() || userAgent.length > 160 ||
      /[\r\n]/.test(userAgent)) {
    throw new Error('Crawler User-Agent must be bounded single-line text.');
  }

  let current = new URL(value);
  let redirectsFollowed = 0;
  for (;;) {
    if (options.signal?.aborted) throw new Error('SEO crawl aborted by owner emergency stop.');
    const target = await resolveGscSeoPublicTarget(current.href, resolver);
    const address = target.addresses[0];
    const hostHeader = target.url.port ? target.url.host : target.hostname;
    if (options.signal?.aborted) throw new Error('SEO crawl aborted by owner emergency stop.');
    const response = await transport.request({
      hostname: target.hostname,
      address,
      port: 443,
      servername: target.hostname,
      hostHeader,
      path: target.url.pathname + target.url.search,
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Encoding': 'identity',
        'Cache-Control': 'no-cache',
        Connection: 'close',
        'User-Agent': userAgent
      },
      timeoutMs,
      maxBytes,
      signal: options.signal
    });
    if (options.signal?.aborted) throw new Error('SEO crawl aborted by owner emergency stop.');

    if (!response || !Number.isInteger(response.statusCode) ||
        !(response.body instanceof Uint8Array) || !response.headers ||
        typeof response.headers !== 'object') {
      throw new Error('Pinned HTTPS transport returned an invalid response.');
    }
    if (response.body.byteLength > maxBytes) {
      throw new Error('Crawler response exceeded the configured byte limit.');
    }
    if (REDIRECT_STATUSES.has(response.statusCode)) {
      const location = header(response.headers, 'location');
      if (!location) throw new Error('Redirect response did not include a Location header.');
      current = resolveGscSeoRedirect(current.href, location, redirectsFollowed, { maxRedirects });
      redirectsFollowed += 1;
      continue;
    }
    if (response.statusCode !== 200) {
      throw new Error(`Crawler requires HTTP 200; received ${response.statusCode}.`);
    }
    const contentType = header(response.headers, 'content-type') ?? '';
    if (!/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(contentType.trim())) {
      throw new Error('Crawler accepts HTML content types only.');
    }
    const declaredLength = header(response.headers, 'content-length');
    if (declaredLength !== undefined &&
        (!/^\d+$/.test(declaredLength) || !Number.isSafeInteger(Number(declaredLength)) || Number(declaredLength) > maxBytes)) {
      throw new Error('Crawler response declared an invalid or excessive Content-Length.');
    }
    if (declaredLength !== undefined && Number(declaredLength) !== response.body.byteLength) {
      throw new Error('Crawler response Content-Length does not match the received body.');
    }
    const html = new TextDecoder('utf-8', { fatal: true }).decode(response.body);
    return {
      url: target.url.href,
      statusCode: response.statusCode,
      contentType,
      html,
      bytesReceived: response.body.byteLength,
      redirectsFollowed,
      executionAuthorized: false
    };
  }
}
