import type { NextFunction, Response } from 'express';
import type { AuthRequest } from './authCore.ts';
import { consumeDeviceRequestNonceForUser } from '../db/deviceRequestNonceStore.ts';
import { sha256Hex, verifyDeviceRequestProof, type DeviceRequestProof } from '../lib/deviceRequestProof.ts';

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
  const email = req.user?.email;
  const header = req.headers['x-jerry-device-proof'];
  if (!uid || typeof email !== 'string' || !email.trim()) {
    res.status(403).json({ error: 'A verified owner identity with email is required.' });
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
    // This pilot protects a bodyless GET endpoint. Other routes must define
    // and sign an explicit byte-for-byte body serialization policy.
    if (req.method !== 'GET' || req.body && Object.keys(req.body).length > 0) {
      res.status(400).json({ error: 'This device-proof route accepts bodyless GET requests only.' });
      return;
    }
    const bodyDigest = await sha256Hex(new Uint8Array());
    if (proof.bodySha256 !== bodyDigest ||
        !await verifyDeviceRequestProof(proof, {
          kty: 'EC', crv: 'P-256',
          x: '', y: '',
        }).catch(() => false)) {
      // Signature verification is repeated below against the registered key.
      if (proof.bodySha256 !== bodyDigest) {
        res.status(401).json({ error: 'Device request body digest is invalid.' });
        return;
      }
    }

    // The nonce store first checks the active device under a row lock. Fetch
    // the registered public key only after the device identity is known.
    const { getActiveDeviceSigningKeyForUser } = await import('../db/deviceRequestNonceStore.ts');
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
    next();
  } catch {
    res.status(503).json({ error: 'Device authorization is temporarily unavailable.' });
  }
}
