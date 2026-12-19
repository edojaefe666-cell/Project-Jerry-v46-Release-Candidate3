import { and, eq, sql } from 'drizzle-orm';
import type { db } from './index.ts';
import { users, deviceRegistrations, deviceMemoryKeyEnvelopes } from './schema.ts';
import { createDeviceRevocationAuditEntry } from '../lib/deviceRevocationAudit.ts';

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface DeviceRevocationTransactionInput {
  ownerUid: string;
  ownerId: number;
  targetRegistrationId: string;
  authorizingDeviceId: string;
}

/** Performs the owner-scoped mutation inside the verified one-use challenge transaction. */
export async function revokeDeviceRegistrationInTransaction(
  tx: DatabaseTransaction,
  input: DeviceRevocationTransactionInput,
) {
  const { ownerUid, ownerId, targetRegistrationId, authorizingDeviceId } = input;
  const [owner] = await tx.select({ id: users.id }).from(users)
    .where(eq(users.uid, ownerUid)).limit(1).for('update');
  if (!owner || owner.id !== ownerId) throw new Error('Owner account is unavailable.');
  const [target] = await tx.select().from(deviceRegistrations)
    .where(and(eq(deviceRegistrations.userId, ownerId), eq(deviceRegistrations.id, targetRegistrationId),
      eq(deviceRegistrations.status, 'active'))).limit(1).for('update');
  if (!target) throw new Error('The selected device is not active or does not belong to this owner.');
  const [authorizer] = await tx.select({ id: deviceRegistrations.id }).from(deviceRegistrations)
    .where(and(eq(deviceRegistrations.userId, ownerId), eq(deviceRegistrations.deviceId, authorizingDeviceId),
      eq(deviceRegistrations.status, 'active'))).limit(1);
  if (!authorizer) throw new Error('The authorizing device is no longer active.');
  if (target.id === authorizer.id) throw new Error('Use another trusted device to revoke this phone.');
  const active = await tx.select({ id: deviceRegistrations.id }).from(deviceRegistrations)
    .where(and(eq(deviceRegistrations.userId, ownerId), eq(deviceRegistrations.status, 'active')));
  if (active.length <= 1) throw new Error('Jerry will not revoke the last active owner device.');
  const revokedAt = new Date();
  const [revoked] = await tx.update(deviceRegistrations).set({ status: 'revoked', revokedAt })
    .where(and(eq(deviceRegistrations.userId, ownerId), eq(deviceRegistrations.id, target.id),
      eq(deviceRegistrations.status, 'active')))
    .returning({ id: deviceRegistrations.id, deviceName: deviceRegistrations.deviceName });
  if (!revoked) throw new Error('Device state changed before revocation could be committed.');
  const revokedEnvelopes = await tx.update(deviceMemoryKeyEnvelopes).set({ status: 'revoked', revokedAt })
    .where(and(eq(deviceMemoryKeyEnvelopes.userId, ownerId),
      eq(deviceMemoryKeyEnvelopes.deviceRegistrationId, target.id),
      eq(deviceMemoryKeyEnvelopes.status, 'active')))
    .returning({ id: deviceMemoryKeyEnvelopes.id });
  const auditTimestamp = new Date();
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`jerry-security-audit:${ownerUid}`}))`);
  const previousAudit = await tx.execute(sql`SELECT entry_hash FROM jerry_security_audit WHERE owner_uid=${ownerUid} ORDER BY seq DESC LIMIT 1`);
  const previousRows = (previousAudit as unknown as { rows?: Array<{ entry_hash: string }> }).rows ?? [];
  const entry = createDeviceRevocationAuditEntry({
    ownerUid, registrationId: target.id, deviceId: target.deviceId, authorizingDeviceId,
    revokedKeyEnvelopeCount: revokedEnvelopes.length,
    previousHash: String(previousRows[0]?.entry_hash ?? 'GENESIS'), createdAt: auditTimestamp,
  });
  await tx.execute(sql`INSERT INTO jerry_security_audit(owner_uid,actor_uid,event,details,created_at,previous_hash,entry_hash)
    VALUES(${ownerUid},${ownerUid},${entry.event},${JSON.stringify(entry.details)}::jsonb,
      ${entry.createdAt},${entry.previousHash},${entry.entryHash})`);
  return { revoked: true as const, deviceName: revoked.deviceName,
    revokedKeyEnvelopeCount: revokedEnvelopes.length, recordsPreserved: true as const, auditEvent: entry.event };
}
