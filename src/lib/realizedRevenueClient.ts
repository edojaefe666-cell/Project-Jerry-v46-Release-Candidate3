import { parseVerifiedRealizedRevenuePayload, type VerifiedRealizedRevenue } from './realizedRevenueClientPolicy';

export type RevenueFetchResponse = {
  ok: boolean;
  json: () => Promise<unknown>;
};

export type RevenueFetch = (
  url: string,
  init: {
    method: 'GET';
    cache: 'no-store';
    headers: { Authorization: string; Accept: 'application/json' };
  },
) => Promise<RevenueFetchResponse>;

/** Fetches one fresh, authenticated server snapshot; errors remain errors, never zero totals. */
export async function loadVerifiedRealizedRevenue(
  request: RevenueFetch,
  idToken: string,
): Promise<VerifiedRealizedRevenue> {
  if (typeof idToken !== 'string' || idToken.trim().length === 0) {
    throw new Error('Authentication is required for verified revenue.');
  }
  const response = await request('/api/wallet/realized-revenue', {
    method: 'GET',
    cache: 'no-store',
    headers: { Authorization: `Bearer ${idToken}`, Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Verified revenue unavailable.');
  return parseVerifiedRealizedRevenuePayload(await response.json());
}

/** A newer request or effect cleanup invalidates every older response. */
export function createLatestRevenueRequestGuard() {
  let generation = 0;
  return {
    begin(): () => boolean {
      const requestGeneration = ++generation;
      return () => requestGeneration === generation;
    },
    invalidate(): void {
      generation += 1;
    },
  };
}
