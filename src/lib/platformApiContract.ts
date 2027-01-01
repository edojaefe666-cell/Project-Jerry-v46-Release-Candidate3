/**
 * Platform-neutral authenticated API boundary.
 *
 * Native shells provide their platform's current authenticated session and
 * fetch implementation. All clients call the same HTTPS /api routes; tokens
 * are identity-bound after asynchronous refresh and never persisted here.
 */
export interface PlatformApiSession {
  uid: string;
  getIdToken(forceRefresh?: boolean): Promise<string>;
}

export interface PlatformApiClientOptions {
  apiOrigin: string;
  getCurrentSession(): PlatformApiSession | null;
  getCurrentUid(): string | null;
  fetchImpl: typeof fetch;
  createIdempotencyKey?: () => string;
}

export function validatePlatformApiOrigin(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Jerry API origin must be a valid HTTPS origin.');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password ||
      parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('Jerry API origin must be a clean HTTPS origin.');
  }
  if (parsed.hostname === 'localhost' || parsed.hostname.endsWith('.localhost') ||
      parsed.hostname.endsWith('.invalid')) {
    throw new Error('Jerry API origin cannot use a local or placeholder host.');
  }
  return parsed.origin;
}

export function createPlatformApiClient(options: PlatformApiClientOptions) {
  const origin = validatePlatformApiOrigin(options.apiOrigin);
  return async function platformApiFetch(path: string, init: RequestInit = {}): Promise<Response> {
    if (!path.startsWith('/api/') || path.startsWith('//')) {
      throw new Error('Jerry platform clients may call only canonical /api routes.');
    }
    const target = new URL(path, origin);
    if (target.origin !== origin) throw new Error('Jerry API request escaped the configured origin.');

    const session = options.getCurrentSession();
    if (!session) throw new Error('Sign in to Jerry before calling authenticated services.');
    const initiatingUid = session.uid;
    if (!initiatingUid || options.getCurrentUid() !== initiatingUid) {
      throw new Error('The authenticated Jerry identity is unavailable or has changed.');
    }
    const token = await session.getIdToken();
    if (options.getCurrentUid() !== initiatingUid) {
      throw new Error('The signed-in owner changed while the identity token was being refreshed.');
    }
    if (!token || typeof token !== 'string') throw new Error('Jerry identity provider returned no ID token.');

    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    headers.set('Accept', 'application/json');
    const method = (init.method ?? 'GET').toUpperCase();
    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !headers.has('Idempotency-Key')) {
      const key = options.createIdempotencyKey?.();
      if (!key) throw new Error('A platform idempotency-key generator is required for write requests.');
      headers.set('Idempotency-Key', key);
    }
    return options.fetchImpl(target.toString(), { ...init, method, headers, redirect: 'error' });
  };
}
