import type { NextFunction, Response } from 'express';
import type { AuthRequest } from './authCore.ts';
import { consumeDeviceRequestNonceForUser, getActiveDeviceSigningKeyForUser } from '../db/deviceRequestNonceStore.ts';
import { sha256Hex, verifyDeviceRequestProof, type DeviceRequestProof } from '../lib/deviceRequestProof.ts';

export function isAllowedDeviceProofRequest(method: string, path: string): boolean {
  const segments = path.split('/');
  const revokePath = segments.length === 5 &&
    segments[1] === 'api' && segments[2] === 'devices' &&
    segments[4] === 'revoke' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segments[3]);
  const approvalDecisionPath = segments.length === 6 &&
    segments[1] === 'api' && segments[2] === 'security' &&
    segments[3] === 'approvals' && segments[5] === 'decision' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segments[4]);
  return (method === 'GET' && path === '/api/security/device-session-check') ||
    (method === 'POST' && path === '/api/security/device-request-body-check') ||
    (method === 'POST' && approvalDecisionPath) ||
    (method === 'DELETE' && revokePath);
}

function decodeProofHeader(value: string): DeviceRequestProof | null {
  try {
    if (!/^[A-Za-z0-9_-]{2,5500}$/.test(value)) return null;
    const json = Buffer.from(value, 'base64url').toString('utf8');
    if (Buffer.byteLength(json, 'utf8') > 4096) return null;
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as DeviceRequestProof;
  } catch {
    return null;
  }
}

export type DeviceRequestProofDependencies = {
  getActiveKey: (uid: string, email: string, deviceId: string) => Promise<{
    kty: 'EC'; crv: 'P-256'; x: string; y: string;
  } | null>;
  verify: (proof: DeviceRequestProof, key: {
    kty: 'EC'; crv: 'P-256'; x: string; y: string;
  }) => Promise<boolean>;
  consumeNonce: (
    uid: string, email: string, deviceId: string, nonce: string, expiresAt: Date,
  ) => Promise<'consumed' | 'inactive_device' | 'replayed'>;
  hashBody: (bytes: Uint8Array) => Promise<string>;
  now?: () => number;
};

export function createDeviceRequestProofMiddleware(deps: DeviceRequestProofDependencies) {
  return async function requireDeviceRequestProofWithDependencies(
    req: AuthRequest, res: Response, next: NextFunction,
  ): Promise<void> {
    const uid = req.user?.uid;
    const email = req.user?.email?.trim() || 'owner@jerry.local';
    const header = req.headers['x-jerry-device-proof'];
    if (!uid) { res.status(403).json({ error: 'A verified owner identity is required.' }); return; }
    if (typeof header !== 'string' || req.originalUrl !== req.path) {
      res.status(401).json({ error: 'A valid device request proof is required.' }); return;
    }
    const proof = decodeProofHeader(header);
    if (!proof || proof.ownerUid !== uid || proof.method !== req.method || proof.path !== req.path) {
      res.status(401).json({ error: 'Device request proof does not match this request.' }); return;
    }
    try {
      if (!isAllowedDeviceProofRequest(req.method, req.path)) {
        res.status(400).json({ error: 'This route is not enabled for device-proof authorization.' }); return;
      }
      const rawBody = (req as AuthRequest & { rawBody?: Buffer }).rawBody;
      const bodyBytes = rawBody ?? new Uint8Array();
      const contentType = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase();
      if (bodyBytes.byteLength > 1_048_576 ||
          (req.method === 'POST' && (!rawBody || contentType !== 'application/json'))) {
        res.status(400).json({ error: 'Device-proof POST requests require a captured JSON body no larger than 1 MiB.' }); return;
      }
      if ((req.method === 'GET' || req.method === 'DELETE') && bodyBytes.byteLength > 0) {
        res.status(400).json({ error: 'This device-proof method does not accept a request body.' }); return;
      }
      if (proof.bodySha256 !== await deps.hashBody(new Uint8Array(bodyBytes))) {
        res.status(401).json({ error: 'Device request body digest is invalid.' }); return;
      }
      const activeKey = await deps.getActiveKey(uid, email, proof.deviceId);
      if (!activeKey) { res.status(403).json({ error: 'This device is not active.' }); return; }
      if (!await deps.verify(proof, activeKey)) {
        res.status(401).json({ error: 'Device request signature is invalid or expired.' }); return;
      }
      const result = await deps.consumeNonce(
        uid, email, proof.deviceId, proof.nonce, new Date((deps.now ?? Date.now)() + 120_000),
      );
      if (result === 'inactive_device') { res.status(403).json({ error: 'This device is not active.' }); return; }
      if (result === 'replayed') { res.status(409).json({ error: 'Device request proof has already been used.' }); return; }
      (req as AuthRequest & { deviceRequestDeviceId?: string }).deviceRequestDeviceId = proof.deviceId;
      next();
    } catch {
      res.status(503).json({ error: 'Device authorization is temporarily unavailable.' });
    }
  };
}

export const requireDeviceRequestProof = createDeviceRequestProofMiddleware({
  getActiveKey: getActiveDeviceSigningKeyForUser,
  verify: verifyDeviceRequestProof,
  consumeNonce: consumeDeviceRequestNonceForUser,
  hashBody: sha256Hex,
});
