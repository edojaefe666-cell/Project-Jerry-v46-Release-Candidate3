import type { Response } from 'express';
import type { AuthRequest } from '../middleware/authCore.ts';
import { parseOwnerMemoryRecoveryEnvelopeBody, parseOwnerMemoryRecoveryKeyVersion } from './ownerMemoryRecoveryHttp.ts';

type RecoveryEnvelope = {
  version: 1;
  algorithm: 'HKDF-SHA256-AES-256-GCM';
  context: { ownerUid: string; keyVersion: number };
  salt: string;
  iv: string;
  ciphertext: string;
};
type Dependencies = {
  hasRecentAuthentication: (authTime: number | undefined) => boolean;
  withExecutionLease: <T>(work: () => Promise<T>) => Promise<T>;
  validateEnvelope: (value: unknown, ownerUid: string) => string | null;
  isConflict: (error: unknown) => boolean;
  createEnvelope: (uid: string, email: string, envelope: RecoveryEnvelope) => Promise<unknown>;
  getEnvelope: (uid: string, email: string, keyVersion: number) => Promise<unknown | null>;
};

/** Business handlers for recovery routes. Authentication, execution guard and shared rate limit remain route middleware. */
export function createOwnerMemoryRecoveryRouteHandlers(deps: Dependencies) {
  const store = async (req: AuthRequest, res: Response): Promise<void> => {
    // Recovery responses must never be cached, including auth, validation and failure responses.
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    const ownerUid = req.user!.uid;
    const ownerEmail = req.user!.email ?? 'owner@jerry.local';
    if (!deps.hasRecentAuthentication(req.user?.auth_time)) {
      res.status(401).json({ error: 'Recent owner reauthentication is required for memory recovery setup.' });
      return;
    }
    const parsedBody = parseOwnerMemoryRecoveryEnvelopeBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: parsedBody.error });
      return;
    }
    const envelope = parsedBody.envelope;
    const validationError = deps.validateEnvelope(envelope, ownerUid);
    if (validationError) {
      res.status(400).json({ error: validationError });
      return;
    }
    try {
      const stored = await deps.withExecutionLease(() =>
        deps.createEnvelope(ownerUid, ownerEmail, envelope as RecoveryEnvelope));
      res.status(201).json({ envelope: stored });
    } catch (error) {
      if (deps.isConflict(error)) {
        res.status(409).json({ error: 'A recovery envelope already exists for this memory-key version. Existing recovery data was not overwritten.' });
      } else {
        res.status(503).json({ error: 'Owner memory recovery storage is temporarily unavailable. No existing recovery data was changed.' });
      }
    }
  };

  const retrieve = async (req: AuthRequest, res: Response): Promise<void> => {
    // Also prevent caching of absent, rejected and unavailable recovery responses.
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    const ownerUid = req.user!.uid;
    const ownerEmail = req.user!.email ?? 'owner@jerry.local';
    if (!deps.hasRecentAuthentication(req.user?.auth_time)) {
      res.status(401).json({ error: 'Recent owner reauthentication is required to retrieve memory recovery data.' });
      return;
    }
    const keyVersion = parseOwnerMemoryRecoveryKeyVersion(req.params.keyVersion);
    if (keyVersion === null) {
      res.status(400).json({ error: 'A valid memory-key version is required.' });
      return;
    }
    try {
      const envelope = await deps.withExecutionLease(() =>
        deps.getEnvelope(ownerUid, ownerEmail, keyVersion));
      if (!envelope) {
        res.status(404).json({ error: 'No owner recovery envelope exists for this memory-key version.' });
        return;
      }
      res.json({ envelope });
    } catch {
      res.status(503).json({ error: 'Owner memory recovery data is temporarily unavailable.' });
    }
  };

  return { store, retrieve };
}
