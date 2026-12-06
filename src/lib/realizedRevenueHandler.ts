import type { Request, RequestHandler, Response } from 'express';

type AuthenticatedRequest = Request & {
  user?: { uid?: string };
};

export type RealizedRevenueReader<T> = (ownerUid: string) => Promise<T>;

/**
 * Isolated route handler for the authenticated realized-revenue read model.
 * Authentication middleware remains mounted by the server before this handler.
 */
export function createRealizedRevenueHandler<T>(
  readForOwner: RealizedRevenueReader<T>,
): RequestHandler {
  return async (request, response, _next) => {
    const req = request as AuthenticatedRequest;
    const res = response as Response;
    const ownerUid = req.user?.uid;

    if (typeof ownerUid !== 'string' || ownerUid.trim().length === 0) {
      res.status(401).json({ error: 'Authentication is required.' });
      return;
    }

    try {
      const result = await readForOwner(ownerUid);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ source: 'verified-ledger-and-journal', ...result as object });
    } catch {
      res.status(500).json({ error: 'Verified realized revenue is temporarily unavailable.' });
    }
  };
}
