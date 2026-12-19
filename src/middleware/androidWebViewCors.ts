import type { NextFunction, Request, Response } from 'express';

export const JERRY_ANDROID_WEBVIEW_ORIGIN = 'https://localhost';

const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const ALLOWED_HEADERS = new Set([
  'accept',
  'authorization',
  'content-type',
  'idempotency-key',
  'x-jerry-challenge-id',
  'x-jerry-device-signature',
]);
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9a-z-]+$/i;

/**
 * Permit only Jerry's Android WebView origin and the API headers its client uses.
 * This is a browser transport policy, not authentication: protected routes
 * must continue to enforce Firebase identity and device-request proofs.
 */
export function androidWebViewCors(req: Request, res: Response, next: NextFunction): void {
  const origin = req.get('Origin');
  if (origin !== JERRY_ANDROID_WEBVIEW_ORIGIN) {
    next();
    return;
  }

  res.vary('Origin');
  res.setHeader('Access-Control-Allow-Origin', JERRY_ANDROID_WEBVIEW_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');

  if (req.method !== 'OPTIONS') {
    next();
    return;
  }

  const requestedMethod = (req.get('Access-Control-Request-Method') ?? '').toUpperCase();
  if (!ALLOWED_METHODS.has(requestedMethod)) {
    res.status(403).end();
    return;
  }

  const requestedHeaders = (req.get('Access-Control-Request-Headers') ?? '')
    .split(',')
    .map((header) => header.trim().toLowerCase())
    .filter(Boolean);
  if (requestedHeaders.length > 24 || requestedHeaders.some((header) =>
    !HEADER_NAME.test(header) || !ALLOWED_HEADERS.has(header))) {
    res.status(400).end();
    return;
  }

  if (requestedHeaders.length > 0) {
    res.setHeader('Access-Control-Allow-Headers', [...new Set(requestedHeaders)].join(', '));
  }
  res.setHeader('Access-Control-Max-Age', '600');
  res.status(204).end();
}
