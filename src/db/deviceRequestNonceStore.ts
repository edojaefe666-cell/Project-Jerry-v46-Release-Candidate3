import { and, eq, lt } from 'drizzle-orm';
import { db } from './index.ts';
import { deviceRegistrations, deviceRequestNonces } from './schema.ts';
import { getOrCreateUser } from './users.ts';

export type DeviceRequestNonceResult = 'consumed' | 'inactive_device' | 'replayed';

/**
 * Atomically confirms an active owner device and consumes its nonce.
 * Row-locking the registration serializes this check with a concurrent
 * revocation update. The unique device+nonce index is the replay backstop
 * across processes and application instances.
 */
export async function consumeDeviceRequestNonceForUser(
  uid: string,
  email: string,
  deviceId: string,
  nonce: string,
  expiresAt: Date,
): Promise<DeviceRequestNonceResult> {
  if (!uid || uid.length > 160 ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(deviceId) ||
      !/^[A-Za-z0-9_-]{32,128}$/.test(nonce) ||
      !(expiresAt instanceof Date) || !Number.isFinite(expiresAt.getTime()) ||
      expiresAt.getTime() <= Date.now() || expiresAt.getTime() > Date.now() + 120_000) {
    throw new Error('Device request nonce parameters are invalid.');
  }
  const user = await getOrCreateUser(uid, email);
  return db.transaction(async (tx) => {
    const [device] = await tx.select({
      id: deviceRegistrations.id,
    }).from(deviceRegistrations).where(and(
      eq(deviceRegistrations.userId, user.id),
      eq(deviceRegistrations.deviceId, deviceId),
      eq(deviceRegistrations.status, 'active'),
    )).limit(1).for('update');
    if (!device) return 'inactive_device';

    // Expired nonce rows are no longer useful. Cleanup runs within this
    // transaction and cannot remove an unexpired replay record.
    await tx.delete(deviceRequestNonces).where(lt(deviceRequestNonces.expiresAt, new Date()));

    const inserted = await tx.insert(deviceRequestNonces).values({
      deviceRegistrationId: device.id,
      nonce,
      expiresAt,
    }).onConflictDoNothing({
      target: [deviceRequestNonces.deviceRegistrationId, deviceRequestNonces.nonce],
    }).returning({ id: deviceRequestNonces.id });
    return inserted.length === 1 ? 'consumed' : 'replayed';
  });
}


/** Returns the registered public key only for an active device owned by uid. */
export async function getActiveDeviceSigningKeyForUser(
  uid: string,
  email: string,
  deviceId: string,
): Promise<{ kty: 'EC'; crv: 'P-256'; x: string; y: string } | null> {
  if (!uid || !/^[A-Za-z0-9_-]{16,128}$/.test(deviceId)) return null;
  const user = await getOrCreateUser(uid, email);
  const [row] = await db.select({
    signingPublicKey: deviceRegistrations.signingPublicKey,
  }).from(deviceRegistrations).where(and(
    eq(deviceRegistrations.userId, user.id),
    eq(deviceRegistrations.deviceId, deviceId),
    eq(deviceRegistrations.status, 'active'),
  )).limit(1);
  const key = row?.signingPublicKey as { kty?: string; crv?: string; x?: string; y?: string } | null;
  if (!key || key.kty !== 'EC' || key.crv !== 'P-256' ||
      typeof key.x !== 'string' || typeof key.y !== 'string' || 'd' in key) return null;
  return { kty: 'EC', crv: 'P-256', x: key.x, y: key.y };
}
