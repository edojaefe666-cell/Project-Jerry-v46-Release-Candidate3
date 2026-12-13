import type { RequestHandler } from 'express';
import type { AuthRequest } from './authCore.ts';

type ApprovalDecision = 'approved' | 'rejected';

export type ApprovalDecisionMiddlewarePolicy = {
  deviceProofRequired: boolean;
  requireAuth: RequestHandler;
  requireExecutionEnabled: RequestHandler;
  deviceApprovalRateLimit: RequestHandler;
  requireDeviceRequestProof: RequestHandler;
};

/**
 * Shared production/test middleware composition for the opt-in device-bound
 * approval decision pilot. The compatibility path remains Firebase-auth only
 * until the owner explicitly enables the server-side rollout flag.
 */
export function createApprovalDecisionMiddlewares(
  policy: ApprovalDecisionMiddlewarePolicy,
): RequestHandler[] {
  const passThrough: RequestHandler = (_req, _res, next) => next();
  const middlewares: RequestHandler[] = [
    policy.requireAuth,
    policy.deviceProofRequired ? policy.requireExecutionEnabled : passThrough,
  ];
  if (policy.deviceProofRequired) {
    middlewares.push(policy.deviceApprovalRateLimit, policy.requireDeviceRequestProof);
  }
  return middlewares;
}

export type ApprovalDecisionHandlerDependencies<T> = {
  decide: (approvalId: string, decision: ApprovalDecision, ownerUid: string) => Promise<T | null>;
  runWithExecutionLease: <R>(work: () => Promise<R>) => Promise<R>;
  deviceProofRequired: boolean;
};

/**
 * Shared approval decision handler. Production and integration tests use the
 * same validation, owner binding, lease boundary and HTTP error mapping.
 */
export function createApprovalDecisionHandler<T>(
  dependencies: ApprovalDecisionHandlerDependencies<T>,
): RequestHandler {
  return async (request, response): Promise<void> => {
    const req = request as AuthRequest;
    const ownerUid = req.user?.uid;
    if (!ownerUid) {
      response.status(403).json({ error: 'A verified owner identity is required.' });
      return;
    }
    const decision = (req.body as { decision?: unknown } | undefined)?.decision;
    if (decision !== 'approved' && decision !== 'rejected') {
      response.status(400).json({ error: 'Decision must be approved or rejected.' });
      return;
    }
    try {
      const decide = () => dependencies.decide(req.params.id, decision, ownerUid);
      const approval = dependencies.deviceProofRequired
        ? await dependencies.runWithExecutionLease(decide)
        : await decide();
      if (!approval) {
        response.status(409).json({
          error: 'Approval is missing, already resolved, expired, or belongs to another owner.',
        });
        return;
      }
      response.status(200).json({ approval });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Approval decision failed.';
      if (/emergency stop is engaged/i.test(message)) {
        response.status(423).json({ error: 'Jerry emergency stop is engaged. Approval was not changed.' });
        return;
      }
      response.status(503).json({ error: 'Approval decision could not be committed safely.' });
    }
  };
}
