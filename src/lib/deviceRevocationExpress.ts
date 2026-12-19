import type { Application, RequestHandler } from 'express';

export interface DeviceRevocationMiddleware {
  authenticate: RequestHandler;
  requireExecutionEnabled: RequestHandler;
  rateLimit: RequestHandler;
}

/**
 * Keep the production revocation middleware order centralized and testable.
 * Cache protection must run before authentication, STOP and rate limiting so
 * every rejection response is explicitly non-cacheable.
 */
export function registerDeviceRevocationRoute(
  app: Pick<Application, 'post'>,
  middleware: DeviceRevocationMiddleware,
  handler: RequestHandler,
): void {
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  };

  app.post(
    '/api/devices/:registrationId/revoke',
    noStore,
    middleware.authenticate,
    middleware.requireExecutionEnabled,
    middleware.rateLimit,
    handler,
  );
}
