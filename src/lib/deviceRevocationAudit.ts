import { createHash } from 'node:crypto';

export interface DeviceRevocationAuditEntry {
  ownerUid: string;
  event: 'device.registration.revoked';
  details: {
    authorizingDeviceId: string;
    deviceId: string;
    recordsPreserved: true;
    registrationId: string;
    revokedKeyEnvelopeCount: number;
  };
  createdAt: Date;
  previousHash: string;
  entryHash: string;
}

/** Builds the canonical hash-linked event used by the shared security audit stream. */
export function createDeviceRevocationAuditEntry(input: {
  ownerUid: string;
  registrationId: string;
  deviceId: string;
  authorizingDeviceId: string;
  revokedKeyEnvelopeCount: number;
  previousHash: string;
  createdAt?: Date;
}): DeviceRevocationAuditEntry {
  if (!input.ownerUid || !input.registrationId || !input.deviceId || !input.authorizingDeviceId ||
      !Number.isSafeInteger(input.revokedKeyEnvelopeCount) || input.revokedKeyEnvelopeCount < 0 ||
      !input.previousHash) {
    throw new Error('Device revocation audit input is invalid.');
  }
  const createdAt = input.createdAt ? new Date(input.createdAt) : new Date();
  if (!Number.isFinite(createdAt.getTime())) throw new Error('Device revocation audit timestamp is invalid.');
  const event = 'device.registration.revoked' as const;
  // Property insertion order is deliberately canonical and matches the
  // shared audit chain's canonicalize() implementation.
  const details = {
    authorizingDeviceId: input.authorizingDeviceId,
    deviceId: input.deviceId,
    recordsPreserved: true as const,
    registrationId: input.registrationId,
    revokedKeyEnvelopeCount: input.revokedKeyEnvelopeCount,
  };
  const entryHash = createHash('sha256').update(
    `${input.previousHash}\n${createdAt.toISOString()}\n${input.ownerUid}\n${event}\n${JSON.stringify(details)}`,
  ).digest('hex');
  return {
    ownerUid: input.ownerUid,
    event,
    details,
    createdAt,
    previousHash: input.previousHash,
    entryHash,
  };
}
