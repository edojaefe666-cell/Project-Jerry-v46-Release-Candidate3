import { sha256Hex, type DeviceRequestProof } from './deviceRequestProof.ts';

const encoder = new TextEncoder();

/**
 * Creates the unsigned fields for a device proof from the exact request bytes.
 * Callers must pass the bytes that will be sent, not a re-serialized object.
 * The server must independently hash the raw HTTP body bytes before parsing.
 */
export async function createDeviceRequestFields(input: {
  ownerUid: string;
  deviceId: string;
  method: string;
  path: string;
  rawBody: Uint8Array;
  timestamp: string;
  nonce: string;
}): Promise<Omit<DeviceRequestProof, 'signature'>> {
  if (!input || !(input.rawBody instanceof Uint8Array) ||
      input.rawBody.byteLength > 1_048_576) {
    throw new Error('Device request body must be exact UTF-8/raw bytes no larger than 1 MiB.');
  }
  if (typeof input.path !== 'string' || !input.path.startsWith('/') ||
      input.path.includes('?') || input.path.includes('#') ||
      input.path.includes('\\') || input.path.split('/').some((part) => part === '.' || part === '..')) {
    throw new Error('Device request path must be a canonical path without query or fragment.');
  }
  const method = input.method.toUpperCase();
  if (!/^(GET|POST|PUT|PATCH|DELETE)$/.test(method)) {
    throw new Error('Device request method is not supported.');
  }
  if (input.path.length > 512 || !/^\/[A-Za-z0-9_./%-]+$/.test(input.path)) {
    throw new Error('Device request path contains unsupported characters.');
  }
  const bodySha256 = await sha256Hex(input.rawBody);
  return {
    ownerUid: input.ownerUid,
    deviceId: input.deviceId,
    method,
    path: input.path,
    bodySha256,
    timestamp: input.timestamp,
    nonce: input.nonce,
  };
}

/** Encodes the exact body bytes used by JSON requests without changing whitespace or key order. */
export function encodeDeviceRequestJsonBody(value: string): Uint8Array {
  if (typeof value !== 'string') throw new Error('JSON request body must be supplied as its exact serialized string.');
  return encoder.encode(value);
}
