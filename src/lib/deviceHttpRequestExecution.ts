import type { Response } from 'express';
import type { AuthRequest } from '../middleware/authCore.ts';
import type {
  DeviceHttpRequestProof,
  DeviceHttpSigningPublicKey,
} from './deviceHttpRequestProof.ts';
import type { StoredDeviceHttpRequestChallenge } from '../db/deviceHttpRequestChallengeStore.ts';

export type RawBodyAuthRequest = AuthRequest & { rawBody?: Buffer };

export interface DeviceHttpRequestExecutionDependencies<TTransaction> {
  getChallenge(ownerUid: string, ownerEmail: string, challengeId: string): Promise<StoredDeviceHttpRequestChallenge | null>;
  verifyProof(
    challenge: StoredDeviceHttpRequestChallenge,
    proof: DeviceHttpRequestProof,
    publicKey: DeviceHttpSigningPublicKey,
    rawBody: Uint8Array,
  ): Promise<boolean>;
  withExecutionLease<T>(work: () => Promise<T>): Promise<T>;
  withConsumedChallenge<T>(
    ownerUid: string,
    ownerEmail: string,
    challengeId: string,
    expectedSigningPublicKey: DeviceHttpSigningPublicKey,
    operation: (transaction: TTransaction) => Promise<T>,
    serializeOwnerFirst?: boolean,
  ): Promise<T | null>;
  selectOwnerId(transaction: TTransaction, ownerUid: string): Promise<number | null>;
}

/**
 * Shared production executor for signed device HTTP operations.
 * It verifies the exact raw request bytes before acquiring the shared STOP
 * lease, then consumes the challenge and executes the owner-scoped operation
 * in one injected transaction boundary.
 */
export function createDeviceHttpRequestExecutor<TTransaction>(
  dependencies: DeviceHttpRequestExecutionDependencies<TTransaction>,
) {
  return async (
    req: RawBodyAuthRequest,
    res: Response,
    operation: (transaction: TTransaction, ownerId: number) => Promise<unknown>,
    serializeOwnerFirst = false,
  ): Promise<void> => {
    const challengeId = req.header('x-jerry-challenge-id') ?? '';
    const signature = req.header('x-jerry-device-signature') ?? '';
    const ownerUid = req.user?.uid;
    const ownerEmail = req.user?.email ?? 'owner@jerry.local';
    if (!ownerUid) {
      res.status(401).json({ error: 'Authenticated owner is required.' });
      return;
    }

    let challenge: StoredDeviceHttpRequestChallenge | null;
    try {
      challenge = await dependencies.getChallenge(ownerUid, ownerEmail, challengeId);
    } catch {
      res.status(503).json({ error: 'Encrypted memory authorization is unavailable.' });
      return;
    }

    const rawBody = req.rawBody;
    const hasTransferEncoding = Boolean(req.headers['transfer-encoding']);
    const declaredBodyLength = Number(req.headers['content-length'] ?? 0);
    const isRead = req.method.toUpperCase() === 'GET';
    if ((isRead && (hasTransferEncoding ||
          (Number.isFinite(declaredBodyLength) && declaredBodyLength > 0) ||
          (rawBody?.byteLength ?? 0) > 0)) ||
        (!isRead && (!rawBody || (hasTransferEncoding && !Number.isFinite(declaredBodyLength)))) ||
        !challenge || challenge.method !== req.method.toUpperCase() ||
        challenge.path !== req.originalUrl || !challenge.signingPublicKey) {
      res.status(403).json({ error: 'Device request challenge is invalid or no longer active.' });
      return;
    }
    if (!isRead && !rawBody) {
      res.status(403).json({ error: 'Signed write request body is missing.' });
      return;
    }

    let verified = false;
    try {
      verified = await dependencies.verifyProof(
        challenge,
        { challengeId, signature },
        challenge.signingPublicKey,
        rawBody ?? Buffer.alloc(0),
      );
    } catch {
      verified = false;
    }
    if (!verified) {
      res.status(403).json({ error: 'Device request signature or body binding is invalid.' });
      return;
    }

    try {
      const result = await dependencies.withExecutionLease(() =>
        dependencies.withConsumedChallenge(
          ownerUid,
          ownerEmail,
          challengeId,
          challenge.signingPublicKey!,
          async (transaction) => {
            const ownerId = await dependencies.selectOwnerId(transaction, ownerUid);
            if (ownerId === null) throw new Error('Owner account is unavailable.');
            return operation(transaction, ownerId);
          },
          serializeOwnerFirst,
        ),
      );
      if (result === null) {
        res.status(409).json({ error: 'Device request challenge was already used, expired, or revoked.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
      res.json(result);
    } catch {
      res.status(503).json({ error: 'Encrypted memory operation could not be completed safely.' });
    }
  };
}
