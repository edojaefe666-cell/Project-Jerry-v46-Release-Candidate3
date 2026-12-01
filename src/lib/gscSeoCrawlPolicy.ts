import { validateGscSeoCrawlTarget } from './gscSeoAuditEngine.ts';

export interface GscSeoRedirectPolicyOptions {
  /** Maximum number of redirects permitted for one page request. */
  maxRedirects?: number;
}

/**
 * Resolves and validates one redirect without performing network I/O.
 *
 * Safe default: redirects must remain on the original HTTPS hostname and port.
 * A future transport must still resolve and pin public A/AAAA addresses for every
 * request, disable automatic redirects, enforce time/byte limits, and connect only
 * to the pinned address. This function alone is not an SSRF defence.
 */
export function resolveGscSeoRedirect(
  currentValue: string,
  location: string,
  redirectsFollowed: number,
  options: GscSeoRedirectPolicyOptions = {}
): URL {
  const maxRedirects = options.maxRedirects ?? 3;
  if (!Number.isSafeInteger(maxRedirects) || maxRedirects < 0 || maxRedirects > 5) {
    throw new Error('Maximum redirects must be an integer between 0 and 5.');
  }
  if (!Number.isSafeInteger(redirectsFollowed) || redirectsFollowed < 0) {
    throw new Error('Redirect count must be a non-negative integer.');
  }
  if (redirectsFollowed >= maxRedirects) {
    throw new Error('Crawl redirect limit exceeded.');
  }
  if (typeof location !== 'string' || !location.trim() || location.length > 2048) {
    throw new Error('Redirect location must be non-empty text of at most 2048 characters.');
  }

  const current = validateGscSeoCrawlTarget(currentValue);
  let resolved: URL;
  try {
    resolved = new URL(location, current);
  } catch {
    throw new Error('Redirect location is not a valid URL reference.');
  }
  const target = validateGscSeoCrawlTarget(resolved.href);
  if (target.hostname.toLowerCase() !== current.hostname.toLowerCase() ||
      target.port !== current.port) {
    throw new Error('Cross-host and cross-port redirects are not permitted.');
  }
  return target;
}
