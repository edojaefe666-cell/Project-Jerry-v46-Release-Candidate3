import type { Application, RequestHandler } from 'express';

export interface OwnerMemoryRecoveryRouteHandlers {
  store: RequestHandler;
  retrieve: RequestHandler;
}

export interface OwnerMemoryRecoveryMiddleware {
  authenticate: RequestHandler;
  requireExecutionEnabled: RequestHandler;
  rateLimit: RequestHandler;
}

/**
 * Register the owner recovery endpoints with cache protection first.
 * Keep this as the single registration path so production and integration
 * tests exercise the same Express middleware ordering.
 */
export function registerOwnerMemoryRecoveryRoutes(
  app: Pick<Application, 'post' | 'get'>,
  middleware: OwnerMemoryRecoveryMiddleware,
  handlers: OwnerMemoryRecoveryRouteHandlers,
): void {
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  };

  app.post(
    '/api/memory/recovery-envelope',
    noStore,
    middleware.authenticate,
    middleware.requireExecutionEnabled,
    middleware.rateLimit,
    handlers.store,
  );
  app.get(
    '/api/memory/recovery-envelope/:keyVersion',
    noStore,
    middleware.authenticate,
    middleware.requireExecutionEnabled,
    middleware.rateLimit,
    handlers.retrieve,
  );
}
