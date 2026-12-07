import type { Request, RequestHandler, Response } from 'express';

type AuthenticatedRequest = Request & {
  user?: { uid?: string };
};

export type RealizedRevenuePayload = {
  allTimeUsd: number;
  todayUsd: number;
  weekUsd: number;
  monthUsd: number;
  transactionCount: number;
  excludedCount: number;
};

export type RealizedRevenueReader = (ownerUid: string) => Promise<RealizedRevenuePayload>;

function isValidPayload(value: unknown): value is RealizedRevenuePayload {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const moneyFields = ['allTimeUsd', 'todayUsd', 'weekUsd', 'monthUsd'];
  const countFields = ['transactionCount', 'excludedCount'];
  return moneyFields.every((key) =>
    typeof record[key] === 'number' && Number.isFinite(record[key]) && record[key] >= 0
  ) && countFields.every((key) =>
    typeof record[key] === 'number' && Number.isSafeInteger(record[key]) && record[key] >= 0
  );
}

/**
 * Isolated route handler for the authenticated realized-revenue read model.
 * Authentication middleware remains mounted by the server before this handler.
 */
export function createRealizedRevenueHandler(readForOwner: RealizedRevenueReader): RequestHandler {
  return async (request, response, _next) => {
    const req = request as AuthenticatedRequest;
    const res = response as Response;
    const ownerUid = req.user?.uid;

    if (typeof ownerUid !== 'string' || ownerUid.trim().length === 0) {
      res.status(401).json({ error: 'Authentication is required.' });
      return;
    }

    try {
      const result: unknown = await readForOwner(ownerUid);
      if (!isValidPayload(result)) {
        res.status(500).json({ error: 'Verified realized revenue is temporarily unavailable.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ source: 'verified-ledger-and-journal', ...result });
    } catch {
      res.status(500).json({ error: 'Verified realized revenue is temporarily unavailable.' });
    }
  };
}
