import type { RequestHandler } from 'express';
import type { AuthRequest } from './authCore.ts';

export const APPROVAL_RECENT_AUTH_MAX_AGE_SECONDS = 300;

export function isFirebaseAuthenticationRecent(
  authTime: unknown,
  nowSeconds: number,
  maxAgeSeconds = APPROVAL_RECENT_AUTH_MAX_AGE_SECONDS,
): boolean {
  if (!Number.isSafeInteger(authTime) || !Number.isFinite(nowSeconds) ||
      !Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 1) return false;
  const ageSeconds = nowSeconds - (authTime as number);
  return ageSeconds >= 0 && ageSeconds <= maxAgeSeconds;
}

/** Requires a recently reauthenticated, server-verified Firebase identity token. */
export function createRequireRecentAuth(
  nowSeconds: () => number = () => Date.now() / 1000,
  maxAgeSeconds = APPROVAL_RECENT_AUTH_MAX_AGE_SECONDS,
): RequestHandler {
  if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 1) {
    throw new Error('Recent-authentication maximum age must be a positive integer.');
  }
  return (request, response, next) => {
    const req = request as AuthRequest;
    if (!req.user || !isFirebaseAuthenticationRecent(req.user.auth_time, nowSeconds(), maxAgeSeconds)) {
      response.status(401).json({
        error: 'Fresh owner authentication is required before this approval decision.',
        code: 'RECENT_AUTH_REQUIRED',
        maxAgeSeconds,
      });
      return;
    }
    next();
  };
}
