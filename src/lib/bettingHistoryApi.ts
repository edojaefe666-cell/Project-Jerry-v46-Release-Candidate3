import { BettingHistoryStore, type BettingPredictionRecord, type BettingSettlementResult } from './bettingHistoryStore.ts';

export interface BettingHistoryRequest {
  method: string;
  body?: unknown;
  query?: Readonly<Record<string, string | undefined>>;
}

export interface BettingHistoryPrincipal {
  /** Must be derived from a verified server-side session/token, never request data. */
  ownerUid: string;
}

export interface BettingHistoryHttpResponse {
  status: number;
  body: Record<string, unknown>;
}

export interface BettingHistoryApiDependencies {
  store: BettingHistoryStore;
  authenticate: (request: BettingHistoryRequest) => Promise<BettingHistoryPrincipal | null>;
  isEmergencyStopped: () => boolean | Promise<boolean>;
}

function objectBody(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('A JSON object body is required.');
  }
  return value as Record<string, unknown>;
}

function requiredString(body: Record<string, unknown>, key: string, max = 500): string {
  const value = body[key];
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`${key} must be a non-empty string of at most ${max} characters.`);
  }
  return value.trim();
}

function optionalNumber(body: Record<string, unknown>, key: string): number | undefined {
  const value = body[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${key} must be a finite number.`);
  return value;
}

function optionalUrls(body: Record<string, unknown>, key: string): string[] | undefined {
  const value = body[key];
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new Error(`${key} must be an array of URL strings.`);
  }
  return value as string[];
}

/**
 * Framework-neutral authenticated API boundary. A real HTTP route must adapt its
 * verified session/token into authenticate(); never pass a body/query owner ID.
 */
export async function handleBettingHistoryRequest(
  request: BettingHistoryRequest,
  dependencies: BettingHistoryApiDependencies,
): Promise<BettingHistoryHttpResponse> {
  let principal: BettingHistoryPrincipal | null;
  try {
    principal = await dependencies.authenticate(request);
  } catch {
    return { status: 401, body: { error: 'Authentication required.' } };
  }
  if (!principal || typeof principal.ownerUid !== 'string' || !principal.ownerUid.trim()) {
    return { status: 401, body: { error: 'Authentication required.' } };
  }

  const method = request.method.toUpperCase();
  if (method === 'GET') {
    const rawLimit = request.query?.limit;
    const limit = rawLimit === undefined ? 100 : Number(rawLimit);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) {
      return { status: 400, body: { error: 'History limit must be an integer between 1 and 500.' } };
    }
    try {
      const history = await dependencies.store.listHistory(principal.ownerUid, limit);
      return { status: 200, body: { history } };
    } catch (error) {
      return { status: 400, body: { error: error instanceof Error ? error.message : 'Invalid history request.' } };
    }
  }

  if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed.' } };
  try {
    if (await dependencies.isEmergencyStopped()) {
      return { status: 423, body: { error: 'Jerry emergency stop is active; betting-history writes are suspended.' } };
    }
  } catch {
    return { status: 503, body: { error: 'Emergency-stop state is unavailable; writes are blocked fail-closed.' } };
  }

  try {
    const body = objectBody(request.body);
    if (body.ownerUid !== undefined || body.verifiedBy !== undefined) {
      return { status: 400, body: { error: 'Owner identity and verifier are server-controlled fields.' } };
    }

    if (body.action === 'record-prediction') {
      const basis = body.confidenceBasis;
      if (!['model-estimate', 'historical-calibration', 'unverified'].includes(String(basis))) {
        throw new Error('confidenceBasis is unsupported.');
      }
      const record: BettingPredictionRecord = {
        id: requiredString(body, 'id', 128),
        ownerUid: principal.ownerUid,
        eventName: requiredString(body, 'eventName'),
        market: requiredString(body, 'market', 120),
        selection: requiredString(body, 'selection', 200),
        confidenceBasis: basis as BettingPredictionRecord['confidenceBasis'],
        ...(optionalNumber(body, 'decimalOdds') !== undefined ? { decimalOdds: optionalNumber(body, 'decimalOdds') } : {}),
        ...(optionalNumber(body, 'modelProbabilityPct') !== undefined ? { modelProbabilityPct: optionalNumber(body, 'modelProbabilityPct') } : {}),
        ...(optionalUrls(body, 'sourceUrls') !== undefined ? { sourceUrls: optionalUrls(body, 'sourceUrls') } : {}),
        ...(body.fixtureStartsAt !== undefined ? { fixtureStartsAt: requiredString(body, 'fixtureStartsAt', 64) } : {}),
      };
      await dependencies.store.recordPrediction(record);
      return { status: 201, body: { saved: true, id: record.id } };
    }

    if (body.action === 'settle-prediction') {
      if (body.ownerConfirmed !== true) {
        throw new Error('The authenticated owner must explicitly confirm the recorded result.');
      }
      const result = body.result;
      if (!['win', 'loss', 'push', 'void'].includes(String(result))) throw new Error('result is unsupported.');
      const evidenceUrls = optionalUrls(body, 'evidenceUrls') ?? [];
      await dependencies.store.settlePrediction({
        id: requiredString(body, 'id', 128),
        ownerUid: principal.ownerUid,
        predictionId: requiredString(body, 'predictionId', 128),
        result: result as BettingSettlementResult,
        settledAt: requiredString(body, 'settledAt', 64),
        evidenceUrls,
        verifiedBy: principal.ownerUid,
        ...(body.verificationNote !== undefined ? { verificationNote: requiredString(body, 'verificationNote', 1000) } : {}),
      });
      return { status: 201, body: { saved: true, predictionId: requiredString(body, 'predictionId', 128) } };
    }

    return { status: 400, body: { error: 'Unsupported betting-history action.' } };
  } catch (error) {
    return { status: 400, body: { error: error instanceof Error ? error.message : 'Invalid betting-history request.' } };
  }
}
