import type { NextFunction, Response } from 'express';
import type { AuthRequest } from './authCore.ts';
import { consumeDeviceRequestNonceForUser, getActiveDeviceSigningKeyForUser } from '../db/deviceRequestNonceStore.ts';
import { sha256Hex, verifyDeviceRequestProof, type DeviceRequestProof } from '../lib/deviceRequestProof.ts';

export function isAllowedDeviceProofRequest(method: string, path: string): boolean {
  const revokePrefix = '/api/devices/';
  const revokeSuffix = '/revoke';
  const targetId = path.startsWith(revokePrefix) && path.endsWith(revokeSuffix)
    ? path.slice(revokePrefix.length, -revokeSuffix.length)
    : '';
  const isUuid = /^[0-9a-f-]{36}$/i.test(targetId) &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId);
  return (method === 'GET' && path === '/api/security/device-session-check') ||
    (method === 'POST' && path === '/api/security/device-request-body-check') ||
    (method === 'DELETE' && isUuid);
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

/**
 * Additional device proof for selected API routes. Firebase authentication
 * must run first. This middleware fails closed on malformed proof, inactive
 * device, replay, or database failure.
 */
export async function requireDeviceRequestProof(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const uid = req.user?.uid;
  const email = req.user?.email?.trim() || 'owner@jerry.local';
  const header = req.headers['x-jerry-device-proof'];
  if (!uid) {
    res.status(403).json({ error: 'A verified owner identity is required.' });
    return;
  }
  if (typeof header !== 'string' || req.originalUrl !== req.path) {
    res.status(401).json({ error: 'A valid device request proof is required.' });
    return;
  }
  const proof = decodeProofHeader(header);
  if (!proof || proof.ownerUid !== uid || proof.method !== req.method || proof.path !== req.path) {
    res.status(401).json({ error: 'Device request proof does not match this request.' });
    return;
  }
  try {
    if (!isAllowedDeviceProofRequest(req.method, req.path)) {
      res.status(400).json({ error: 'This route is not enabled for device-proof authorization.' });
      return;
    }
    const rawBody = (req as AuthRequest & { rawBody?: Buffer }).rawBody;
    const bodyBytes = rawBody ?? new Uint8Array();
    if (bodyBytes.byteLength > 1_048_576 ||
        (bodyBytes.byteLength > 0 && !/^application\\/json(?:;|$)/i.test(String(req.headers['content-type'] ?? '')))) {
      res.status(400).json({ error: 'Device-proof requests require JSON bodies no larger than 1 MiB.' });
      return;
    }
    if ((req.method === 'GET' || req.method === 'DELETE') && bodyBytes.byteLength > 0) {
      res.status(400).json({ error: 'This device-proof method does not accept a request body.' });
      return;
    }
    const bodyDigest = await sha256Hex(new Uint8Array(bodyBytes));
    if (proof.bodySha256 !== bodyDigest) {
      res.status(401).json({ error: 'Device request body digest is invalid.' });
      return;
    }
    const activeKey = await getActiveDeviceSigningKeyForUser(uid, email, proof.deviceId);
    if (!activeKey) {
      res.status(403).json({ error: 'This device is not active.' });
      return;
    }
    if (!await verifyDeviceRequestProof(proof, activeKey)) {
      res.status(401).json({ error: 'Device request signature is invalid or expired.' });
      return;
    }
    const result = await consumeDeviceRequestNonceForUser(
      uid, email, proof.deviceId, proof.nonce, new Date(Date.now() + 120_000),
    );
    if (result === 'inactive_device') {
      res.status(403).json({ error: 'This device is not active.' });
      return;
    }
    if (result === 'replayed') {
      res.status(409).json({ error: 'Device request proof has already been used.' });
      return;
    }
    (req as AuthRequest & { deviceRequestDeviceId?: string }).deviceRequestDeviceId = proof.deviceId;
    next();
  } catch {
    res.status(503).json({ error: 'Device authorization is temporarily unavailable.' });
  }
}
