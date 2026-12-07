/**
 * Cryptographic verification for device-bound API request proofs.
 *
 * This module is deliberately not an authorization middleware: callers must
 * first authenticate Firebase, load the active device key from the owner's
 * registry, and atomically consume the nonce in shared storage before allowing
 * a protected operation. Never use an in-memory replay cache in production.
 */
export interface DeviceRequestPublicKey {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
  ext?: boolean;
  key_ops?: string[];
}

export interface DeviceRequestProof {
  ownerUid: string;
  deviceId: string;
  method: string;
  path: string;
  bodySha256: string;
  timestamp: string;
  nonce: string;
  signature: string;
}

const encoder = new TextEncoder();
const MAX_CLOCK_SKEW_MS = 60_000;

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(value)) throw new Error('Invalid proof encoding.');
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

export function canonicalDeviceRequest(proof: Omit<DeviceRequestProof, 'signature'>): Uint8Array {
  if (!proof || typeof proof.ownerUid !== 'string' || !proof.ownerUid.trim() || proof.ownerUid.length > 160 ||
      typeof proof.deviceId !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(proof.deviceId) ||
      typeof proof.method !== 'string' || !/^(GET|POST|PUT|PATCH|DELETE)$/.test(proof.method) ||
      typeof proof.path !== 'string' || !/^\/[A-Za-z0-9_./-]{1,512}$/.test(proof.path) ||
      proof.path.includes('..') ||
      typeof proof.bodySha256 !== 'string' || !/^[a-f0-9]{64}$/.test(proof.bodySha256) ||
      typeof proof.timestamp !== 'string' || !/^\d{13}$/.test(proof.timestamp) ||
      typeof proof.nonce !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(proof.nonce)) {
    throw new Error('Device request proof fields are invalid.');
  }
  return encoder.encode([
    'jerry-device-request-v1',
    proof.ownerUid,
    proof.deviceId,
    proof.method,
    proof.path,
    proof.bodySha256,
    proof.timestamp,
    proof.nonce,
  ].join('\n'));
}

export async function verifyDeviceRequestProof(
  proof: DeviceRequestProof,
  publicKey: DeviceRequestPublicKey,
  now: number = Date.now(),
  cryptoProvider: Crypto = globalThis.crypto,
): Promise<boolean> {
  try {
    if (!proof || !Number.isSafeInteger(now) ||
        !/^\d{13}$/.test(proof.timestamp) ||
        Math.abs(now - Number(proof.timestamp)) > MAX_CLOCK_SKEW_MS ||
        !publicKey || publicKey.kty !== 'EC' || publicKey.crv !== 'P-256' ||
        typeof publicKey.x !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(publicKey.x) ||
        typeof publicKey.y !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(publicKey.y) ||
        'd' in (publicKey as unknown as Record<string, unknown>)) return false;
    const key = await cryptoProvider.subtle.importKey(
      'jwk', publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'],
    );
    const signature = decodeBase64Url(proof.signature);
    if (signature.byteLength !== 64) return false;
    const { signature: _signature, ...unsigned } = proof;
    return await cryptoProvider.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' }, key, toArrayBuffer(signature),
      toArrayBuffer(canonicalDeviceRequest(unsigned)),
    );
  } catch {
    return false;
  }
}

export async function sha256Hex(
  value: Uint8Array,
  cryptoProvider: Crypto = globalThis.crypto,
): Promise<string> {
  const digest = await cryptoProvider.subtle.digest('SHA-256', toArrayBuffer(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
