import { and, asc, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from './index.ts';
import { deviceRegistrations, deviceRequestNonces } from './schema.ts';
import { getOrCreateUser } from './users.ts';
import { assessDeviceRevocation } from '../lib/deviceRevocationPolicy.ts';

export type DeviceExchangePublicKey = {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
  ext?: boolean;
  key_ops?: string[];
};

export type DeviceSigningPublicKey = {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
  ext?: boolean;
  key_ops?: string[];
};

export type DeviceRegistrationStatus = 'pending' | 'active' | 'revoked';

export type DeviceRegistrationInput = {
  deviceId: string;
  deviceName: string;
  platform: 'android' | 'web' | 'ios' | 'other';
  exchangePublicKey: DeviceExchangePublicKey;
  signingPublicKey: DeviceSigningPublicKey;
};

export type DeviceRegistrationRecord = {
  id: string;
  deviceId: string;
  deviceName: string;
  platform: string;
  exchangePublicKey: DeviceExchangePublicKey;
  status: DeviceRegistrationStatus;
  createdAt: string;
  approvedAt: string | null;
  revokedAt: string | null;
  lastSeenAt: string | null;
};

export function assertValidDeviceRegistrationInput(input: DeviceRegistrationInput): void {
  if (!input || typeof input.deviceId !== 'string' ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(input.deviceId)) {
    throw new Error('Device identifier is invalid.');
  }
  if (typeof input.deviceName !== 'string' || !input.deviceName.trim() ||
      input.deviceName.trim().length > 80) {
    throw new Error('Device name must contain 1–80 characters.');
  }
  if (!['android', 'web', 'ios', 'other'].includes(input.platform)) {
    throw new Error('Device platform is invalid.');
  }
  const signingKey = input.signingPublicKey;
  if (!signingKey || signingKey.kty !== 'EC' || signingKey.crv !== 'P-256' ||
      typeof signingKey.x !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(signingKey.x) ||
      typeof signingKey.y !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(signingKey.y) ||
      'd' in (signingKey as unknown as Record<string, unknown>)) {
    throw new Error('Only a valid P-256 public signing key may be registered.');
  }
  const key = input.exchangePublicKey;
  if (!key || key.kty !== 'EC' || key.crv !== 'P-256' ||
      typeof key.x !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(key.x) ||
      typeof key.y !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(key.y) ||
      'd' in (key as unknown as Record<string, unknown>)) {
    throw new Error('Only a valid P-256 public exchange key may be registered.');
  }
}

function toRecord(row: typeof deviceRegistrations.$inferSelect): DeviceRegistrationRecord {
  return {
    id: row.id,
    deviceId: row.deviceId,
    deviceName: row.deviceName,
    platform: row.platform,
    exchangePublicKey: row.exchangePublicKey as DeviceExchangePublicKey,
    status: row.status as DeviceRegistrationStatus,
    createdAt: row.createdAt.toISOString(),
    approvedAt: row.approvedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
  };
}

/**
 * Stores only a public exchange key. New registrations always begin pending;
 * callers must not treat a successful insert as device authorization.
 */
export async function requestDeviceRegistrationForUser(
  uid: string,
  email: string,
  input: DeviceRegistrationInput,
): Promise<DeviceRegistrationRecord> {
  assertValidDeviceRegistrationInput(input);
  const user = await getOrCreateUser(uid, email);
  const rows = await db.insert(deviceRegistrations).values({
    id: randomUUID(),
    userId: user.id,
    deviceId: input.deviceId,
    deviceName: input.deviceName.trim(),
    platform: input.platform,
    exchangePublicKey: input.exchangePublicKey,
    signingPublicKey: input.signingPublicKey,
    status: 'pending',
  }).returning();
  if (!rows[0]) throw new Error('Device registration could not be created.');
  return toRecord(rows[0]);
}

export async function listDeviceRegistrationsForUser(
  uid: string,
  email: string,
): Promise<DeviceRegistrationRecord[]> {
  const user = await getOrCreateUser(uid, email);
  const rows = await db.select().from(deviceRegistrations)
    .where(eq(deviceRegistrations.userId, user.id))
    .orderBy(asc(deviceRegistrations.createdAt));
  return rows.map(toRecord);
}

/** Internal transition only. An authenticated route must add existing-device proof before calling. */
export async function approveDeviceRegistrationForUser(
  uid: string,
  email: string,
  registrationId: string,
): Promise<DeviceRegistrationRecord | null> {
  const user = await getOrCreateUser(uid, email);
  const rows = await db.update(deviceRegistrations)
    .set({ status: 'active', approvedAt: new Date(), revokedAt: null })
    .where(and(
      eq(deviceRegistrations.userId, user.id),
      eq(deviceRegistrations.id, registrationId),
      eq(deviceRegistrations.status, 'pending'),
    ))
    .returning();
  return rows[0] ? toRecord(rows[0]) : null;
}

export async function revokeDeviceRegistrationForUser(
  uid: string,
  email: string,
  registrationId: string,
): Promise<DeviceRegistrationRecord | null> {
  const user = await getOrCreateUser(uid, email);
  const rows = await db.update(deviceRegistrations)
    .set({ status: 'revoked', revokedAt: new Date() })
    .where(and(
      eq(deviceRegistrations.userId, user.id),
      eq(deviceRegistrations.id, registrationId),
      eq(deviceRegistrations.status, 'active'),
    ))
    .returning();
  return rows[0] ? toRecord(rows[0]) : null;
}

/**
 * Revokes another active device while preserving at least one active recovery
 * device. Row locks serialize concurrent revocations for this owner.
 */
export async function revokeOtherDeviceRegistrationForUser(
  uid: string,
  email: string,
  registrationId: string,
  requestingDeviceId: string,
): Promise<DeviceRegistrationRecord | null> {
  if (!uid || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(registrationId) ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(requestingDeviceId)) {
    throw new Error('Device revocation parameters are invalid.');
  }
  const user = await getOrCreateUser(uid, email);
  return db.transaction(async (tx) => {
    const activeRows = await tx.select({
      id: deviceRegistrations.id,
      deviceId: deviceRegistrations.deviceId,
    }).from(deviceRegistrations).where(and(
      eq(deviceRegistrations.userId, user.id),
      eq(deviceRegistrations.status, 'active'),
    )).orderBy(asc(deviceRegistrations.id)).for('update');
    const decision = assessDeviceRevocation(activeRows, registrationId, requestingDeviceId);
    if (decision === 'requester_not_active') throw new Error('The requesting device is no longer active.');
    if (decision === 'last_active_device') throw new Error('The last active recovery device cannot be revoked.');
    if (decision !== 'eligible') return null;
    const rows = await tx.update(deviceRegistrations)
      .set({ status: 'revoked', revokedAt: new Date() })
      .where(and(
        eq(deviceRegistrations.userId, user.id),
        eq(deviceRegistrations.id, registrationId),
        eq(deviceRegistrations.status, 'active'),
      )).returning();
    if (rows[0]) {
      await tx.delete(deviceRequestNonces).where(eq(deviceRequestNonces.deviceRegistrationId, rows[0].id));
    }
    return rows[0] ? toRecord(rows[0]) : null;
  });
}

/** Confirms a caller's local device identity is already owner-approved. */
export async function isActiveDeviceForUser(
  uid: string,
  email: string,
  deviceId: string,
): Promise<boolean> {
  if (typeof deviceId !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(deviceId)) return false;
  const user = await getOrCreateUser(uid, email);
  const [row] = await db.select({ id: deviceRegistrations.id }).from(deviceRegistrations)
    .where(and(
      eq(deviceRegistrations.userId, user.id),
      eq(deviceRegistrations.deviceId, deviceId),
      eq(deviceRegistrations.status, 'active'),
    )).limit(1);
  return !!row;
}
